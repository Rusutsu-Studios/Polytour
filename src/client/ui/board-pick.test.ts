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
  it("is said once, from the first look of each player on a screen", () => {
    let told: string | null = null;
    const heard: string[] = [];
    for (const [seat, tile] of [
      [0, null],
      [0, 6],
      [0, 6],
      [0, null],
      [0, 1],
      // The next choice is somebody else's, who has looked at nothing yet.
      [2, null],
      [2, 1],
      [2, null],
      [2, null],
    ] as const) {
      const look = newLook(told, seat, tile);
      if (look === null) continue;
      told = look;
      heard.push(look);
    }
    expect(heard).toEqual(["0:6", "0:null", "0:1", "2:1", "2:null"]);
  });
});
