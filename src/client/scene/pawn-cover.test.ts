import { describe, expect, it } from "vitest";
import { BOARD, SEATS } from "../../shared/board/index.js";
import { BOARD_ELEVATION } from "./board-framing.js";
import { hidesPrint } from "./pawn-cover.js";
import { ALONE, type PawnPlace } from "./pawn-places.js";

const placesOf = (count: number) =>
  Array.from({ length: count }, (_, place): PawnPlace => ({ place, count }));
const FOUR = placesOf(4);
const EIGHT = placesOf(SEATS.length);
/** One lot on every side of the board. */
const LOTS = [2, 12, 20, 28] as const;
const TURN = Math.PI / 2;

describe("what a waiting pawn hides", () => {
  it("leaves every price readable behind a pawn alone on its space", () => {
    const fading = BOARD.map(({ index }) => index).filter(
      (index) => index % 8 !== 0 && hidesPrint(index, ALONE),
    );
    // Beside the top corner, only its upright name is behind them.
    expect(fading).toEqual([15, 17]);
  });

  it("knows which places of a lot stand before its amount", () => {
    // The back row of four stands over the amount.
    for (const tile of LOTS) {
      expect(hidesPrint(tile, FOUR[0]), `${tile}`).toBe(false);
      expect(hidesPrint(tile, FOUR[3]), `${tile}`).toBe(true);
    }
    // Half a turn puts the pavement behind the prices of the same lots.
    for (const tile of LOTS)
      expect(hidesPrint(tile, ALONE, Math.PI)).toBe(false);
  });

  it("counts the name of the corner at the top, whichever it is", () => {
    // Pawns stand in front of that corner, so on its name.
    for (const [tile, yaw] of [
      [8, -TURN],
      [16, 0],
      [24, TURN],
    ] as const) {
      const hiding = FOUR.filter((place) => hidesPrint(tile, place, yaw));
      expect(hiding.length, `${tile}`).toBeGreaterThan(1);
      // At the bottom of the screen nothing stands behind them.
      for (const place of EIGHT)
        expect(hidesPrint(tile, place, yaw + Math.PI)).toBe(false);
    }
    // Start's arrow is printed flat: the pawns of a big table reach it once the
    // board is turned, never before.
    for (const place of EIGHT) expect(hidesPrint(0, place)).toBe(false);
    expect(EIGHT.some((place) => hidesPrint(0, place, Math.PI))).toBe(true);
  });

  it("follows the tilt of the board", () => {
    // Seen from above a pawn covers little more than its feet.
    const above = BOARD_ELEVATION.max - BOARD_ELEVATION.default;
    for (const tile of LOTS)
      expect(hidesPrint(tile, ALONE, 0, above)).toBe(false);
    // From low down even a pawn alone reaches a price.
    const low = BOARD_ELEVATION.min - BOARD_ELEVATION.default;
    for (const tile of LOTS) expect(hidesPrint(tile, ALONE, 0, low)).toBe(true);
  });
});
