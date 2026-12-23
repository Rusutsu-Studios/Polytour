/**
 * What fills the middle of the board. Each player picks it for their own
 * screen: the 3D town, a mown garden with a few low trees, or a flat print with
 * nothing standing on it.
 */
export const BOARD_CENTERS = [
  "town",
  "garden",
  "classic",
  "map",
  "mat",
  "sky",
] as const;
export type BoardCenter = (typeof BOARD_CENTERS)[number];

export function isBoardCenter(value: unknown): value is BoardCenter {
  return BOARD_CENTERS.some((center) => center === value);
}
