import { describe, expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  isLegalAction,
  type PublicState,
  propertyRefund,
  toPublic,
} from "../../shared/engine/index.js";
import {
  saleAction,
  saleRefund,
  sellsTogether,
  toggleSale,
} from "./sale-selection.js";

/** The first player is 100 k short and owns three properties. */
function saleState(sellBeyondDebt = true): PublicState {
  const state = toPublic(
    createGame(
      { ...DEFAULT_GAME_CONFIG, festivalCount: 0, sellBeyondDebt },
      ["Ada", "Bea"].map((name, index) => ({
        playerId: `player-${index}`,
        name,
        control: "human" as const,
      })),
      7,
      { now: 0 },
    ).state,
  );
  const owned = [1, 6, 11];
  return {
    ...state,
    players: state.players.map((player) =>
      player.seat === 0
        ? { ...player, cash: -100_000, properties: owned }
        : player,
    ),
    properties: state.properties.map((property) =>
      owned.includes(property.tile)
        ? { ...property, owner: 0 as const, level: 2 as const }
        : property,
    ),
    pending: {
      kind: "sell",
      seat: 0,
      targets: owned,
      creditor: null,
      deadline: 10_000,
    },
  };
}

describe("forced-sale selection", () => {
  it("adds a clicked property and removes it on the next click, in click order", () => {
    let chosen: readonly number[] = [];
    for (const tile of [11, 1, 6]) chosen = toggleSale(chosen, tile, true);
    expect(chosen).toEqual([11, 1, 6]);
    chosen = toggleSale(chosen, 1, true);
    expect(chosen).toEqual([11, 6]);
    expect(toggleSale(chosen, 1, true)).toEqual([11, 6, 1]);
  });
  it("replaces the choice where properties are sold one at a time", () => {
    expect(toggleSale([], 11, false)).toEqual([11]);
    expect(toggleSale([11], 1, false)).toEqual([1]);
    expect(toggleSale([1], 1, false)).toEqual([1]);
    expect(sellsTogether(saleState())).toBe(true);
    expect(sellsTogether(saleState(false))).toBe(false);
    const { sellBeyondDebt: _marker, ...config } = saleState().config;
    expect(sellsTogether({ ...saleState(), config })).toBe(false);
  });
  it("confirms nothing, one sale or one group the rules accept", () => {
    expect(saleAction([])).toBeUndefined();
    expect(saleAction([6])).toEqual({ type: "Sell", tile: 6 });
    const group = saleAction([6, 1]);
    expect(group).toEqual({ type: "SellMany", tiles: [6, 1] });
    expect(group && isLegalAction(saleState(), 0, group)).toBe(true);
    expect(group && isLegalAction(saleState(false), 0, group)).toBe(false);
  });
  it("adds up what the bank pays for the selection", () => {
    const state = saleState();
    expect(saleRefund(state, [])).toBe(0);
    expect(saleRefund(state, [6])).toBe(propertyRefund(state, 6));
    expect(saleRefund(state, [6, 1, 11])).toBe(
      propertyRefund(state, 1) +
        propertyRefund(state, 6) +
        propertyRefund(state, 11),
    );
  });
});
