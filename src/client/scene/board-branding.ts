import {
  BOARD_BOTTOM,
  BOARD_EDGE,
  BOARD_SEAM,
  sideFrame,
  type Vec3,
} from "./board-layout.js";

// The two names on the board's outer side, like the edge of a boxed game: the
// game's logo on two opposite sides, the studio's smaller credit on the others.
// The camera always sees two neighbouring sides, so every quarter turn shows one
// of each. Both are proper nouns, so neither changes with the language.

export type BoardName = "logo" | "studio";
/** The name on each side of the board. */
export const SIDE_NAMES: readonly BoardName[] = [
  "logo",
  "studio",
  "logo",
  "studio",
];
/** Room for a name, in board units: the full height of the base. */
export const NAME_LENGTH = 2.4;
export const NAME_HEIGHT = BOARD_SEAM - BOARD_BOTTOM;
/** Kept in front of the base, so both never share a plane. */
const LIFT = 0.004;

/** The middle of a side's name, and its turn: its text reads from outside. */
export function namePlace(side: number): { position: Vec3; rotation: number } {
  const [x, z] = sideFrame(side).inward;
  const out = -(BOARD_EDGE + LIFT);
  return {
    position: [x * out, (BOARD_BOTTOM + BOARD_SEAM) / 2, z * out],
    rotation: Math.atan2(-x, -z),
  };
}

// The logo of the menus and of favicon.svg, in ivory for the dark base.
const IVORY = "#f6eee6";
const CORAL = "#ec6a55";
const GOLD = "#ffcb55";
const FONT = "'Trebuchet MS', sans-serif";

/** Paints the logo in the middle of the context; `unit` is pixels per board unit. */
export function paintLogo(context: CanvasRenderingContext2D, unit: number) {
  const size = 0.3 * unit;
  // The mark and its gap, in letter heights, as beside the menu's logo.
  const mark = size * 0.78;
  const gap = size * 0.26;
  context.font = `900 ${size}px ${FONT}`;
  context.letterSpacing = `${size * -0.02}px`;
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  const width = mark + gap + context.measureText("polytour.").width;
  const left = -width / 2;

  // Four squares of 17 with a gap of 4, turned as in favicon.svg.
  context.save();
  context.translate(left + mark / 2, 0);
  context.rotate((-12 * Math.PI) / 180);
  context.scale(mark / 38, mark / 38);
  const squares: readonly (readonly [number, number, string])[] = [
    [-19, -19, CORAL],
    [2, -19, IVORY],
    [-19, 2, IVORY],
    [2, 2, GOLD],
  ];
  for (const [x, y, color] of squares) {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(x, y, 17, 17, 4);
    context.fill();
  }
  context.restore();

  const text = left + mark + gap;
  const baseline = size * 0.24;
  context.fillStyle = IVORY;
  context.fillText("polytour", text, baseline);
  context.fillStyle = CORAL;
  context.fillText(".", text + context.measureText("polytour").width, baseline);
}

/** Paints the studio's credit in the middle of the context. */
export function paintStudio(context: CanvasRenderingContext2D, unit: number) {
  const size = 0.23 * unit;
  context.font = `700 ${size}px ${FONT}`;
  context.letterSpacing = `${size * 0.03}px`;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.fillStyle = `${IVORY}d9`;
  context.fillText("Rusutsu Studios", 0, size * 0.3);
}
