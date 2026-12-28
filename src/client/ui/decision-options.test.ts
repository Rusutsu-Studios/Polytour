import { describe, expect, it } from "vitest";
import { getBoard } from "../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  legalActions,
  type PublicState,
  toPublic,
} from "../../shared/engine/index.js";
import {
  decisionLedger,
  ISLAND_WAYS,
  levelSteps,
  lockedIslandReason,
  lockedLevelReason,
  ruleCap,
  type TrayPending,
} from "./decision-options.js";

const base: PublicState = toPublic(
  createGame(
    { ...DEFAULT_GAME_CONFIG, festivalCount: 0 },
    ["Ada", "Bea"].map((name, index) => ({
      playerId: `player-${index}`,
      name,
      control: "human" as const,
    })),
    7,
    { now: 0 },
  ).state,
);
const board = getBoard(base.config);
const city = board.findIndex((space) => space.kind === "city");
const beach = board.findIndex((space) => space.kind === "resort");
function asked(pending: object, cash = 2_000_000) {
  const state: PublicState = {
    ...base,
    status: "active",
    activeSeat: 0,
    players: base.players.map((player) =>
      player.seat === 0 ? { ...player, cash } : player,
    ),
    pending: { seat: 0, deadline: 60_000, ...pending } as never,
  };
  return { state, pending: state.pending as TrayPending };
}
const steps = (tile: number, cash?: number) => {
  const { state, pending } = asked({ kind: "buy", tile, maxLevel: 2 }, cash);
  return {
    state,
    pending,
    list: levelSteps(state, pending, 0, legalActions(state, 0)),
  };
};

describe("the answers of a decision, on the board and on a phone", () => {
  it("keeps the levels of a city that cannot be taken yet, locked", () => {
    const { state, pending, list } = steps(city);
    expect(list.map(({ action }) => action.level)).toEqual([0, 1, 2, 3, 4]);
    expect(list.map(({ legal }) => legal)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    const cap = ruleCap(state, pending, 0);
    expect(cap).toBe(2);
    // The rules close these two, whatever the player has.
    expect(lockedLevelReason(state, 3, cap)).not.toBe(
      lockedLevelReason(state, 4, cap),
    );
  });
  it("tells a price out of reach from a rule", () => {
    const { state, pending, list } = steps(city, 60_000);
    expect(list.find(({ action }) => action.level === 2)?.legal).toBe(false);
    const cap = ruleCap(state, pending, 0);
    expect(lockedLevelReason(state, 2, cap)).toMatch(/argent|cash/);
    expect(lockedLevelReason(state, 3, cap)).not.toMatch(/argent|cash/);
  });
  it("has nothing to build on a beach", () => {
    expect(steps(beach).list).toEqual([]);
  });
  it("counts what stays after the chosen answer", () => {
    const { state, pending } = steps(city);
    const left = (level: 0 | 2) =>
      decisionLedger(state, pending, 0, { type: "Buy", level }, level).find(
        (line) => line.balance,
      )?.amount;
    expect(left(0)).toBeDefined();
    expect(left(2)).not.toBe(left(0));
  });
  it("offers every way off the island, and says why one is closed", () => {
    expect(ISLAND_WAYS.map(({ action }) => action.type)).toEqual([
      "Roll",
      "PayIsland",
      "UseEscapeCard",
    ]);
    const { state } = asked({ kind: "island", fee: 200_000 });
    expect(lockedIslandReason(state, 0, { type: "PayIsland" })).toMatch(
      /argent|cash/,
    );
    expect(lockedIslandReason(state, 0, { type: "UseEscapeCard" })).toMatch(
      /carte|card/,
    );
  });
});
