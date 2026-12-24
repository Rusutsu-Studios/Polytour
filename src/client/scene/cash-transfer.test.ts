import { describe, expect, it } from "vitest";
import { type BoardRule, getBoard } from "../../shared/board/index.js";
import { cashTransfer } from "./cash-transfer.js";

const RULES: readonly BoardRule[] = ["country", "legacy"];
const paid = (reason: string, rule: BoardRule) =>
  cashTransfer(
    { type: "MoneyTransferred", from: 1, to: null, amount: 50_000, reason },
    rule,
  );

describe("where money flies", () => {
  it.each([
    ["Island release", "island"],
    ["Championship", "championship"],
    ["World Tour", "world-tour"],
    ["Tax", "tax"],
  ])("pays on the space that asks for it: %s", (reason, kind) => {
    for (const rule of RULES) {
      const tile = getBoard(rule).find((space) => space.kind === kind)?.index;
      expect(tile).toBeDefined();
      expect(paid(reason, rule)).toEqual({
        from: 1,
        to: null,
        amount: 50_000,
        tile,
      });
    }
  });

  it.each(["Parking Fine", "Windfall"])(
    "settles a Chance card with the bank on Start: %s",
    (reason) => {
      for (const rule of RULES)
        expect(paid(reason, rule)).toEqual({
          from: 1,
          to: null,
          amount: 50_000,
        });
    },
  );

  it("pays for a purchase on the space itself", () => {
    expect(
      cashTransfer(
        {
          type: "PropertyBought",
          seat: 2,
          tile: 9,
          level: 1,
          amount: 80_000,
        },
        "country",
      ),
    ).toEqual({ from: 2, to: null, amount: 80_000, tile: 9 });
  });
});
