import { LAWN_HALF, type Vec2 } from "./board-layout.js";

// The open lawn in the middle of the board, in board units. A printed ring holds
// the dice, their total and the roll button, stepping stones lead from it to the
// four corners, and a few low trees stand near the edge. Everything repeats on
// each quarter, so the lawn looks the same from every side the board rests on.

/** Where the dice rest inside the ring, square to the player, and their width. */
export const DICE_REST: readonly Vec2[] = [
  [-0.56, 0.56],
  [0.56, -0.56],
];
export const DIE_WIDTH = 0.75;
/** Side of the scoreboard with the dice total. */
export const TOTAL_SIZE = 0.7;

/** The printed ring around the place where the dice land. */
export const DICE_RING = { radius: 2.45, width: 0.06 } as const;

/** Distances from the center of the stepping stones on each path to a corner. */
export const STONES: readonly number[] = [2.75, 3.11, 3.47, 3.83, 4.19];
/** Longest half width of a stepping stone. */
export const STONE_RADIUS = 0.135;

/** The point after `turns` quarter turns of the board. */
export function quarterTurn([x, z]: Vec2, turns: number): Vec2 {
  return turns > 0 ? quarterTurn([-z, x], turns - 1) : [x, z];
}

export type LawnTree = { readonly position: Vec2; readonly scale: number };

/** One corner's trees: a larger and a smaller one, on both sides of its path. */
const CORNER_TREES: readonly LawnTree[] = [
  { position: [2.7, 1.9], scale: 1.05 },
  { position: [1.86, 2.86], scale: 0.7 },
];

export const LAWN_TREES: readonly LawnTree[] = [0, 1, 2, 3].flatMap((turns) =>
  CORNER_TREES.map(({ position, scale }) => ({
    position: quarterTurn(position, turns),
    scale,
  })),
);

/**
 * How tall something may stand without hiding a lot or a pawn beyond the lawn,
 * whichever side of the board faces the player: seen from the camera, a height h
 * hides h of ground behind it along each axis of the board.
 */
export function lawnCap([x, z]: Vec2, radius: number) {
  return LAWN_HALF - Math.max(Math.abs(x), Math.abs(z)) - radius;
}
