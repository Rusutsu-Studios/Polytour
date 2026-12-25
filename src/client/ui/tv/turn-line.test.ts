import { afterEach, describe, expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type PendingDecision,
  type PublicState,
  toPublic,
} from "../../../shared/engine/index.js";
import { setLocale } from "../../i18n.js";
import { money } from "../board-display.js";
import { turnAmount, turnTitle } from "./turn-line.js";

const table: PublicState = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    ["Anna", "Karim"].map((name) => ({
      playerId: name,
      name,
      control: "human",
    })),
    7,
    { now: 0 },
  ).state,
);
const deadline = 1000;

describe("whose turn it is, for the whole room", () => {
  afterEach(() => setLocale("fr"));

  it("names the player and what they decide", () => {
    setLocale("fr");
    const buy: PendingDecision = {
      kind: "buy",
      seat: 0,
      tile: 1,
      maxLevel: 2,
      deadline,
    };
    expect(turnTitle(table, 0, null)).toBe("Au tour d’Anna");
    expect(turnTitle(table, 0, buy)).toBe("Anna peut acheter Lyon");
    setLocale("en");
    expect(turnTitle(table, 1, null)).toBe("Karim’s turn");
    expect(turnTitle(table, 0, buy)).toBe("Anna can buy Lyon");
  });

  it("tells a second roll from the first", () => {
    setLocale("en");
    const roll: PendingDecision = { kind: "roll", seat: 1, deadline };
    expect(turnTitle(table, 1, roll)).toBe("Karim is about to roll");
    expect(turnTitle(table, 1, { ...roll, again: "double" })).toBe(
      "Karim rolls again",
    );
  });

  it("shows the debt until it is paid, then the city looked at", () => {
    setLocale("en");
    const sell: PendingDecision = {
      kind: "sell",
      seat: 0,
      targets: [1],
      creditor: 1,
      deadline,
    };
    const owing = (cash: number): PublicState => ({
      ...table,
      players: table.players.map((player) =>
        player.seat === 0 ? { ...player, cash } : player,
      ),
    });
    expect(turnAmount(owing(-180_000), sell, null)).toMatchObject({
      text: money(180_000),
      tone: "loss",
    });
    expect(turnAmount(owing(20_000), sell, null)).toBeNull();
    expect(turnAmount(owing(20_000), sell, 1)).toMatchObject({
      label: "Lyon",
      tone: "gain",
    });
    expect(turnAmount(table, null, null)).toBeNull();
  });
});
