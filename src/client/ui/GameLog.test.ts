import { describe, expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type Seat,
  toPublic,
} from "../../shared/engine/index.js";
import { journalTurns } from "./GameLog.js";

const state = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    ["Camille", "Hugo"].map((name, seat) => ({
      playerId: `journal-${seat}`,
      name,
      control: "human" as const,
    })),
    7,
    { now: 0 },
  ).state,
);
const roll = (seat: Seat): GameEvent => ({
  type: "DiceRolled",
  seat,
  dice: [2, 3],
  isDouble: false,
  purpose: "move",
});
const buy = (seat: Seat, tile: number): GameEvent => ({
  type: "PropertyBought",
  seat,
  tile,
  level: 1,
  amount: 60_000,
});
const next = (activeSeat: Seat): GameEvent => ({
  type: "TurnAdvanced",
  activeSeat,
  round: 1,
  roundSeatsRemaining: [0, 1],
});
const shape = (history: GameEvent[]) =>
  journalTurns(history, state).map((turn) => [turn.seat, turn.entries.length]);

describe("the journal, turn by turn", () => {
  it("groups what happened under the player whose turn it was", () => {
    expect(shape([roll(0), buy(0, 1), next(1), roll(1)])).toEqual([
      [1, 1],
      [0, 2],
    ]);
  });

  it("keeps a second roll of the same player in the same turn", () => {
    expect(shape([roll(0), buy(0, 1), roll(0)])).toEqual([[0, 3]]);
  });

  it("starts a new turn from the dice when the change was not recorded", () => {
    expect(shape([roll(0), roll(1)])).toEqual([
      [1, 1],
      [0, 1],
    ]);
  });

  it("shows the newest first and leaves out a turn with nothing to tell", () => {
    const turns = journalTurns([buy(0, 1), next(1), next(0), roll(0)], state);
    expect(turns.map((turn) => turn.seat)).toEqual([0, null]);
    const keys = journalTurns([roll(0), buy(0, 1), buy(0, 3)], state)[0]
      .entries;
    expect(keys.map((entry) => entry.key)).toEqual([2, 1, 0]);
  });

  it("stops after forty entries, cutting the oldest turn", () => {
    const history = [
      ...Array.from({ length: 30 }, () => roll(0)),
      next(1),
      ...Array.from({ length: 30 }, () => roll(1)),
    ];
    expect(shape(history)).toEqual([
      [1, 30],
      [0, 10],
    ]);
  });
});
