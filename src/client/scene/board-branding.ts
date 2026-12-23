import * as THREE from "three";
import { bake, type Part } from "./bake.js";
import {
  BASE_HALF,
  BOARD_BOTTOM,
  BOARD_SEAM,
  sideFrame,
} from "./board-layout.js";
import { canvasTexture } from "./board-textures.js";

// The two names printed on the board's thick outer side, like on the side of a
// boxed game: the studio's name on two faces, the game's logo on the two others.
// They alternate around the board, so every quarter turn shows the player one of
// each, left and right of the front corner. They share one letter, one size and
// one wide spacing. Both are proper nouns, so neither changes with the language.

const NAMES = [paintLogo, paintStudio] as const;
/** The part of a side that carries its name, in board units. */
export const NAME_LENGTH = 6.9;
const NAME_HEIGHT = BOARD_SEAM - BOARD_BOTTOM;
/** Just in front of the side, so the two surfaces never flicker. */
const LIFT = 0.003;
const TEXTURE_WIDTH = 4096;
const PIXELS_PER_UNIT = TEXTURE_WIDTH / NAME_LENGTH;

const FONT =
  "'Segoe UI Black', 'Arial Black', 'Segoe UI', system-ui, sans-serif";
const INK = "#f8f1e4";
const CORAL = "#ff8d6c";
const GOLD = "#ffcb55";
/** How strongly the names are printed: the mauve side shows through, so they stay quiet. */
export const NAME_OPACITY = 0.55;
/** Letter size, in board units: as tall as the side allows below a "p". */
const LETTER = 0.285;
/** Length of each name along its side, in board units. */
const LOGO_LENGTH = 3;
const STUDIO_LENGTH = 6.8;
/** From the middle of the side down to the foot of the letters, in letter sizes. */
const BASELINE = 0.29;

type Context = CanvasRenderingContext2D;

/**
 * Spreads `text` over `length` pixels from `left`, and returns the letter size:
 * a replacement font can be wider, and its letters then shrink to stay apart.
 */
function stretch(context: Context, text: string, left: number, length: number) {
  const measure = (size: number) => {
    context.font = `900 ${size}px ${FONT}`;
    context.letterSpacing = "0px";
    return context.measureText(text).width;
  };
  let size = LETTER * PIXELS_PER_UNIT;
  size *= Math.min(1, (length * 0.75) / measure(size));
  // The spacing also follows the last letter: the name ends before it.
  const gap = (length - measure(size)) / (text.length - 1);
  context.letterSpacing = `${gap}px`;
  context.fillText(text, left, size * BASELINE);
  context.letterSpacing = "0px";
  return size;
}

/** The logo: four tilted squares, the name, and its coral full stop. */
function paintLogo(context: Context) {
  const length = LOGO_LENGTH * PIXELS_PER_UNIT;
  const size = LETTER * PIXELS_PER_UNIT;
  const mark = size * 0.74;
  const dot = size * 0.105;
  context.save();
  context.translate((mark - length) / 2, size * (BASELINE - 0.34));
  context.rotate((-12 * Math.PI) / 180);
  // Four squares of 17 with a gap of 4.
  context.scale(mark / 38, mark / 38);
  const squares: readonly (readonly [number, number, string])[] = [
    [-19, -19, CORAL],
    [2, -19, INK],
    [-19, 2, INK],
    [2, 2, GOLD],
  ];
  for (const [x, y, color] of squares) {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, 17, 17, 4);
    context.fill();
  }
  context.restore();

  const start = -length / 2 + mark + size * 0.62;
  const end = length / 2 - dot * 2 - size * 0.34;
  context.fillStyle = INK;
  const drawn = stretch(context, "polytour", start, end - start);
  context.fillStyle = CORAL;
  context.beginPath();
  context.arc(length / 2 - dot, drawn * BASELINE - dot, dot, 0, Math.PI * 2);
  context.fill();
}

/** The studio's name, then the registered sign. */
function paintStudio(context: Context) {
  const length = STUDIO_LENGTH * PIXELS_PER_UNIT;
  const size = LETTER * PIXELS_PER_UNIT;
  // A ringed R, larger than a font draws it, so it can still be read at the
  // size of the board on screen.
  const ring = size * 0.38;
  context.fillStyle = INK;
  stretch(
    context,
    "Rusutsu Studios",
    -length / 2,
    length - ring * 2 - size * 0.5,
  );
  const x = length / 2 - ring;
  const y = size * (BASELINE - 0.34);
  context.strokeStyle = INK;
  context.lineWidth = size * 0.085;
  context.beginPath();
  context.arc(x, y, ring - context.lineWidth / 2, 0, Math.PI * 2);
  context.stroke();
  context.textAlign = "center";
  context.font = `900 ${size * 0.5}px ${FONT}`;
  context.fillText("R", x, y + size * 0.18);
}

/** Both names one above the other, in ink alone: the side shows through. */
export function sideNamesTexture() {
  const height = Math.round(NAME_HEIGHT * PIXELS_PER_UNIT);
  return canvasTexture(TEXTURE_WIDTH, height * NAMES.length, (context) => {
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    for (const [row, paint] of NAMES.entries()) {
      context.save();
      context.translate(TEXTURE_WIDTH / 2, (row + 0.5) * height);
      paint(context);
      context.restore();
    }
  });
}

/** One print in the middle of each side, all in a single draw call. */
export function sideNamesGeometry() {
  return bake(
    [0, 1, 2, 3].map((side): Part => {
      const geometry = new THREE.PlaneGeometry(NAME_LENGTH, NAME_HEIGHT);
      const uv = geometry.getAttribute("uv");
      const row = side % NAMES.length;
      for (let corner = 0; corner < uv.count; corner++)
        uv.setY(corner, 1 - (row + 1 - uv.getY(corner)) / NAMES.length);
      const [x, z] = sideFrame(side).inward;
      const out = BASE_HALF + LIFT;
      return {
        geometry,
        position: [-x * out, (BOARD_BOTTOM + BOARD_SEAM) / 2, -z * out],
        rotation: [0, Math.atan2(-x, -z), 0],
      };
    }),
    ["uv"],
  );
}
