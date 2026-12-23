import { describe, expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PendingDecision,
  type PublicState,
  toPublic,
} from "../../shared/engine/index.js";
import { sellerKeepsLooking } from "./considering.js";

const base = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    ["Seller", "Watcher", "Third player"].map((name, index) => ({
      playerId: `test-player-${index}`,
      name,
      control: "human" as const,
    })),
    7,
    { now: 0 },
  ).state,
);
const sell: PendingDecision = {
  kind: "sell",
  seat: 0,
  targets: [1, 6],
  creditor: 1,
  deadline: 60_000,
};
const selling: PublicState = { ...base, pending: sell };

const refused: GameEvent = {
  type: "PauseChanged",
  pause: null,
  pauseCooldownUntil: 300_000,
};
const resumed: GameEvent = {
  type: "GameResumed",
  seat: 1,
  pending: { ...sell, deadline: 90_000 },
  matchDeadline: null,
};
const control = (seat: 0 | 2): GameEvent => ({
  type: "PlayerControlChanged",
  seat,
  control: "bot",
});
const sold: GameEvent = {
  type: "PropertySold",
  seat: 0,
  tile: 1,
  amount: 100_000,
};

describe("the city a seller looks at, for those who watch", () => {
  it.each([
    ["a pause vote", [refused]],
    ["the end of a pause", [resumed]],
    ["another player's change of control", [control(2)]],
    ["all of these at once", [refused, control(2), resumed]],
  ])("stays through %s", (_, events) => {
    expect(sellerKeepsLooking(events, selling)).toBe(true);
  });

  it.each([
    ["a sale", [sold]],
    ["a sale beside a pause", [refused, sold]],
    ["a change of control of the seller", [control(0)]],
    [
      "a new decision for the seller",
      [control(2), { type: "DecisionOpened", pending: sell } as const],
    ],
  ])("goes away with %s", (_, events) => {
    expect(sellerKeepsLooking(events, selling)).toBe(false);
  });

  it("goes away when the pending decision is not a sale", () => {
    const rolling: PublicState = {
      ...base,
      pending: { kind: "roll", seat: 0, deadline: 60_000 },
    };
    for (const state of [rolling, { ...base, pending: null }, null])
      expect(sellerKeepsLooking([refused], state)).toBe(false);
  });
});
