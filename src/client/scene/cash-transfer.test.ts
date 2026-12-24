import { describe, expect, it } from "vitest";
import { BOARD, LEGACY_BOARD } from "../../shared/board/index.js";
import { cashTransfer } from "./cash-transfer.js";

const paid = (reason: string) =>
  cashTransfer({
    type: "MoneyTransferred",
    from: 1,
    to: null,
    amount: 50_000,
    reason,
  });

describe("where money flies", () => {
  it("buys the ticket of a World Tour at the airport, not at the bank", () => {
    const tile = paid("World Tour")?.tile;
    for (const board of [BOARD, LEGACY_BOARD])
      expect(board.find(({ index }) => index === tile)?.kind).toBe(
        "world-tour",
      );
  });

  it.each(["Tax", "Island release", "Championship", "Windfall"])(
    "sends other money to the bank on Start: %s",
    (reason) => {
      expect(paid(reason)).toEqual({ from: 1, to: null, amount: 50_000 });
    },
  );

  it("pays for a purchase on the space itself", () => {
    expect(
      cashTransfer({
        type: "PropertyBought",
        seat: 2,
        tile: 9,
        level: 1,
        amount: 80_000,
      }),
    ).toEqual({ from: 2, to: null, amount: 80_000, tile: 9 });
  });
});
