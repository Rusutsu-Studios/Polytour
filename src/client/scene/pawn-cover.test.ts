import { describe, expect, it } from "vitest";
import { SEATS } from "../../shared/board/index.js";
import { BOARD_ELEVATION } from "./board-framing.js";
import { hidesPrint } from "./pawn-cover.js";

const TABLE = SEATS.slice(0, 4);
/** One lot on every side of the board. */
const LOTS = [2, 12, 20, 28] as const;
const TURN = Math.PI / 2;

describe("what a waiting pawn hides", () => {
  it("knows which places of a lot stand before its amount", () => {
    // The fourth place of a lot is behind the others, over its own amount.
    for (const tile of LOTS) {
      expect(hidesPrint(0, tile), `${tile}`).toBe(false);
      expect(hidesPrint(3, tile), `${tile}`).toBe(true);
    }
    // Half a turn puts the pavement behind the prices of the same lots.
    for (const seat of TABLE)
      for (const tile of LOTS)
        expect(hidesPrint(seat, tile, false, Math.PI)).toBe(false);
  });

  it("counts the name of the corner at the top, whichever it is", () => {
    // Pawns stand in front of that corner, so on its name.
    for (const [tile, yaw] of [
      [8, -TURN],
      [16, 0],
      [24, TURN],
    ] as const) {
      const hiding = TABLE.filter((seat) => hidesPrint(seat, tile, false, yaw));
      expect(hiding.length, `${tile}`).toBeGreaterThan(1);
      // At the bottom of the screen nothing stands behind them.
      for (const seat of SEATS)
        expect(hidesPrint(seat, tile, true, yaw + Math.PI)).toBe(false);
    }
    // Start's arrow is printed flat: the pawns of a big table reach it once the
    // board is turned, never before.
    for (const seat of SEATS) expect(hidesPrint(seat, 0, true)).toBe(false);
    expect(SEATS.some((seat) => hidesPrint(seat, 0, true, Math.PI))).toBe(true);
  });

  it("follows the tilt of the board", () => {
    // Seen from above a pawn covers little more than its feet.
    const above = BOARD_ELEVATION.max - BOARD_ELEVATION.default;
    for (const seat of SEATS)
      for (const tile of LOTS)
        expect(hidesPrint(seat, tile, true, 0, above)).toBe(false);
    // From low down even the first place reaches a price.
    const low = BOARD_ELEVATION.min - BOARD_ELEVATION.default;
    for (const tile of LOTS)
      expect(hidesPrint(0, tile, false, 0, low)).toBe(true);
  });
});
