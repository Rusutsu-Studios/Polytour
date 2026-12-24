import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  assignPawns,
  DEFAULT_PAWNS,
  ECONOMY,
  PAWNS,
  type PawnHolder,
  SEATS,
  savedPawn,
} from "./index.js";

describe("pieces", () => {
  it("offers more pieces than places, with a different one at each place", () => {
    expect(PAWNS.length).toBeGreaterThan(ECONOMY.maximumPlayers);
    expect(new Set(Object.values(DEFAULT_PAWNS)).size).toBe(SEATS.length);
    expect([
      ...assignPawns(SEATS.map((seat) => ({ seat, control: "human" }))),
    ]).toEqual(SEATS.map((seat) => [seat, DEFAULT_PAWNS[seat]]));
  });
  it("lets a person's choice win over a bot and over a place's own piece", () => {
    const pawns = assignPawns([
      { seat: 0, control: "bot", pawn: "duck" },
      { seat: 1, control: "human", pawn: "duck" },
      { seat: 2, control: "human", pawn: "top-hat" },
      { seat: 3, control: "human" },
    ]);
    expect(pawns.get(1)).toBe("duck");
    expect(pawns.get(2)).toBe("top-hat");
    // The bot steps back to its own piece; seat 3's was already chosen.
    expect(pawns.get(3)).toBe("car");
    expect(pawns.get(0)).toBe("balloon");
  });
  it("reads the figurines of older rooms as pieces that are all different", () => {
    const former = [
      ...["cap", "beanie", "wizard", "top-hat", "dog", "car"],
      ...["cat", "rocket", "duck", "robot", "boat", "dino"],
    ];
    const pieces = former.map(savedPawn);
    expect(new Set(pieces)).toEqual(new Set(PAWNS));
    // Whoever chose one that is still there keeps it.
    for (const pawn of PAWNS) expect(savedPawn(pawn)).toBe(pawn);
    expect(savedPawn("dragon")).toBeUndefined();
    expect(savedPawn("toString")).toBeUndefined();
  });
  it("never gives two players the same piece", () => {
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
