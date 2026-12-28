import { expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
} from "../../shared/engine/index.js";
import { eventText, latestLines } from "./game-log.js";

const { state } = createGame(
  DEFAULT_GAME_CONFIG,
  [
    { playerId: "ada", name: "Ada", control: "human" },
    { playerId: "bea", name: "Bea", control: "human" },
  ],
  7,
  { now: 0 },
);
const paid = (amount: number): GameEvent => ({
  type: "MoneyTransferred",
  from: 0,
  to: 1,
  amount,
  reason: "Tax",
});
const closed: GameEvent = { type: "DecisionClosed" };
const events = [closed, paid(1), closed, closed, paid(2), paid(3), closed];

it("writes the last lines, latest first, without the silent events", () => {
  expect(latestLines(events, state, 2)).toEqual([
    { key: 5, content: eventText(paid(3), state) },
    { key: 4, content: eventText(paid(2), state) },
  ]);
});

it("writes them all when there are fewer", () => {
  expect(latestLines(events, state, 40).map(({ key }) => key)).toEqual([
    5, 4, 1,
  ]);
  expect(latestLines([closed], state, 40)).toEqual([]);
});
