import { describe, expect, it } from "vitest";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  legalActions,
  type PublicState,
  toPublic,
} from "../../shared/engine/index.js";
import { buildShortfall } from "./decision-shortfall.js";

const LYON = 1;

function building(
  cash: number,
  level: BuildLevel = 1,
  maxLevel: BuildLevel = 3,
): PublicState {
  const base = toPublic(
    createGame(
      { ...DEFAULT_GAME_CONFIG, festivalCount: 0 },
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "human" },
      ],
      11,
      { now: 0 },
    ).state,
  );
  return {
    ...base,
    players: base.players.map((player) =>
      player.seat === 0 ? { ...player, cash, laps: 1 } : player,
    ),
    properties: base.properties.map((property) =>
      property.tile === LYON ? { ...property, owner: 0, level } : property,
    ),
    pending: { kind: "build", seat: 0, tile: LYON, maxLevel, deadline: 1000 },
  };
}

describe("build shortfall", () => {
  it("reports the next level, the cash and what is missing", () => {
    expect(buildShortfall(building(30_000))).toEqual({
      level: 2,
      cost: 50_000,
      cash: 30_000,
      missing: 20_000,
    });
  });

  it("stays silent from the exact price of the next level", () => {
    expect(buildShortfall(building(49_999))?.missing).toBe(1);
    expect(buildShortfall(building(50_000))).toBeNull();
  });

  it("agrees with the legal actions at every level and budget", () => {
    for (const level of [0, 1, 2, 3] as const)
      for (let cash = 0; cash <= 300_000; cash += 10_000) {
        const state = building(cash, level, level === 3 ? 4 : 3);
        expect(buildShortfall(state) === null).toBe(
          legalActions(state, 0).some((action) => action.type === "Build"),
        );
      }
  });

  it("does not blame the budget for a level the rules still lock", () => {
    expect(buildShortfall(building(0, 3, 3))).toBeNull();
    // An old saved decision can still allow the Hotel before a completed lap.
    const stale = building(10_000, 3, 4);
    const firstLap: PublicState = {
      ...stale,
      players: stale.players.map((player) => ({ ...player, laps: 0 })),
    };
    expect(buildShortfall(stale)?.level).toBe(4);
    expect(buildShortfall(firstLap)).toBeNull();
  });

  it("covers building only", () => {
    const state = building(0);
    expect(buildShortfall({ ...state, pending: null })).toBeNull();
    expect(
      buildShortfall({
        ...state,
        pending: { kind: "buy", seat: 0, tile: 2, maxLevel: 2, deadline: 1000 },
      }),
    ).toBeNull();
  });
});
