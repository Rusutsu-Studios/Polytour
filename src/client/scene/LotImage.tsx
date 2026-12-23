import { useId } from "react";
import * as THREE from "three";
import type { BoardRule } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import { tileColor } from "../ui/board-display.js";
import { bake, type Part } from "./bake.js";
import { CAMERA_OFFSET } from "./board-layout.js";
import { lotGround, mix } from "./board-textures.js";
import { type HotelCity, hotelCity } from "./hotels/cities.js";
import HotelImage, { CARD_DIRECTION } from "./hotels/HotelImage.js";
import { HOTELS } from "./hotels/index.js";
import { drawModel, FRAME, hotelView } from "./hotels/picture.js";
import type { Model } from "./model.js";
import {
  box,
  crownGeometry,
  INK,
  lotModels,
  PLANK,
  palmParts,
  parasolGeometry,
  prism,
  tube,
  WOOD,
} from "./models.js";
import { SUN } from "./toon.js";

// One lot cut out of the board: its printed ground on a thick block, and on it
// the buildings and plants of the 3D scene with their shadows. This file brings
// three.js along: the interface may only load it lazily.

/** The middle of the lot in that drawing, and half its width. */
const MIDDLE = { x: 120, y: 140, reach: 110 } as const;
/** How thick the block under the print is. */
const THICK = 17;
/** Pixels per unit of the drawing, like the buildings of HotelImage. */
const DENSITY = 2;

const UP = new THREE.Vector3(0, 1, 0);
const TOWARD = new THREE.Vector3(...CARD_DIRECTION).normalize();
const RIGHT = new THREE.Vector3().crossVectors(UP, TOWARD).normalize();
const RISE = new THREE.Vector3().crossVectors(TOWARD, RIGHT);
/** The sun of the board, which turns with the viewer. */
const LIGHT = new THREE.Vector3(...SUN.position).applyAxisAngle(
  UP,
  Math.atan2(TOWARD.x, TOWARD.z) -
    Math.atan2(CAMERA_OFFSET[0], CAMERA_OFFSET[2]),
);

const NOTHING = new THREE.BufferGeometry();
for (const name of ["position", "normal", "color"])
  NOTHING.setAttribute(name, new THREE.Float32BufferAttribute([], 3));
const still = (parts: readonly Part[]): Model => ({
  body: bake(parts),
  trim: NOTHING,
});

/** A tree of the town, one large crown on a short trunk. */
function tree(): Model {
  const crown = crownGeometry().scale(0.15, 0.17, 0.15);
  const green = new THREE.Color("#6cb84a");
  const paint = crown.getAttribute("color");
  for (let vertex = 0; vertex < paint.count; vertex++)
    paint.setXYZ(
      vertex,
      paint.getX(vertex) * green.r,
      paint.getY(vertex) * green.g,
      paint.getZ(vertex) * green.b,
    );
  return still([
    {
      geometry: tube(0.022, 0.03, 0.16, 8),
      color: WOOD,
      position: [0, 0.08, 0],
    },
    { geometry: crown, position: [0, 0.29, 0] },
  ]);
}

/** Land nobody owns yet: a yellow board with a house on it. */
function sign(): Model {
  // It faces the viewer, unlike the buildings.
  const facing = new THREE.Matrix4().makeRotationY(Math.PI / 4);
  const at = (x: number, y: number, z: number) =>
    facing.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
  const roof = prism().scale(0.17, 0.075, 0.012);
  return still([
    ...[-0.13, 0.13].map((x) => ({
      geometry: tube(0.016, 0.018, 0.2, 8),
      color: WOOD,
      matrix: at(x, 0.1, -0.012),
    })),
    { geometry: box(0.44, 0.3, 0.03), color: PLANK, matrix: at(0, 0.33, 0) },
    {
      geometry: box(0.38, 0.24, 0.02),
      color: "#ffc928",
      matrix: at(0, 0.33, 0.012),
    },
    {
      geometry: box(0.12, 0.08, 0.01),
      color: INK,
      matrix: at(0, 0.29, 0.022),
    },
    { geometry: roof, color: INK, matrix: at(0, 0.33, 0.022) },
  ]);
}

const SCENERY = {
  tree,
  sign,
  palm: () => still(palmParts([0, 0, 0], 0.78, 2.6)),
  parasol: () => still([{ geometry: parasolGeometry() }]),
} satisfies Record<string, () => Model>;
type Scenery = keyof typeof SCENERY;
type Building = Parameters<typeof HotelImage>[0]["of"];

