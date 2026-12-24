import { describe, expect, it } from "vitest";
import { SIM_CONFIG, simulateGame } from "../../../tools/sim/simulation.js";
import type { BuildLevel } from "../board/index.js";
import { RoomConfigSchema } from "../protocol/index.js";
import type { BotDifficulty, PublicState, Seat } from "./index.js";
import {
  botAction,
  createGame,
  DEFAULT_GAME_CONFIG,
  isLegalAction,
  legalActions,
  propertyInvestedValue,
  propertyRefund,
  toPublic,
} from "./index.js";

function fixture(cash = 2_000_000): PublicState {
  const state = toPublic(
    createGame(
      { ...DEFAULT_GAME_CONFIG, festivalCount: 0 },
      [
        { playerId: "a", name: "Ada", control: "bot", seat: 0 },
        { playerId: "b", name: "Bea", control: "bot", seat: 1 },
      ],
      7,
      { now: 0 },
    ).state,
  );
  return {
    ...state,
    activeSeat: 0,
    players: state.players.map((player) =>
      player.seat === 0 ? { ...player, cash, position: 1 } : player,
    ),
    pending: { kind: "buy", seat: 0, tile: 1, maxLevel: 2, deadline: 1000 },
  };
}

function own(
  state: PublicState,
  tiles: readonly number[],
  seat: Seat,
  level: BuildLevel = 0,
): PublicState {
  return {
    ...state,
    properties: state.properties.map((property) =>
      tiles.includes(property.tile)
        ? { ...property, owner: seat, level }
        : property,
    ),
    players: state.players.map((player) => ({
      ...player,
      properties: [
        ...player.properties.filter((tile) => !tiles.includes(tile)),
        ...(player.seat === seat ? tiles : []),
      ],
    })),
  };
}

