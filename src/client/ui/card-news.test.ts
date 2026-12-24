import { afterEach, describe, expect, it } from "vitest";
import {
  CHANCE_CARDS,
  type ChanceCard,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
  type Seat,
  toPublic,
} from "../../shared/engine/index.js";
import { setLocale } from "../i18n.js";
import { cardReach, describeCardNews } from "./card-news.js";
import type { CardDraw } from "./chance-display.js";

const CASH = [900_000, 2_400_000, 300_000, 1_200_000];
const base = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    ["Ada", "Bea", "Cam", "Dan"].map((name) => ({
      playerId: name.toLowerCase(),
      name,
      control: "human" as const,
    })),
    11,
    { now: 0 },
  ).state,
);
/** Bea is the richest, Cam the poorest and stuck on the Island. */
const room: PublicState = {
  ...base,
  players: base.players.map((player) => ({
    ...player,
    cash: CASH[player.seat],
    onIsland: player.seat === 2,
  })),
  properties: base.properties.map((property) =>
    property.tile === 1 || property.tile === 2
      ? { ...property, owner: 1 as Seat }
      : property.tile === 3
        ? { ...property, owner: 2 as Seat }
        : property,
  ),
};
const draw = (seat: Seat, card: ChanceCard, more: object = {}) =>
  ({ type: "CardDrawn", seat, card, ...more }) as CardDraw;
const choosing = (seat: Seat, card: ChanceCard, targets: number[]) => [
  {
    type: "DecisionOpened",
    pending: { kind: "card-target", seat, card, targets, deadline: 1 },
  } as unknown as GameEvent,
];

afterEach(() => setLocale("fr"));

describe("somebody else's card", () => {
  it.each(["fr", "en"] as const)(
    "is told about its player, never to the reader, in %s",
    (locale) => {
      setLocale(locale);
      for (const card of CHANCE_CARDS) {
        const text = describeCardNews(
          draw(0, card, { roll: 3, kept: true }),
          room,
          false,
        );
        expect(text, card).toMatch(/^[A-Z].*\.$/);
        expect(text, card).not.toMatch(/\b(vous|votre|vos|you|your)\b/i);
        if (card !== "Rescue Boat") expect(text, card).toContain("Ada");
      }
    },
  );

  it("speaks to the player it reaches", () => {
    const told = (card: ChanceCard) =>
      describeCardNews(draw(0, card), room, true);
    expect(told("Birthday")).toBe("Vous offrez 50\u00a0k à Ada.");
    expect(told("Rescue Boat")).toBe("Ada vous ramène de l’île.");
    expect(told("Gift")).toBe("Ada vous offre une ville.");
  });

  it("says when a kept card is already held", () => {
    const text = describeCardNews(
      draw(0, "Guardian Angel", { kept: false }),
      room,
      false,
    );
    expect(text).toBe("Ada a déjà cette carte : elle est défaussée.");
  });
});

describe("who a card reaches", () => {
  it("never counts a player's own card", () => {
    expect(cardReach(draw(0, "Birthday"), room, [], [0])).toBeNull();
  });

  it("keeps a card between two others as their news", () => {
    expect(cardReach(draw(0, "Windfall"), room, [], [1])).toBeNull();
    expect(cardReach(draw(0, "Charity"), room, [], [1])).toBeNull();
  });

  it("follows the money of a birthday and of a charity", () => {
    expect(cardReach(draw(0, "Birthday"), room, [], [3])).toEqual({
      seat: 3,
      good: false,
    });
    expect(cardReach(draw(0, "Charity"), room, [], [2])).toEqual({
      seat: 2,
      good: true,
    });
  });

  it("frees the reader from the Island", () => {
    expect(cardReach(draw(0, "Rescue Boat"), room, [], [2])).toEqual({
      seat: 2,
      good: true,
    });
    expect(cardReach(draw(0, "Rescue Boat"), room, [], [1])).toBeNull();
  });

  it("warns of an attack only when nobody else can be its target", () => {
    const quake = draw(0, "Earthquake");
    const both = choosing(0, "Earthquake", [1, 3]);
    const mine = choosing(0, "Earthquake", [1, 2]);
    expect(cardReach(quake, room, both, [1])).toBeNull();
    expect(cardReach(quake, room, mine, [1])).toEqual({ seat: 1, good: false });
    // Two players sharing the screen own every target between them.
    expect(cardReach(quake, room, both, [1, 2])).not.toBeNull();
    expect(cardReach(quake, room, [], [1])).toBeNull();
  });

  it("asks the richest to pay only when there is something to build", () => {
    const patron = draw(0, "Patron");
    expect(cardReach(patron, room, choosing(0, "Patron", [5]), [1])).toEqual({
      seat: 1,
      good: false,
    });
    expect(cardReach(patron, room, [], [1])).toBeNull();
  });
});
