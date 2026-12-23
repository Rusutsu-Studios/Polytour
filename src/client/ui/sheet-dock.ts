import type { BoardInsets } from "../scene/board-framing.js";
import { tileCenter } from "../scene/board-layout.js";

// A sheet docks on the side of the window opposite the space it talks about,
// and the board steps aside so that nothing on it is ever covered.
export type SheetSide = "left" | "right";
export type SheetDock = {
  side: SheetSide;
  /** A small sheet in the bottom corner, for answers given on the board. */
  compact: boolean;
};
/** What the board makes room for, and the space it must keep in sight. */
export type BoardDock = SheetDock & { focus: number | null };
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

/** The board without its buildings: width against height, then the reverse. */
const SPAN = 1.6505;
const DIAMOND = 0.593;

/** The board's width on screen in a free part of the window, as frameBoard fits it. */
export function boardSpan(
  { width, height }: BoardWindow,
  free: BoardInsets,
): number {
  return Math.min(
    width - free.left - free.right,
    (height - free.top - free.bottom) * SPAN,
  );
}

/**
 * Beside a corner sheet the board slides over, and only in a window closer to
 * a square does it shrink too, until its diamond passes above the sheet.
 */
function besideCorner(
  view: BoardWindow,
  base: BoardInsets,
  right: boolean,
): BoardInsets {
  const { width, height, ui } = view;
  const span = boardSpan(view, base);
  const top = height - (SHEET.gutter + SHEET.compactHeight) * ui;
  const near = (right ? SHEET.gutter : SHEET.left) + SHEET.compactWidth;
  const far = (right ? SHEET.rail + SHEET.gutter : SHEET.gutter) * ui;
  const rest = (base.top + height - base.bottom) / 2;
  for (let scale = 1; ; scale -= 0.02) {
    const half = (span * scale) / 2;
    // Up with it, away from the sheet.
    const middle = rest - 0.15 * height * (1 - scale);
    // How far from the sheet the middle has to be, and how far it can go.
    const needed =
      half - Math.max(0, top - middle) / DIAMOND - width / 2 + near * ui;
    const room = width / 2 - half - far;
    if (needed <= room || scale < 0.7) {
      const nudge = Math.max(0, Math.min(room, Math.max(needed, 120 * ui)));
      const x = width / 2 + (right ? -nudge : nudge);
      const tall = ((height - base.top - base.bottom) * scale) / 2;
      return {
        top: middle - tall,
        right: width - x - half,
        bottom: height - middle - tall,
        left: x - half,
      };
    }
  }
}

/** The free part of the window while a sheet stands beside the board. */
export function dockInsets(
  view: BoardWindow,
  base: BoardInsets,
  dock: SheetDock | null,
): BoardInsets {
  if (!dock || view.width <= NARROW) return base;
  const { width, height, ui } = view;
  const right = dock.side === "right";
  if (dock.compact) return besideCorner(view, base, right);
  const from =
    (right
      ? SHEET.rail + SHEET.gutter
      : SHEET.left + SHEET.width + SHEET.gutter) * ui;
  const to =
    width - (right ? SHEET.width + 2 * SHEET.gutter : SHEET.gutter) * ui;
  const scale = Math.min(1, (to - from) / boardSpan(view, base));
  return {
    // A smaller board stays closer to the roll button than to the players.
    top: base.top + 0.4 * height * (1 - scale),
    right: width - to,
    bottom: base.bottom,
    left: from,
  };
}

/** What is going on when the last sheet has closed. */
export type DockSituation = {
  /** Dice, pawns or money are moving, or the server has not answered yet. */
  moving: boolean;
  /** The pause menu hides the board. */
  covered: boolean;
  /** The next move belongs to someone on this screen. */
  playsHere: boolean;
  /** That move is the roll: its button must stay where it first appears. */
  rolls: boolean;
  /** The player set the decision aside to look at the board. */
  setAside: boolean;
  /** The sheet that closed was a tool or a space the player had opened. */
  openedByPlayer: boolean;
};

/**
 * When the board may come back to the middle: at once when the player asked
 * for it, the turn has passed or the dice are next, never under something that
 * moves, and otherwise only after a calm moment.
 */
export function dockRelease({
  moving,
  covered,
  playsHere,
  rolls,
  setAside,
  openedByPlayer,
}: DockSituation): "now" | "wait" | "after-calm" {
  if (openedByPlayer) return "now";
  if (moving || covered) return "wait";
  return setAside || rolls || !playsHere ? "now" : "after-calm";
}
