import { type BoardRule, getBoard } from "../../shared/board/index.js";
import type { BoardCenter } from "../board-center.js";
import { tileColor } from "../ui/board-display.js";
import {
  CAMERA_OFFSET,
  INNER_HALF,
  LAWN_HALF,
  LOT_WIDTH,
  LOTS_PER_SIDE,
  NAME_GAP,
  type Vec2,
} from "./board-layout.js";
import { canvasTexture, INK, PAPER } from "./board-textures.js";
import {
  COUNTRY_STOPS,
  DRYLANDS,
  LANDS,
  mapPoint,
  ROUTE,
} from "./world-map.js";

// The flat centers. Each is one print: the path the pawns walk on, then a plain
// middle where the dice land. Only flat inks are used, with no grain, no shading
// and no drawn relief, so the lots, pawns and dice are the only volumes left.

export type FlatCenter = Exclude<BoardCenter, "town">;
type Context = CanvasRenderingContext2D;
type Print = {
  path: string;
  /** Thin seams on the path, one step per lot, so hops can be counted. */
  seam: string;
  middle: string;
  /** Paints the middle in world units, with the board center at the origin. */
  paint: (context: Context, boardRule: BoardRule) => void;
};

const SIZE = 2048;
const UNIT = SIZE / (INNER_HALF * 2);
const CORNER = 0.2;
/** The camera looks down at an angle: upright art is stretched to match. */
const STRETCH = Math.hypot(...CAMERA_OFFSET) / CAMERA_OFFSET[1];

const PRINTS: Record<FlatCenter, Print> = {
  classic: {
    path: "#f1e6ce",
    seam: "#dcc9a5",
    middle: "#fcf7ea",
    paint: paintName,
  },
  map: {
    path: "#f6f1e4",
    seam: "#dfd6c1",
    middle: "#86cdec",
    paint: paintMap,
  },
  mat: {
    path: "#f3e8d2",
    seam: "#dccdae",
    middle: "#1f7282",
    paint: paintMat,
  },
  sky: {
    path: "#fbf8f1",
    seam: "#dde4e6",
    middle: "#a9e0f6",
    paint: paintSky,
  },
};

/** Turns the art toward the Start corner, upright and undistorted on screen. */
function upright(context: Context) {
  context.rotate(-Math.PI / 4);
  context.scale(1, STRETCH);
}

function roundedSquare(context: Context, half: number, radius: number) {
  context.beginPath();
  context.roundRect(-half, -half, half * 2, half * 2, radius);
}

