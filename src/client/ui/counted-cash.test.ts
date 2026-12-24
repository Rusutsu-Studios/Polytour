import { describe, expect, it } from "vitest";
import {
  applyEvent,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
  type SalaryPaidEvent,
  toPublic,
} from "../../shared/engine/index.js";
import { countedCash } from "./counted-cash.js";

const room: PublicState = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    [
      { playerId: "ada", name: "Ada", control: "human" },
      { playerId: "bea", name: "Bea", control: "human" },
      { playerId: "cam", name: "Cam", control: "human" },
    ],
    11,
    { now: 0 },
  ).state,
);
const start = DEFAULT_GAME_CONFIG.startingCash;

type Salary = Parameters<typeof countedCash>[1]["salary"];

function counted(event: GameEvent, salary?: Salary) {
  const next = applyEvent(room, event);
  return [...countedCash(event, { previous: room, next, salary })];
}

describe("money counted while its event is played", () => {
  it("shows a rent on the payer and the owner, and on nobody else", () => {
    const event: GameEvent = {
      type: "RentPaid",
      seat: 0,
      owner: 2,
      tile: 9,
      amount: 128_000,
    };
    expect(counted(event)).toEqual([
      [0, start - 128_000],
      [2, start + 128_000],
    ]);
  });

  it("counts a purchase down on the buyer", () => {
    const event: GameEvent = {
      type: "PropertyBought",
      seat: 1,
      tile: 1,
      level: 0,
      amount: 60_000,
    };
    expect(counted(event)).toEqual([[1, start - 60_000]]);
  });

  it("leaves a tax to its own moment", () => {
    const event: GameEvent = {
      type: "MoneyTransferred",
      from: 0,
      to: null,
      amount: 100_000,
      reason: "Tax",
    };
    expect(applyEvent(room, event).players[0].cash).toBe(start - 100_000);
    expect(counted(event)).toEqual([]);
  });

  it("waits for the pawn to cross Start before it counts a salary", () => {
    const event: SalaryPaidEvent = {
      type: "SalaryPaid",
      seat: 0,
      amount: 400_000,
      cash: start + 400_000,
    };
    expect(counted(event)).toEqual([[0, start + 400_000]]);
    expect(counted(event, { event, settle: () => true })).toEqual([]);
  });

  it("counts nothing without a view to start from", () => {
    const event: GameEvent = { type: "DecisionClosed" };
    expect(countedCash(event, { previous: null, next: room }).size).toBe(0);
  });
});
