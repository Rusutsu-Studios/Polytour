import type { CSSProperties } from "react";
import type { Seat } from "../../shared/engine/index.js";

/** The edge of the ring a space lies on; a corner belongs to two. */
export type FlatSide = "bottom" | "left" | "top" | "right" | "corner";

/** Corners are this much wider and higher than the spaces between them. */
const CORNER = { cqw: 1.4, cqh: 1.65 };
/** Between two pawns of one space, then between two rows of them. All of these
 * are pixels of the desktop board: `--pawn-step` makes them smaller on a phone. */
const ELBOW = 28;
const ROW = 30;
const PER_ROW = 3;
/** How far a pawn stands from the edge of its space, on the lawn. */
const STEP_IN = 18;

/** Where a space sits: Start at the bottom right, then clockwise. */
export function flatCell(index: number): {
  side: FlatSide;
  column: number;
  row: number;
} {
  const step = index % 8;
  const edge = Math.floor(index / 8);
  const [column, row] = [
    [9 - step, 9],
    [1, 9 - step],
    [1 + step, 1],
    [9, 1 + step],
  ][edge];
  return {
    side:
      step === 0
        ? "corner"
        : (["bottom", "left", "top", "right"] as const)[edge],
    column,
    row,
  };
}

/**
 * A place along one axis of the ring: where the pawns of a line stand, its middle
 * or, on the two outer lines, the edge that looks at the lawn.
 */
function along(line: number, unit: "cqw" | "cqh", offset: number) {
  const corner = CORNER[unit];
  const parts =
    line === 1 ? corner : line === 9 ? corner + 7 : corner + line - 1.5;
  const share = parts / (2 * corner + 7);
  // `--gap` and `--pawn-step` are in BoardFallback.css.
  const gaps = (line === 9 ? 8 : line - 1) - share * 8;
  return `calc(${(share * 100).toFixed(3)}${unit} + ${gaps.toFixed(3)} * var(--gap) + ${offset.toFixed(2)} * var(--pawn-step))`;
}

/**
 * Where everybody stands: on the lawn, against the space they are on, so that no
 * pawn ever hides a name or a price. Those who share a space stand in rows.
 */
export function flatPawns(
  players: readonly { readonly seat: Seat; readonly position: number }[],
  /** Whose turn it is: nobody stands before them. */
  active?: Seat,
): { seat: Seat; tile: number; style: CSSProperties }[] {
  return players.map(({ seat, position }) => {
    const here = players.filter((other) => other.position === position);
    const place = here.findIndex((other) => other.seat === seat);
    const { side, column, row } = flatCell(position);
    // From the space towards the middle of the board.
    const inX = column === 1 ? 1 : column === 9 ? -1 : 0;
    const inY = row === 1 ? 1 : row === 9 ? -1 : 0;
    let x = inX * STEP_IN;
    let y = inY * STEP_IN;
    if (side === "left" || side === "right") x += inX * place * ELBOW;
    else {
      const rank = Math.floor(place / PER_ROW);
      const inRow = Math.min(PER_ROW, here.length - rank * PER_ROW);
      const across = place % PER_ROW;
      x += (inX ? inX * across : across - (inRow - 1) / 2) * ELBOW;
      y += inY * rank * ROW;
    }
    return {
      seat,
      tile: position,
      style: {
        translate: `${along(column, "cqw", x)} ${along(row, "cqh", y)}`,
        // Whoever stands lower on the screen stands in front.
        zIndex:
          seat === active
            ? 100
            : row * 10 + (inY < 0 ? 9 - Math.floor(place / PER_ROW) : place),
      },
    };
  });
}
