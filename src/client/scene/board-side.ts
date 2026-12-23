import * as THREE from "three";
import { bake, type Part } from "./bake.js";
import {
  BASE_HALF,
  BOARD_BOTTOM,
  BOARD_SEAM,
  sideFrame,
} from "./board-layout.js";
import { canvasTexture } from "./board-textures.js";

// The studio's name runs along the four outer sides of the board, like on the
// edge of a boxed game. It is a proper noun, so it is the same in every language.

const NAME = "Rusutsu Studios";
const FONT =
  "'Segoe UI Black', 'Arial Black', 'Segoe UI', system-ui, sans-serif";
const INK = "#f4ecdf";
/** Letter size, in board units. */
const LETTER = 0.29;
/** Space added between letters, in letter sizes: it stretches the name. */
const TRACKING = 0.46;
/** The printed part of a side, in board units. */
export const PRINT_LENGTH = 7.5;
export const PRINT_HEIGHT = BOARD_SEAM - BOARD_BOTTOM;
/** Just in front of the side, so the two surfaces never flicker. */
const LIFT = 0.003;
const TEXTURE_WIDTH = 4096;

function paintName(context: CanvasRenderingContext2D) {
  const unit = TEXTURE_WIDTH / PRINT_LENGTH;
  const setLetters = (size: number) => {
    context.font = `900 ${size}px ${FONT}`;
    context.letterSpacing = `${size * TRACKING}px`;
    return context.measureText(NAME).width + size * 0.68;
  };
  // Replacement fonts can be wider: the name then shrinks to fit its side.
  let size = LETTER * unit;
  size *= Math.min(1, (TEXTURE_WIDTH * 0.98) / setLetters(size));
  const total = setLetters(size);
  const left = (TEXTURE_WIDTH - total) / 2;
  const baseline = (PRINT_HEIGHT / 2) * unit + size * 0.36;
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.fillStyle = INK;
  context.fillText(NAME, left, baseline);

  // The registered sign: a ringed R, larger than a font draws it, so it can
  // still be read at the size of the board on screen.
  const ring = size * 0.34;
  const x = left + total - ring;
  const y = baseline - size * 0.71 + ring;
  context.strokeStyle = INK;
  context.lineWidth = size * 0.075;
  context.beginPath();
  context.arc(x, y, ring - context.lineWidth / 2, 0, Math.PI * 2);
  context.stroke();
  context.letterSpacing = "0px";
  context.textAlign = "center";
  context.font = `900 ${size * 0.44}px ${FONT}`;
  context.fillText("R", x, y + size * 0.16);
}

export function boardSideTexture() {
  const height = Math.round((PRINT_HEIGHT / PRINT_LENGTH) * TEXTURE_WIDTH);
  return canvasTexture(TEXTURE_WIDTH, height, paintName);
}

/** The same print on the four sides, in a single draw call. */
export function boardSideGeometry() {
  const out = BASE_HALF + LIFT;
  return bake(
    [0, 1, 2, 3].map((side): Part => {
      const [x, z] = sideFrame(side).inward;
      return {
        geometry: new THREE.PlaneGeometry(PRINT_LENGTH, PRINT_HEIGHT),
        position: [-x * out, (BOARD_BOTTOM + BOARD_SEAM) / 2, -z * out],
        rotation: [0, Math.atan2(-x, -z), 0],
      };
    }),
    ["uv"],
  );
}
