import * as THREE from "three";
import { canvasTexture, INK, PAPER } from "./board-textures.js";

// The two names on the board's outer side, as on the side of a boxed game: the
// logo on two opposite faces and the studio's credit on the other two, so each
// quarter turn shows one of each. Both are proper nouns, so neither changes with
// the language.

/** Colour of the side they are printed on. */
export const SIDE_COLOR = "#a597ad";
const PIXELS = 256;
/** Length of the printed part, in board units. */
const PRINT_LENGTH = 2.2;
// The logo of the menus and of favicon.svg.
const CORAL = "#e2563a";
const GOLD = "#ffcb55";
const FONT = "'Trebuchet MS', sans-serif";

type Draw = (context: CanvasRenderingContext2D, height: number) => void;

const logo: Draw = (context, height) => {
  const size = height * 0.86;
  const mark = size * 0.72;
  const gap = size * 0.24;
  context.font = `900 ${size}px ${FONT}`;
  context.letterSpacing = `${size * -0.02}px`;
  const text = context.measureText("polytour.").width;
  const left = -(mark + gap + text) / 2;
  const baseline = size * 0.23;
  // Four squares of 17 with a gap of 4, turned as in favicon.svg.
  context.save();
  context.translate(left + mark / 2, 0);
  context.rotate((-12 * Math.PI) / 180);
  context.scale(mark / 38, mark / 38);
  for (const [x, y, color] of [
    [-19, -19, CORAL],
    [2, -19, INK],
    [-19, 2, INK],
    [2, 2, GOLD],
  ] as const) {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, 17, 17, 4);
    context.fill();
  }
  context.restore();
  context.fillStyle = PAPER;
  context.fillText("polytour", left + mark + gap, baseline);
  context.fillStyle = CORAL;
  context.fillText(
    ".",
    left + mark + gap + context.measureText("polytour").width,
    baseline,
  );
};

const studio: Draw = (context, height) => {
  const size = height * 0.62;
  context.font = `800 ${size}px ${FONT}`;
  context.fillStyle = `${PAPER}d9`;
  const name = "Rusutsu Studios";
  context.fillText(
    name,
    -context.measureText(name).width / 2,
    size * 0.26,
  );
};

/** One face of the board's side with a name in the middle of it. */
export function sideTexture(name: "logo" | "studio", length: number, height: number) {
  const pixels = Math.round(height * PIXELS);
  const texture = canvasTexture(PRINT_LENGTH * PIXELS, pixels, (context) => {
    context.fillStyle = SIDE_COLOR;
    context.fillRect(0, 0, PRINT_LENGTH * PIXELS, pixels);
    context.translate((PRINT_LENGTH * PIXELS) / 2, pixels / 2);
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    (name === "logo" ? logo : studio)(context, pixels);
  });
  // The print keeps its size in the middle; its plain edges fill the rest.
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.repeat.x = length / PRINT_LENGTH;
  texture.offset.x = (1 - texture.repeat.x) / 2;
  return texture;
}
