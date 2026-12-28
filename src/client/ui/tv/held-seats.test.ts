import { describe, expect, it } from "vitest";
import type { PendingDecision } from "../../../shared/engine/index.js";
import { decisionKey, heldSeats } from "./held-seats.js";

const roll: PendingDecision = { kind: "roll", seat: 0, deadline: 1000 };

describe("the players a television answers for", () => {
  it("leaves a player to the phone they hold", () => {
    expect(heldSeats([], [0, 1], roll, null)).toEqual([]);
    expect(heldSeats([1], [0, 1], roll, null)).toEqual([1]);
  });

  it("keeps a choice begun in front of it when the phone wakes up", () => {
    expect(heldSeats([], [0], roll, decisionKey(roll))).toEqual([0]);
    expect(heldSeats([1], [0, 1], roll, decisionKey(roll))).toEqual([1, 0]);
  });

  it("gives the next choice of the same player to the phone", () => {
    const next: PendingDecision = { kind: "roll", seat: 0, deadline: 2000 };
    expect(heldSeats([], [0], next, decisionKey(roll))).toEqual([]);
    expect(heldSeats([], [0], null, decisionKey(roll))).toEqual([]);
    expect(heldSeats([], [0], null, null)).toEqual([]);
  });

  it("never answers for somebody who plays elsewhere", () => {
    expect(heldSeats([], [1], roll, decisionKey(roll))).toEqual([]);
  });
});
