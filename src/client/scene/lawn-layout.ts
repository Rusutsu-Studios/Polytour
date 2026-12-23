import { LAWN_HALF, type Vec2 } from "./board-layout.js";

// The open lawn in the middle of the board, in board units. The dice land in a
// ring at its center, stepping stones lead from there to the four corners, and
// a few low trees stand near the edge. Everything repeats on each quarter of the
// lawn, so the board looks the same from every side it can rest on.

/** Where the dice rest inside the ring, square to the player, and their width. */
export const DICE_REST: readonly Vec2[] = [
  [-0.56, 0.56],
  [0.56, -0.56],
];
export const DIE_WIDTH = 0.75;
/** Side of the scoreboard with the dice total. */
export const TOTAL_SIZE = 0.7;

/** The printed ring that the dice stay inside. */
export const DICE_RING = { radius: 1.56, width: 0.05 } as const;

/** Distances from the center of each stepping stone on a path to a corner. */
export const STONES: readonly number[] = Array.from(
  { length: 7 },
  (_, step) => 1.95 + step * 0.36,
);

/**
 * How tall something may stand without hiding a lot or a pawn beyond the lawn,
 * whichever side of the board faces the player: seen from the camera, a height h
 * hides h of ground behind it along each axis of the board.
 */
export function lawnCap([x, z]: Vec2, radius: number) {
  return LAWN_HALF - Math.max(Math.abs(x), Math.abs(z)) - radius;
}

export type LawnTree = { readonly position: Vec2; readonly scale: number };

/** The planting of one corner, on both sides of its path. */
const CORNER_TREES: readonly LawnTree[] = [
  { position: [2.76, 2.08], scale: 1 },
  { position: [2.08, 2.76], scale: 1 },
  { position: [2.98, 1.68], scale: 0.66 },
  { position: [1.68, 2.98], scale: 0.66 },
];

/** The point after `turns` quarter turns of the board. */
export function quarterTurn([x, z]: Vec2, turns: number): Vec2 {
  return turns > 0 ? quarterTurn([-z, x], turns - 1) : [x, z];
}

export const LAWN_TREES: readonly LawnTree[] = [0, 1, 2, 3].flatMap((turns) =>
  CORNER_TREES.map(({ position, scale }) => ({
    position: quarterTurn(position, turns),
    scale,
  })),
);