const isScenery = (of: Building | Scenery): of is Scenery => of in SCENERY;
const isHotel = (of: Building | Scenery): of is HotelCity => of in HOTELS;

const LOTS = lotModels();
const models = new Map<Building | Scenery, Model>();
function modelOf(of: Building | Scenery): Model {
  const known = models.get(of);
  if (known) return known;
  const made = isScenery(of)
    ? SCENERY[of]()
    : isHotel(of)
      ? HOTELS[of]()
      : LOTS[of];
  models.set(of, made);
  return made;
}

function paper(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const context = canvas.getContext("2d");
  // Whoever holds the picture shows a plain block instead.
  if (!context) throw new Error("This browser draws no pictures.");
  return { canvas, context };
}

const pictures = new Map<string, string>();
/** Each picture is drawn once, then shared by every card that shows it. */
function once(key: string, draw: () => HTMLCanvasElement) {
  const known = pictures.get(key);
  if (known) return known;
  const made = draw().toDataURL("image/webp", 0.92);
  pictures.set(key, made);
  return made;
}

/** The block of board, with the lot's own print lying on top. */
function ground(tile: number, boardRule: BoardRule) {
  const { reach } = MIDDLE;
  const width = reach * 2;
  const height = reach + THICK;
  const { canvas, context } = paper(width * DENSITY, height * DENSITY);
  const accent = tileColor(tile, { boardRule });
  context.scale(DENSITY, DENSITY);
  const side = (shade: string, ...points: readonly [number, number][]) => {
    context.fillStyle = shade;
    context.beginPath();
    for (const [x, y] of points) context.lineTo(x, y);
    context.fill();
  };
  const half = reach / 2;
  side(
    mix(accent, "#ffffff", 0.12),
    [0, half],
    [reach, reach],
    [reach, height],
    [0, half + THICK],
  );
  side(
    mix(accent, "#2a1a5e", 0.22),
    [width, half],
    [reach, reach],
    [reach, height],
    [width, half + THICK],
  );
  const print = lotGround(tile, boardRule);
  context.save();
  // The print lies flat: its rows run to the lower left, its columns to the
  // lower right.
  context.transform(
    reach / print.width,
    half / print.width,
    -reach / print.height,
    half / print.height,
    reach,
    0,
  );
  context.imageSmoothingQuality = "high";
  context.drawImage(print, 0, 0);
  context.restore();
  // The rim catches the light, like the edge of the board.
  context.strokeStyle = "#ffffffb0";
  context.lineWidth = 1.6;
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(1, half);
  context.lineTo(reach, reach - 0.8);
  context.lineTo(width - 1, half);
  context.stroke();
  return canvas;
}

/** Shadows are soft: one size, coarser than the models, serves every lot. */
const SHADOW = { scale: 230, room: 230 * 1.7 } as const;

/** What a model lays on the ground around it, turned like its picture. */
function shadow(of: Building | Scenery) {
  const { canvas, context } = paper(SHADOW.room, SHADOW.room);
  const middle = SHADOW.room / 2;
  context.fillStyle = "#1d2a4a";
  context.beginPath();
  const point = new THREE.Vector3();
  const corners = [0, 0, 0, 0, 0, 0];
  const { body, trim } = modelOf(of);
  for (const geometry of [body, trim]) {
    const position = geometry.getAttribute("position");
    for (let first = 0; first + 2 < position.count; first += 3) {
      for (let corner = 0; corner < 3; corner++) {
        point.fromBufferAttribute(position, first + corner);
        point.addScaledVector(LIGHT, -point.y / LIGHT.y);
        corners[corner * 2] = middle + point.dot(RIGHT) * SHADOW.scale;
        corners[corner * 2 + 1] = middle - point.dot(RISE) * SHADOW.scale;
      }
      const [ax, ay, bx, by, cx, cy] = corners;
      // Faces that turn the same way add up: together they fill one outline.
      const turn = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      context.moveTo(ax, ay);
      if (turn > 0) context.lineTo(bx, by);
      context.lineTo(cx, cy);
      if (turn <= 0) context.lineTo(bx, by);
      context.closePath();
    }
  }
  context.fill();
  return canvas;
}

const view = (scale: number) => hotelView(CARD_DIRECTION, scale * DENSITY);

/** A plant or a sign, drawn like the buildings of HotelImage. */
function scenery(of: Scenery, scale: number) {
  const picture = drawModel(modelOf(of), "#ffffff", view(scale));
  const { canvas, context } = paper(picture.width, picture.height);
  context.putImageData(
    new ImageData(picture.pixels, picture.width, picture.height),
    0,
    0,
  );
  return canvas;
}

