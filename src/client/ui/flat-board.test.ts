import { describe, expect, it } from "vitest";
import { SEATS } from "../../shared/board/index.js";
import { flatCell, flatPawns } from "./flat-board.js";

const TILES = Array.from({ length: 32 }, (_, tile) => tile);
const all = (position: number) =>
  flatPawns(SEATS.map((seat) => ({ seat, position })));

describe("the 2D board", () => {
  it("lays the spaces in a ring, clockwise from the bottom right", () => {
    const cells = TILES.map(flatCell);
    expect([0, 8, 16, 24].map((tile) => cells[tile])).toEqual([
      { side: "corner", column: 9, row: 9 },
      { side: "corner", column: 1, row: 9 },
      { side: "corner", column: 1, row: 1 },
      { side: "corner", column: 9, row: 1 },
    ]);
    expect(
      new Set(cells.map(({ column, row }) => `${column}/${row}`)).size,
    ).toBe(32);
    // Each step goes to a neighbour, back to Start included.
    for (const tile of TILES) {
      const next = cells[(tile + 1) % 32];
      expect(
        Math.abs(cells[tile].column - next.column) +
          Math.abs(cells[tile].row - next.row),
      ).toBe(1);
    }
  });

  it("gives everybody on a crowded space their own place", () => {
    for (const tile of TILES)
      expect(new Set(all(tile).map(({ style }) => style.translate)).size).toBe(
        SEATS.length,
      );
  });

  it("puts the player in turn before the others", () => {
    const pawns = flatPawns(
      SEATS.map((seat) => ({ seat, position: 28 })),
      3,
    );
    const front = Math.max(...pawns.map(({ style }) => Number(style.zIndex)));
    expect(
      pawns
        .filter(({ style }) => style.zIndex === front)
        .map(({ seat }) => seat),
    ).toEqual([3]);
  });
});
