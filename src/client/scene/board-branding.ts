import * as THREE from "three";
import { bake, type Part } from "./bake.js";
import {
  BASE_HALF,
  BOARD_BOTTOM,
  BOARD_SEAM,
  sideFrame,
} from "./board-layout.js";
import { canvasTexture, mix, PIXELS_PER_UNIT } from "./board-textures.js";

// The two names printed on the board's thick outer side, like on the side of a
// boxed game: the game's logo and, smaller, the studio's credit. They alternate
// around the board, so every quarter turn shows the player one of each, left and
// right of the front corner. Both are proper nouns, so neither changes with the
// language.

/** The colour of the side they are printed on. */
export const SIDE_COLOR = "#a597ad";

const NAMES = [paintLogo, paintStudio] as const;
/** The part of a side that carries its name, in board units. */
export const NAME_LENGTH = 2.2;
const NAME_HEIGHT = BOARD_SEAM - BOARD_BOTTOM;
/** Just in front of the side, so the two surfaces never flicker. */
const LIFT = 0.003;

// The logo of the menus and of favicon.svg, in the ink of a dark surface.
const BRAND_FONT = "'Trebuchet MS', sans-serif";
const BRAND_PAPER = "#fffaf0";
const BRAND_CORAL = "#ff8d6c";
const BRAND_GOLD = "#ffcb55";
/** Letter heights, in board units. */
const LOGO_SIZE = 0.27;
const STUDIO_SIZE = 0.2;

type Context = CanvasRenderingContext2D;

/** Each painter centres its name on the origin. */
function paintLogo(context: Context) {
  const size = LOGO_SIZE * PIXELS_PER_UNIT;
  // The mark and its gap, in letter heights, as beside the menu's logo.
  const mark = size * 0.72;
  const gap = size * 0.24;
  context.font = `900 ${size}px ${BRAND_FONT}`;
  const letters = context.measureText("polytour").width;
  const dot = size * 0.26;
  const left = -(mark + gap + letters + dot) / 2;

  // Four squares of 17 with a gap of 4, turned as in favicon.svg.
  context.save();
  context.translate(left + mark / 2, 0);
  context.rotate((-12 * Math.PI) / 180);
  context.scale(mark / 38, mark / 38);
  const squares: readonly (readonly [number, number, string])[] = [
    [-19, -19, BRAND_CORAL],
    [2, -19, BRAND_PAPER],
    [-19, 2, BRAND_PAPER],
    [2, 2, BRAND_GOLD],
  ];
  for (const [x, y, color] of squares) {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, 17, 17, 4);
    context.fill();
  }
  context.restore();

  const text = left + mark + gap;
  context.fillStyle = BRAND_PAPER;
  context.fillText("polytour", text, size * 0.24);
  context.fillStyle = BRAND_CORAL;
  context.beginPath();
  context.arc(text + letters + dot / 2, size * 0.17, size * 0.1, 0, Math.PI * 2);
  context.fill();
}

function paintStudio(context: Context) {
  const size = STUDIO_SIZE * PIXELS_PER_UNIT;
  context.font = `700 ${size}px ${BRAND_FONT}`;
  context.letterSpacing = `${size * 0.04}px`;
  const name = "Rusutsu Studios";
  context.fillStyle = mix(BRAND_PAPER, SIDE_COLOR, 0.08);
  context.fillText(name, -context.measureText(name).width / 2, size * 0.3);
}

/** Both names one above the other, on the colour of the side itself. */
export function sideNamesTexture() {
  const width = NAME_LENGTH * PIXELS_PER_UNIT;
  const height = Math.round(NAME_HEIGHT * PIXELS_PER_UNIT);
  return canvasTexture(width, height * NAMES.length, (context) => {
    context.fillStyle = SIDE_COLOR;
    context.fillRect(0, 0, width, height * NAMES.length);
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    for (const [row, paint] of NAMES.entries()) {
      context.save();
      context.translate(width / 2, (row + 0.5) * height);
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
