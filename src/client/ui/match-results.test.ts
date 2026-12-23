import { expect, test } from "vitest";
import type { Seat } from "../../shared/engine/index.js";
import { podiumRanks } from "./MatchResults.js";

const ranks = (...worths: number[]) =>
  podiumRanks(
    worths.map((netWorth, index) => ({ seat: index as Seat, netWorth })),
  );

test("the podium counts the places after the winner", () => {
  expect(ranks(5, 3, 2, 1)).toEqual([1, 2, 3, 4]);
  expect(ranks(5, 0)).toEqual([1, 2]);
});

test("equal fortunes keep the engine's order and never share a step", () => {
  expect(ranks(5, 3, 3, 1)).toEqual([1, 2, 3, 4]);
  // Three bankrupt players: the last one standing among them comes second.
  expect(ranks(5, 0, 0, 0)).toEqual([1, 2, 3, 4]);
});

test("the winner stands first, even beside a richer or equal rival", () => {
  expect(ranks(5, 5, 2)).toEqual([1, 2, 3]);
  expect(ranks(2, 9, 9)).toEqual([1, 2, 3]);
});
