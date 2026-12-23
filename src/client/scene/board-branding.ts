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
// boxed game: the game's logo, and the studio's name stretched along its side.
// They alternate around the board, so every quarter turn shows the player one of
// each, left and right of the front corner. Both are proper nouns, so neither
// changes with the language.

const NAMES = [paintLogo, paintStudio] as const;
/** The part of a side that carries its name, in board units. */
export const NAME_LENGTH = 7.5;
const NAME_HEIGHT = BOARD_SEAM - BOARD_BOTTOM;
/** Just in front of the side, so the two surfaces never flicker. */
const LIFT = 0.003;
const TEXTURE_WIDTH = 4096;
const PIXELS_PER_UNIT = TEXTURE_WIDTH / NAME_LENGTH;

// The logo of the menus and of favicon.svg, in the ink of a dark surface.
const BRAND_FONT = "'Trebuchet MS', sans-serif";
const BRAND_PAPER = "#fffaf0";
const BRAND_CORAL = "#ff8d6c";
const BRAND_GOLD = "#ffcb55";
const STUDIO_NAME = "Rusutsu Studios";
const STUDIO_FONT =
  "'Segoe UI Black', 'Arial Black', 'Segoe UI', system-ui, sans-serif";
const STUDIO_INK = "#f4ecdf";
/** Letter heights, in board units. */
const LOGO_SIZE = 0.27;
const STUDIO_SIZE = 0.29;
/** Space added between the studio's letters, in letter heights. */
const STUDIO_TRACKING = 0.46;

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
  context.arc(
    text + letters + dot / 2,
    size * 0.17,
    size * 0.1,
    0,
    Math.PI * 2,
  );
  context.fill();
}

function paintStudio(context: Context) {
  const setLetters = (size: number) => {
    context.font = `900 ${size}px ${STUDIO_FONT}`;
    context.letterSpacing = `${size * STUDIO_TRACKING}px`;
    return context.measureText(STUDIO_NAME).width + size * 0.68;
  };
  // Replacement fonts can be wider: the name then shrinks to fit its side.
  let size = STUDIO_SIZE * PIXELS_PER_UNIT;
  size *= Math.min(1, (TEXTURE_WIDTH * 0.98) / setLetters(size));
  const total = setLetters(size);
  const baseline = size * 0.36;
  context.fillStyle = STUDIO_INK;
  context.fillText(STUDIO_NAME, -total / 2, baseline);

  // The registered sign: a ringed R, larger than a font draws it, so it can
  // still be read at the size of the board on screen.
  const ring = size * 0.34;
  const x = total / 2 - ring;
  const y = baseline - size * 0.71 + ring;
  context.strokeStyle = STUDIO_INK;
  context.lineWidth = size * 0.075;
  context.beginPath();
  context.arc(x, y, ring - context.lineWidth / 2, 0, Math.PI * 2);
  context.stroke();
  context.letterSpacing = "0px";
  context.textAlign = "center";
  context.font = `900 ${size * 0.44}px ${STUDIO_FONT}`;
  context.fillText("R", x, y + size * 0.16);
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