function disc(context: Context, [x, y]: Vec2, radius: number, color: string) {
  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

/** The game's name in the middle of a double frame, around the resting dice. */
function paintName(context: Context) {
  const ink = "#2f535d";
  const coral = "#c74024";
  context.strokeStyle = ink;
  context.lineWidth = 0.012;
  roundedSquare(context, LAWN_HALF - 0.1, 0.13);
  context.stroke();
  context.lineWidth = 0.048;
  roundedSquare(context, LAWN_HALF, CORNER);
  context.stroke();

  upright(context);
  // Letters are measured in pixels: canvas text rounds very small sizes.
  context.scale(1 / UNIT, 1 / UNIT);
  // Small enough to stay clear of the pawns standing near the left corner,
  // even on computers that replace the logo font with a wider one.
  const letters = 0.56 * UNIT;
  // Half of a small letter, so the word is centered between the two corners.
  const baseline = 0.27 * letters;
  context.font = `900 ${letters}px "Trebuchet MS", sans-serif`;
  context.letterSpacing = `${-0.04 * letters}px`;
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.fillStyle = ink;
  const start = -NAME_GAP * UNIT - context.measureText("poly").width;
  context.fillText("poly", start, baseline);
  context.fillText("tour", NAME_GAP * UNIT, baseline);
  const end = NAME_GAP * UNIT + context.measureText("tour").width;
  context.fillStyle = coral;
  context.fillText(".", end, baseline);

  // The four tilted tiles of the logo, in the colors of the page header.
  const tile = letters * 0.24;
  const step = (tile * 14) / 11;
  context.translate(start - letters * 0.48, 0);
  context.rotate((-12 * Math.PI) / 180);
  for (const [column, row, color] of [
    [-0.5, -0.5, coral],
    [0.5, -0.5, INK],
    [-0.5, 0.5, INK],
    [0.5, 0.5, "#ffcb55"],
  ] as const) {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(
      column * step - tile / 2,
      row * step - tile / 2,
      tile,
      tile,
      (tile * 3) / 11,
    );
    context.fill();
  }
}

/** A closed outline through the middle of each edge, which rounds every corner. */
function coast(context: Context, points: readonly Vec2[]) {
  const [startX, startY] = points[0];
  const [lastX, lastY] = points[points.length - 1];
  context.moveTo((startX + lastX) / 2, (startY + lastY) / 2);
  points.forEach(([x, y], index) => {
    const [nextX, nextY] = points[(index + 1) % points.length];
    context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
  });
  context.closePath();
}

/**
 * Simplified continents and one dotted route through the countries of the board,
 * in play order.
 */
function paintMap(context: Context, boardRule: BoardRule) {
  upright(context);
  const half = LAWN_HALF * Math.SQRT2;
  const place = (point: Vec2, center?: Vec2): Vec2 => {
    const [x, y] = mapPoint(point, center);
    return [x * half, y * half];
  };
  context.lineJoin = "round";
  context.lineCap = "round";
  context.beginPath();
  for (const { outline, center } of LANDS)
    coast(
      context,
      outline.map((point) => place(point, center)),
    );
  // Shallow water first, then the land over its inner half.
  context.lineWidth = 0.12;
  context.strokeStyle = "#a6dcf3";
  context.stroke();
  context.fillStyle = "#fdf6e0";
  context.fill();
  context.save();
  context.clip();
  context.fillStyle = "#f8e8bd";
  context.beginPath();
  for (const outline of DRYLANDS)
    coast(
      context,
      outline.map((point) => place(point)),
    );
  context.fill();
  context.restore();
  // Rooms saved on the first board visit other countries: no route for them.
  if (boardRule !== "country") return;
  context.strokeStyle = "#3f86a6";
  context.lineWidth = 0.023;
  context.setLineDash([0.0004, 0.056]);
  for (const [from, bend, to] of ROUTE) {
    context.beginPath();
    context.moveTo(...place(from));
    context.quadraticCurveTo(...place(bend), ...place(to));
    context.stroke();
  }
  for (const tile of getBoard(boardRule)) {
    if (tile.kind !== "city" || tile.city !== 1) continue;
    const stop = place(COUNTRY_STOPS[tile.country]);
    disc(context, stop, 0.06, PAPER);
    disc(context, stop, 0.045, tileColor(tile.index, { boardRule }));
  }
}

/** A plain game mat: one thin line around it and a circle for the dice. */
function paintMat(context: Context) {
  disc(context, [0, 0], 1.72, "#2a8191");
  context.strokeStyle = "#f3e8d2";
  context.lineWidth = 0.02;
  roundedSquare(context, LAWN_HALF - 0.16, 0.12);
  context.stroke();
}

/** Puffs of one cloud, as [across, up, radius], on a flat base. */
const CLOUD: readonly (readonly [number, number, number])[] = [
  [-0.42, 0.16, 0.16],
  [-0.14, 0.27, 0.27],
  [0.2, 0.21, 0.21],
  [0.45, 0.13, 0.13],
];
/** Clouds as [across, down, scale], clear of the dice and the roll button. */
const CLOUDS: readonly (readonly [number, number, number])[] = [
  [-2.55, 0.12, 1.15],
  [2.4, -0.12, 1],
  [-1.15, -1.1, 0.72],
  [1.3, -1.3, 0.5],
  [-1.85, 1.02, 0.5],
  [1.85, 1.08, 0.42],
];

function paintSky(context: Context) {
  upright(context);
  context.fillStyle = "#ffffff";
  for (const [x, y, scale] of CLOUDS) {
    context.save();
    context.translate(x, y);
    context.scale(scale, scale);
    context.beginPath();
    for (const [across, up, radius] of CLOUD) {
      context.moveTo(across + radius, -up);
      context.arc(across, -up, radius, 0, Math.PI * 2);
    }
    context.rect(-0.42, -0.2, 0.87, 0.2);
    context.fill();
    context.restore();
  }
}

/** Everything inside the lots, as one flat print. */
export function centerPrint(center: FlatCenter, boardRule: BoardRule) {
  const { path, seam, middle, paint } = PRINTS[center];
  return canvasTexture(SIZE, SIZE, (context) => {
    context.fillStyle = path;
    context.fillRect(0, 0, SIZE, SIZE);
    context.translate(SIZE / 2, SIZE / 2);
    context.scale(UNIT, UNIT);
    context.strokeStyle = seam;
    context.lineWidth = 0.014;
    context.lineCap = "round";
    for (let side = 0; side < 4; side++) {
      for (let step = 1; step < LOTS_PER_SIDE; step++) {
        const x = (step - LOTS_PER_SIDE / 2) * LOT_WIDTH;
        context.beginPath();
        context.moveTo(x, LAWN_HALF + 0.07);
        context.lineTo(x, INNER_HALF - 0.07);
        context.stroke();
      }
      context.rotate(Math.PI / 2);
    }
    roundedSquare(context, LAWN_HALF, CORNER);
    context.fillStyle = middle;
    context.fill();
    context.clip();
    paint(context, boardRule);
  });
}