function SceneryImage({ of, scale }: { of: Scenery; scale: number }) {
  const width = view(scale).width / DENSITY;
  const height = view(scale).height / DENSITY;
  return (
    <image
      href={once(`${of} ${scale}`, () => scenery(of, scale))}
      x={-width / 2}
      y={FRAME.ground * scale - height}
      width={width}
      height={height}
    />
  );
}

type Piece = {
  readonly of: Building | Scenery;
  /** Where it stands in the drawing. */
  readonly x: number;
  readonly y: number;
  /** Units of the drawing per unit of the board. */
  readonly scale: number;
};

/** Three sizes of house share the picture of the largest. */
const HOUSE = 236;

/** Everything on the lot, from the back to the front. */
function pieces(
  level: BuildLevel,
  beach: boolean,
  free: boolean,
  city: HotelCity | null,
): readonly Piece[] {
  if (beach)
    return free
      ? [
          { of: "palm", x: 72, y: 126, scale: 118 },
          { of: "parasol", x: 128, y: 158, scale: 128 },
        ]
      : [
          { of: "palm", x: 74, y: 120, scale: 118 },
          { of: "hut", x: 116, y: 148, scale: 176 },
        ];
  switch (level) {
    case 0:
      return free
        ? [
            { of: "tree", x: 76, y: 124, scale: 150 },
            { of: "sign", x: 126, y: 152, scale: 158 },
          ]
        : [
            { of: "tree", x: 76, y: 124, scale: 150 },
            { of: "claim", x: 124, y: 154, scale: 215 },
          ];
    case 1:
      return [
        { of: "tree", x: 68, y: 128, scale: 150 },
        { of: "house", x: 128, y: 146, scale: HOUSE },
      ];
    case 2:
      return [
        { of: "house", x: 84, y: 128, scale: 190 },
        { of: "house", x: 150, y: 156, scale: 190 },
      ];
    case 3:
      return [
        { of: "house", x: 142, y: 108, scale: 166 },
        { of: "house", x: 72, y: 136, scale: 166 },
        { of: "house", x: 146, y: 164, scale: 166 },
      ];
    case 4:
      return [{ of: city ?? "hotel", x: 120, y: 143, scale: 162 }];
    case 5:
      return [{ of: "landmark", x: 120, y: 142, scale: 154 }];
  }
}

export type LotImageProps = {
  /** The space of the board, for its ground and its city's own Hotel. */
  tile: number;
  boardRule: BoardRule;
  beach: boolean;
  level: BuildLevel;
  /** The owner's colour. */
  color: string;
  /** Nobody owns it: no flag and no building yet. */
  free: boolean;
};

/** A lot of the board as images inside an SVG drawing. */
export default function LotImage({
  tile,
  boardRule,
  beach,
  level,
  color,
  free,
}: LotImageProps) {
  const top = useId();
  const { x: middle, y: height, reach } = MIDDLE;
  const standing = pieces(level, beach, free, hotelCity(tile, boardRule));
  return (
    <>
      <clipPath id={top}>
        <path
          d={`M${middle - reach} ${height}l${reach}-${reach / 2} ${reach} ${reach / 2}-${reach} ${reach / 2}z`}
        />
      </clipPath>
      <image
        href={once(`ground ${boardRule} ${tile}`, () =>
          ground(tile, boardRule),
        )}
        x={middle - reach}
        y={height - reach / 2}
        width={reach * 2}
        height={reach + THICK}
      />
      {/* No shadow falls past the edge of the block. */}
      <g clipPath={`url(#${top})`} opacity="0.26">
        {standing.map(({ of, x, y, scale }) => {
          const room = (SHADOW.room / SHADOW.scale) * scale;
          return (
            <image
              key={`${x} ${y}`}
              href={once(`shadow ${of}`, () => shadow(of))}
              x={x - room / 2}
              y={y - room / 2}
              width={room}
              height={room}
            />
          );
        })}
      </g>
      {standing.map(({ of, x, y, scale }) => {
        const drawn = of === "house" ? HOUSE : scale;
        return (
          <g
            key={`${x} ${y}`}
            transform={`translate(${x} ${y}) scale(${scale / drawn})`}
          >
            {isScenery(of) ? (
              <SceneryImage of={of} scale={drawn} />
            ) : (
              <HotelImage of={of} color={color} x={0} y={0} scale={drawn} />
            )}
          </g>
        );
      })}
    </>
  );
}
