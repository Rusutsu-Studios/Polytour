import { describe, expect, it } from "vitest";
import {
  applyAction,
  createGame,
  DEFAULT_GAME_CONFIG,
} from "../../shared/engine/index.js";
import { boardPickActions, isBoardPick, newLook } from "./board-pick.js";

describe("Championship board choices", () => {
  it("exposes the owned city on the first turn before completing a lap", () => {
    let state = createGame(
      { ...DEFAULT_GAME_CONFIG, festivalCount: 0 },
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "human" },
      ],
      7,
      { now: 0 },
    ).state;
    const seat = state.activeSeat;
    const actions = [
      { action: { type: "Roll" as const }, dice: [3, 3] as const },
      { action: { type: "Buy" as const, level: 2 as const } },
      { action: { type: "Roll" as const }, dice: [4, 6] as const },
    ];
    for (const { action, dice } of actions) {
      const result = applyAction(state, seat, action, { now: 1, dice });
      if (!result.ok) throw new Error(result.error.message);
      state = result.state;
    }
    expect(state.players.find((player) => player.seat === seat)?.laps).toBe(0);
    expect(isBoardPick(state)).toBe(true);
    expect(boardPickActions(state, seat)).toEqual([
      { type: "ChooseHost", tile: 6 },
    ]);
    expect(
      boardPickActions(
        state,
        state.turnOrder.find((other) => other !== seat) ?? seat,
      ),
    ).toEqual([]);
  });
});

describe("the space the others hear of", () => {
  it("is said once, from the first look of each choice on a screen", () => {
    const sale = { kind: "sell", seat: 0 } as const;
    const buyout = { kind: "buyout", seat: 0 } as const;
    const travel = { kind: "travel", seat: 2 } as const;
    let told: string | null = null;
    const heard: (readonly [string, number | null])[] = [];
    for (const [choice, tile] of [
      [sale, null],
      [sale, 6],
      [sale, 6],
      [sale, null],
      [sale, 1],
      // The same player goes on with another choice, then it is somebody else's.
      [buyout, null],
      [travel, null],
      [travel, 1],
      [travel, null],
      [travel, null],
    ] as const) {
      const look = newLook(told, choice, tile);
      if (look === null) continue;
      told = look;
      heard.push([choice.kind, tile]);
    }
    expect(heard).toEqual([
      ["sell", 6],
      ["sell", null],
      ["sell", 1],
      ["travel", 1],
      ["travel", null],
    ]);
  });
});