describe("bot difficulty", () => {
  it("defaults old configs to Medium and rejects unsupported levels", () => {
    expect(RoomConfigSchema.parse({}).botDifficulty).toBe("medium");
    expect(
      RoomConfigSchema.safeParse({ botDifficulty: "expert" }).success,
    ).toBe(false);
    expect(() =>
      createGame(
        { ...DEFAULT_GAME_CONFIG, botDifficulty: "expert" as BotDifficulty },
        [
          { playerId: "a", name: "Ada", control: "bot" },
          { playerId: "b", name: "Bea", control: "bot" },
        ],
        7,
        { now: 0 },
      ),
    ).toThrow("Unsupported bot difficulty");
    const unmarked = {
      ...fixture(),
      config: { ...fixture().config, botDifficulty: undefined },
      players: fixture().players.map((player) => ({
        ...player,
        botDifficulty: undefined,
      })),
    };
    expect(botAction(unmarked, 0)).toEqual(botAction(unmarked, 0, "medium"));
    const easy = {
      ...fixture(),
      round: 3,
      config: { ...fixture().config, botDifficulty: "easy" as const },
      players: fixture().players.map((player) => ({
        ...player,
        botDifficulty: undefined,
      })),
    };
    expect(botAction(easy, 0)).toEqual({ type: "Buy", level: 1 });
  });

  it("Easy normally develops like Medium and occasionally buys one level lower", () => {
    expect(botAction(fixture(), 0, "easy")).toEqual({ type: "Buy", level: 2 });
    expect(botAction(fixture(), 0, "medium")).toEqual({
      type: "Buy",
      level: 2,
    });
    const lapse = { ...fixture(), round: 3 };
    expect(botAction(lapse, 0, "easy")).toEqual({ type: "Buy", level: 1 });
    expect(botAction(lapse, 0, "medium")).toEqual({ type: "Buy", level: 2 });
    expect(botAction(lapse, 0, "easy")).toEqual(botAction(lapse, 0, "easy"));
  });

  it("Easy builds on owned cities and may postpone a single-step upgrade", () => {
    const state = {
      ...own(fixture(), [1], 0, 1),
      pending: {
        kind: "build" as const,
        tile: 1,
        seat: 0 as const,
        maxLevel: 2 as const,
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "easy")).toEqual({ type: "Build", level: 2 });
    expect(botAction({ ...state, round: 3 }, 0, "easy")).toEqual({
      type: "Decline",
    });
    expect(botAction({ ...state, round: 3 }, 0, "medium")).toEqual({
      type: "Build",
      level: 2,
    });
  });

  it("Easy can buy out opponents but sometimes misses the opportunity", () => {
    const state = {
      ...own(fixture(), [1], 1),
      pending: {
        kind: "buyout" as const,
        tile: 1,
        seat: 0 as const,
        price: 120_000,
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "easy")).toEqual({ type: "Buyout" });
    expect(botAction({ ...state, round: 3 }, 0, "easy")).toEqual({
      type: "Decline",
    });
    expect(botAction({ ...state, round: 3 }, 0, "medium")).toEqual({
      type: "Buyout",
    });
  });

  it("Hard saves cash for nearby opponent rent", () => {
    const state = own(fixture(400_000), [3, 5, 6, 7, 9, 10, 11], 1, 4);
    expect(botAction(state, 0, "medium")).toEqual({ type: "Buy", level: 2 });
    expect(botAction(state, 0, "hard")).toEqual({ type: "Decline" });
  });

  it("Hard spends its reserve for a winning buyout, but never an unaffordable one", () => {
    const state = {
      ...own(own(fixture(120_000), [1, 2, 3, 4, 5, 6], 0), [7], 1),
      pending: {
        kind: "buyout" as const,
        seat: 0 as const,
        tile: 7,
        price: 120_000,
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({ type: "Buyout" });
    expect(botAction(state, 0, "medium")).toEqual({ type: "Decline" });
    expect(
      botAction(
        { ...state, pending: { ...state.pending, price: 120_001 } },
        0,
        "hard",
      ),
    ).toEqual({ type: "Decline" });
  });

  it("Hard declines an expensive bare-city buyout without a collection benefit", () => {
    const state = {
      ...own(fixture(500_000), [31], 1),
      pending: {
        kind: "buyout" as const,
        seat: 0 as const,
        tile: 31,
        price: 800_000,
        deadline: 1000,
      },
    };
    const rich = {
      ...state,
      players: state.players.map((player) =>
        player.seat === 0 ? { ...player, cash: 1_200_000 } : player,
      ),
    };
    expect(legalActions(rich, 0)).toContainEqual({ type: "Buyout" });
    expect(botAction(rich, 0, "hard")).toEqual({ type: "Decline" });
  });

  it("Hard values the power restored by an ownership transfer", () => {
    const owned = own(fixture(), [13], 1, 3);
    const state = {
      ...owned,
      properties: owned.properties.map((property) =>
        property.tile === 13 ? { ...property, powerCutUntilLap: 3 } : property,
      ),
      pending: {
        kind: "buyout" as const,
        seat: 0 as const,
        tile: 13,
        price: propertyInvestedValue(owned, 13) * 2,
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({ type: "Buyout" });
  });

  it("Hard preserves a complete country during forced sales", () => {
    const state = {
      ...own(own(fixture(-10_000), [13, 15], 0, 2), [31], 0),
      pending: {
        kind: "sell" as const,
        seat: 0 as const,
        targets: [13, 15, 31],
        creditor: null,
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({ type: "Sell", tile: 31 });
  });

  it("a bot names every property its debt needs at once", () => {
    const debtor = (sellBeyondDebt: boolean): PublicState => {
      const state = own(own(fixture(-700_000), [13, 15], 0, 2), [31], 0);
      return {
        ...state,
        config: { ...state.config, sellBeyondDebt },
        pending: {
          kind: "sell",
          seat: 0,
          targets: [13, 15, 31],
          creditor: null,
          deadline: 1000,
        },
      };
    };
    for (const difficulty of ["easy", "medium", "hard"] as const) {
      const grouped = botAction(debtor(true), 0, difficulty);
      expect(isLegalAction(debtor(true), 0, grouped)).toBe(true);
      // Rooms that close the sale at zero still sell one by one, and start with
      // the same property.
      const single = botAction(debtor(false), 0, difficulty);
      if (grouped.type !== "SellMany" || single.type !== "Sell")
        throw new Error("Expected one grouped and one single sale");
      expect(grouped.tiles[0]).toBe(single.tile);
      // Never one more than the debt needs.
      const refund = (tiles: readonly number[]) =>
        tiles.reduce(
          (sum, tile) => sum + propertyRefund(debtor(true), tile),
          0,
        );
      expect(refund(grouped.tiles)).toBeGreaterThanOrEqual(700_000);
      expect(refund(grouped.tiles.slice(0, -1))).toBeLessThan(700_000);
    }
  });

  it("every difficulty stops selling once the debt is settled", () => {
    const state = {
      ...own(own(fixture(0), [13, 15], 0, 2), [31], 0),
      pending: {
        kind: "sell" as const,
        seat: 0 as const,
        targets: [13, 15, 31],
        creditor: null,
        deadline: 1000,
      },
    };
    for (const difficulty of ["easy", "medium", "hard"] as const)
      expect(botAction(state, 0, difficulty)).toEqual({ type: "Decline" });
  });

  it("Hard travels to complete a country ahead of expensive unowned land", () => {
    const state = {
      ...own(fixture(), [13], 0),
      pending: {
        kind: "travel" as const,
        seat: 0 as const,
        fee: 50_000,
        targets: [15, 31],
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({ type: "Travel", tile: 15 });
    expect(botAction(state, 0, "medium")).toEqual({ type: "Travel", tile: 31 });
  });

  it("Hard takes the last free property needed for an opponent's line win", () => {
    const state = {
      ...own(fixture(), [1, 2, 3, 5, 6, 7], 1),
      pending: {
        kind: "travel" as const,
        seat: 0 as const,
        fee: 50_000,
        targets: [4, 31],
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({ type: "Travel", tile: 4 });
  });

  it("Hard refuses a Land Swap that breaks its own country", () => {
    const state = {
      ...own(own(fixture(), [13, 15], 0, 2), [1], 1),
      pending: {
        kind: "card-target" as const,
        card: "Land Swap" as const,
        seat: 0 as const,
        sourceTile: 13,
        targets: [1],
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "medium")).toEqual({
      type: "ChooseTarget",
      tile: 1,
    });
    expect(botAction(state, 0, "hard")).toEqual({ type: "Decline" });
  });

  it("Hard swaps for a country completion instead of the first legal target", () => {
    const state = {
      ...own(own(own(fixture(), [13], 0, 4), [31], 0), [1, 15], 1),
      pending: {
        kind: "card-target" as const,
        card: "Land Swap" as const,
        seat: 0 as const,
        sourceTile: 31,
        targets: [1, 15],
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({
      type: "ChooseTarget",
      tile: 15,
    });
  });

  it("Hard clears a prototype championship when valuing a Land Swap", () => {
    const state = {
      ...own(own(fixture(), [31], 0, 3), [1], 1, 4),
      config: { ...fixture().config, economyRule: "prototype" as const },
      championshipHost: { tile: 1, multiplier: 5 },
      pending: {
        kind: "card-target" as const,
        card: "Land Swap" as const,
        seat: 0 as const,
        sourceTile: 31,
        targets: [1],
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({ type: "Decline" });
  });

  it("Hard takes a winning swap even when the other player completes a line too", () => {
    const state = {
      ...own(
        own(own(own(fixture(), [1, 2, 3, 5, 6], 0, 4), [4], 0), [17], 0),
        [7, 18, 19, 21, 22, 23],
        1,
      ),
      pending: {
        kind: "card-target" as const,
        card: "Land Swap" as const,
        seat: 0 as const,
        sourceTile: 17,
        targets: [7],
        deadline: 1000,
      },
    };
    expect(botAction(state, 0, "hard")).toEqual({
      type: "ChooseTarget",
      tile: 7,
    });
  });

  it("Hard never hands an opponent a line win through a swap or a Gift", () => {
    const state = own(own(fixture(), [17, 31], 0), [1, 18, 19, 21, 22, 23], 1);
    const swap = {
      ...state,
      pending: {
        kind: "card-target" as const,
        card: "Land Swap" as const,
        seat: 0 as const,
        sourceTile: 17,
        targets: [1],
        deadline: 1000,
      },
    };
    expect(botAction(swap, 0, "medium")).toEqual({
      type: "ChooseTarget",
      tile: 1,
    });
    expect(botAction(swap, 0, "hard")).toEqual({ type: "Decline" });
    const gift = {
      ...state,
      pending: { ...swap.pending, card: "Gift" as const, targets: [17, 31] },
    };
    expect(botAction(gift, 0, "medium")).toEqual({
      type: "ChooseTarget",
      tile: 17,
    });
    expect(botAction(gift, 0, "hard")).toEqual({
      type: "ChooseTarget",
      tile: 31,
    });
  });

  it("all levels terminate with legal public decisions and conserved money", () => {
    for (const level of ["easy", "medium", "hard"] as const) {
      for (let seed = 0; seed < 10; seed++) {
        const result = simulateGame(
          seed,
          { ...SIM_CONFIG, botDifficulty: level },
          (state) => {
            const seat = state.pending?.seat;
            if (seat === undefined) throw new Error("Missing decision");
            const action = botAction(state, seat, level);
            expect(isLegalAction(state, seat, action)).toBe(true);
            return action;
          },
        );
        expect(result.rounds).toBeLessThanOrEqual(SIM_CONFIG.roundLimit);
      }
    }
  });
});
