import type { Vec2 } from "./board-layout.js";

// The two names printed flat on the lawn: the game's logo and, smaller, the
// studio's credit. They lie on the grass strips in front of the town's two near
// streets, which stay clear so that nothing hides what is built there. Both are
// proper nouns, so neither changes with the language.

export type BrandPrint = {
  /** Middle of the print: x/z in the town's units, like everything around it. */
  readonly position: Vec2;
  /** Longest it may be along its text, in the same units. */
  readonly length: number;
  readonly height: number;
  /** Canvas turn that makes the text read upright on that side of the board. */
  readonly rotation: number;
};

/** On the strip facing side 0, at the front left of the screen. */
export const LOGO_PRINT: BrandPrint = {
  position: [0.02, 2.54],
  length: 2.36,
  height: 0.5,
  rotation: 0,
};
/** On the strip facing side 3, at the front right of the screen. */
export const STUDIO_PRINT: BrandPrint = {
  position: [2.54, -0.02],
  length: 2.36,
  height: 0.32,
  rotation: -Math.PI / 2,
};
/** The sides whose grass strip carries a print, so no footpath crosses it. */
export const BRANDED_SIDES: readonly number[] = [0, 3];

// The logo of the menus and of favicon.svg.
const BRAND_INK = "#173b45";
const BRAND_CORAL = "#c74024";
const BRAND_GOLD = "#ffcb55";
const BRAND_PAPER = "#fffaf0";
const BRAND_FONT = "'Trebuchet MS', sans-serif";

/** Letters are drawn in real pixels: a font size below one pixel is unreliable. */
function onLawn(
  context: CanvasRenderingContext2D,
  unit: number,
  print: BrandPrint,
  draw: (length: number) => void,
) {
  context.save();
  context.translate(print.position[0], print.position[1]);
  context.rotate(print.rotation);
  context.scale(1 / unit, 1 / unit);
  context.textAlign = "left";
  context.textBaseline = "alphabetic";
  context.lineJoin = "round";
  draw(print.length * unit);
  context.restore();
}

function paintLogo(
  context: CanvasRenderingContext2D,
  unit: number,
  length: number,
) {
  const setFont = (size: number) => {
    context.font = `900 ${size}px ${BRAND_FONT}`;
    context.letterSpacing = `${size * -0.04}px`;
  };
  // The mark and its gap, in letter heights, as beside the menu's logo.
  const MARK = 0.8;
  const GAP = 0.26;
  const widthAt = (size: number) => {
    setFont(size);
    return size * (MARK + GAP) + context.measureText("polytour.").width;
  };
  const wanted = 0.42 * unit;
  const size = Math.min(wanted, (wanted * length) / widthAt(wanted));
  const left = -widthAt(size) / 2;
  const baseline = size * 0.26;

  // Four squares of 17 with a gap of 4, turned as in favicon.svg.
  context.save();
  context.translate(left + (size * MARK) / 2, 0);
  context.rotate((-12 * Math.PI) / 180);
  context.scale((size * MARK) / 38, (size * MARK) / 38);
  const squares: readonly (readonly [number, number, string])[] = [
    [-19, -19, BRAND_CORAL],
    [2, -19, BRAND_INK],
    [-19, 2, BRAND_INK],
    [2, 2, BRAND_GOLD],
  ];
  context.strokeStyle = BRAND_PAPER;
  context.lineWidth = 6;
  for (const outline of [true, false])
    for (const [x, y, color] of squares) {
      context.beginPath();
      context.roundRect(x, y, 17, 17, 4);
      context.fillStyle = color;
      if (outline) context.stroke();
      else context.fill();
    }
  context.restore();

  const text = left + size * (MARK + GAP);
  context.strokeStyle = BRAND_PAPER;
  context.lineWidth = size * 0.14;
  context.strokeText("polytour.", text, baseline);
  context.fillStyle = BRAND_INK;
  context.fillText("polytour", text, baseline);
  context.fillStyle = BRAND_CORAL;
  context.fillText(".", text + context.measureText("polytour").width, baseline);
}

function paintStudio(
  context: CanvasRenderingContext2D,
  unit: number,
  length: number,
) {
  const name = "Rusutsu Studios";
  const setFont = (size: number) => {
    context.font = `800 ${size}px ${BRAND_FONT}`;
  };
  const wanted = 0.24 * unit;
  setFont(wanted);
  const size = Math.min(
    wanted,
    (wanted * length) / context.measureText(name).width,
  );
  setFont(size);
  context.textAlign = "center";
  context.fillStyle = `${BRAND_INK}bf`;
  context.fillText(name, 0, size * 0.26);
}

/** Prints both names on the lawn; `unit` is the pixels per unit of the town. */
export function paintBoardBranding(
  context: CanvasRenderingContext2D,
  unit: number,
) {
  onLawn(context, unit, LOGO_PRINT, (length) =>
    paintLogo(context, unit, length),
  );
  onLawn(context, unit, STUDIO_PRINT, (length) =>
    paintStudio(context, unit, length),
  );
}
