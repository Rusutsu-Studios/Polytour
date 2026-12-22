import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  assignPawns,
  DEFAULT_PAWNS,
  ECONOMY,
  PAWNS,
  type PawnHolder,
  SEATS,
} from "./index.js";

describe("figurines", () => {
  it("offers more figurines than places, with a different one at each place", () => {
    expect(PAWNS.length).toBeGreaterThan(ECONOMY.maximumPlayers);
    expect(new Set(Object.values(DEFAULT_PAWNS)).size).toBe(SEATS.length);
    expect([
      ...assignPawns(SEATS.map((seat) => ({ seat, control: "human" }))),
    ]).toEqual(SEATS.map((seat) => [seat, DEFAULT_PAWNS[seat]]));
  });
  it("lets a person's choice win over a bot and over a place's own figurine", () => {
    const pawns = assignPawns([
      { seat: 0, control: "bot", pawn: "duck" },
      { seat: 1, control: "human", pawn: "duck" },
      { seat: 2, control: "human", pawn: "top-hat" },
      { seat: 3, control: "human" },
    ]);
    expect(pawns.get(1)).toBe("duck");
    expect(pawns.get(2)).toBe("top-hat");
    // The bot steps back to its own figurine; seat 3's was already chosen.
    expect(pawns.get(3)).toBe("cap");
    expect(pawns.get(0)).toBe("beanie");
  });
  it("never gives two players the same figurine", () => {
    fc.assert(
      fc.property(
        fc.subarray([...SEATS]),
        fc.array(fc.constantFrom(...PAWNS, null), {
          minLength: 8,
          maxLength: 8,
        }),
        fc.array(fc.constantFrom("human" as const, "bot" as const), {
          minLength: 8,
          maxLength: 8,
        }),
        (seats, wishes, controls) => {
          const holders: PawnHolder[] = seats.map((seat) => ({
            seat,
            control: controls[seat],
            pawn: wishes[seat],
          }));
          const pawns = assignPawns(holders);
          expect(pawns.size).toBe(seats.length);
          expect(new Set(pawns.values()).size).toBe(seats.length);
          // Freezing the result at the start of a match changes nothing.
          expect(
            assignPawns(
              holders.map((holder) => ({
                ...holder,
                pawn: pawns.get(holder.seat),
              })),
            ),
          ).toEqual(pawns);
        },
      ),
      { numRuns: 200, seed: 20261222 },
    );
  });
});
