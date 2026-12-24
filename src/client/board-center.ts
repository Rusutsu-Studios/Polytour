/**
 * What fills the middle of the board. Each player picks it for their own
 * screen: a mown garden with a few low trees, the 3D town, or a flat print with
 * nothing standing on it. The choices stand in this order everywhere.
 */
export const BOARD_CENTERS = [
  "garden",
  "town",
  "classic",
  "map",
  "mat",
  "sky",
] as const;
export type BoardCenter = (typeof BOARD_CENTERS)[number];

/** For whoever never chose: calm enough to read the board on a first game. */
export const DEFAULT_BOARD_CENTER: BoardCenter = "garden";

export function isBoardCenter(value: unknown): value is BoardCenter {
  return BOARD_CENTERS.some((center) => center === value);
}
