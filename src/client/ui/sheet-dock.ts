import { tileCenter } from "../scene/board-layout.js";

// A sheet docks on the side of the window opposite the space it talks about,
// and the board steps aside so that nothing on it is ever covered.
export type SheetSide = "left" | "right";
export type SheetDock = {
  side: SheetSide;
  /** A small sheet in the bottom corner, for answers given on the board. */
  compact: boolean;
};
export type BoardWindow = { width: number; height: number; ui: number };

/** Interface pixels, the same numbers as in the stylesheets. */
export const SHEET = {
  width: 392,
  compactWidth: 348,
  /** A corner sheet with its figures and two buttons. */
  compactHeight: 296,
  gutter: 16,
  /** The tool rail ends here; a sheet on the left starts after it. */
  rail: 66,
  left: 74,
} as const;
/** Below this width a sheet rises from the bottom and the board stays put. */
export const NARROW = 900;

/** Opposite the space on screen; the spaces in the middle read on the right. */
export function sheetSide(tile: number, yaw = 0): SheetSide {
  const [x, z] = tileCenter(tile);
  const across = (x - z) * Math.cos(yaw) + (x + z) * Math.sin(yaw);
  return across > 0.01 ? "left" : "right";
}

/** The board's width on screen: a copy of frameBoard's insets, tested to match. */
export function boardSpan({ width, height, ui }: BoardWindow): number {
  const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, value));
  const top = clamp(height * 0.11, 78 * ui, 118 * ui);
  const bottom = clamp(height * 0.125, 86 * ui, 134 * ui);
  return Math.min(width * 0.92, (height - top - bottom) * 1.6505);
}

/** The board's height for a width of one: the diamond without its buildings. */
const DIAMOND = 0.593;

/** A shift, and a size around the middle of the window. */
export type BoardAside = { x: number; y: number; scale: number };

/**
 * Beside a corner sheet the board slides over, and only in a window closer to
 * a square does it shrink too, until its diamond passes above the sheet.
 */
function besideCorner(view: BoardWindow, right: boolean): BoardAside {
  const { width, height, ui } = view;
  const span = boardSpan(view);
  const top = height - (SHEET.gutter + SHEET.compactHeight) * ui;
  const near = (right ? SHEET.gutter : SHEET.left) + SHEET.compactWidth;
  const far = (right ? SHEET.rail + SHEET.gutter : SHEET.gutter) * ui;
  for (let scale = 1; ; scale -= 0.02) {
    const half = (span * scale) / 2;
    // Up with it, away from the sheet.
    const y = -0.15 * height * (1 - scale);
    const middle = height / 2 + y;
    // How far from the sheet the middle has to be, and how far it can go.
    const needed =
      half - Math.max(0, top - middle) / DIAMOND - width / 2 + near * ui;
    const free = width / 2 - half - far;
    if (needed <= free || scale < 0.7) {
      const nudge = Math.max(0, Math.min(free, Math.max(needed, 120 * ui)));
      return { x: right ? -nudge : nudge, y, scale };
    }
  }
}

/** How far the board moves, and shrinks when the window is too small. */
export function boardAside(
  view: BoardWindow,
  dock: SheetDock | null,
): BoardAside {
  if (!dock || view.width <= NARROW) return { x: 0, y: 0, scale: 1 };
  const { width, ui } = view;
  const right = dock.side === "right";
  if (dock.compact) return besideCorner(view, right);
  const from =
    (right
      ? SHEET.rail + SHEET.gutter
      : SHEET.left + SHEET.width + SHEET.gutter) * ui;
  const to =
    width - (right ? SHEET.width + 2 * SHEET.gutter : SHEET.gutter) * ui;
  const scale = Math.max(0.5, Math.min(1, (to - from) / boardSpan(view)));
  return {
    x: (from + to - width) / 2,
    // A smaller board stays closer to the roll button than to the players.
    y: 0.2 * view.height * (1 - scale),
    scale,
  };
}
