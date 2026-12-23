import { afterEach, describe, expect, it } from "vitest";
import {
  type ChanceCard,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
  type Seat,
  toPublic,
} from "../../shared/engine/index.js";
import { setLocale } from "../i18n.js";
import { tellCard } from "./card-story.js";
import { type CardDraw, describeCard, spaces } from "./chance-display.js";

afterEach(() => setLocale("fr"));

const base = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    ["Camille", "Hugo", "Mina"].map((name, seat) => ({
      playerId: `story-${seat}`,
      name,
      control: "human" as const,
    })),
    7,
    { now: 0 },
  ).state,
);
/** Camille is the richest, Mina the poorest, and turns follow the seats. */
const game: PublicState = {
  ...base,
  turnOrder: [0, 1, 2],
  players: base.players.map((player) => ({
    ...player,
    cash: 3_000_000 - player.seat * 1_000_000,
  })),
};
const drawn = (seat: Seat, card: ChanceCard, roll?: number): CardDraw => ({
  type: "CardDrawn",
  seat,
  card,
  kept: false,
  ...(roll === undefined ? {} : { roll }),
});
const owned = (owners: Record<number, Seat>): PublicState => ({
  ...game,
  properties: game.properties.map((property) =>
    owners[property.tile] === undefined
      ? property
      : { ...property, owner: owners[property.tile], level: 1 },
  ),
});
const choice = (
  seat: Seat,
  card: "Earthquake" | "Patron",
  targets: number[],
): GameEvent => ({
  type: "DecisionOpened",
  pending: { kind: "card-target", seat, card, targets, deadline: 60_000 },
});

describe("who a drawn card is told to", () => {
  it("speaks to the player who drew it, on the stage", () => {
    const event = drawn(0, "Stranded");
    const story = tellCard(event, game, [0], []);
    expect(story).toEqual({
      sentence: describeCard(event, game).short,
      staged: true,
    });
  });

  it.each([
    ["fr", "Hugo part sur l’île."],
    ["en", "Hugo goes to the Island."],
  ] as const)("names somebody else's card in %s, as a note", (locale, text) => {
    setLocale(locale);
    expect(tellCard(drawn(1, "Stranded"), game, [0], [])).toEqual({
      sentence: text,
      staged: false,
    });
  });

  it("stages somebody else's card for the player it takes money from", () => {
    // Seat 0 is a seat like another, not an absent one.
    for (const seat of [0, 2] as const)
      expect(tellCard(drawn(1, "Birthday"), game, [seat], [])).toEqual({
        sentence: "Vous offrez 50 k à Hugo.",
        staged: true,
      });
  });

  it("stages a gift of money only for the one who receives it", () => {
    const event = drawn(0, "Charity");
    expect(tellCard(event, game, [2], []).staged).toBe(true);
    expect(tellCard(event, game, [2], []).sentence).toMatch(
      /^Camille vous donne/,
    );
    const seen = tellCard(event, game, [1], []);
    expect(seen.staged).toBe(false);
    expect(seen.sentence).toMatch(/^Camille donne .* à Mina\.$/);
  });

  it("warns of an attack only when nobody else can be hit", () => {
    const event = drawn(1, "Earthquake");
    const state = owned({ 1: 0, 3: 0, 5: 2 });
    expect(
      tellCard(event, state, [0], [choice(1, "Earthquake", [1, 3])]),
    ).toEqual({ sentence: "Hugo vise un de vos bâtiments.", staged: true });
    const open = tellCard(event, state, [0], [choice(1, "Earthquake", [1, 5])]);
    expect(open.staged).toBe(false);
    expect(open.sentence).toBe("Hugo peut détruire un bâtiment adverse.");
    // Nothing to hit: the card is news, not a threat.
    expect(tellCard(event, state, [0], []).staged).toBe(false);
  });

  it("keeps names on a shared screen, where 'you' would be ambiguous", () => {
    expect(tellCard(drawn(2, "Birthday"), game, [0, 1], [])).toEqual({
      sentence: "Chaque adversaire offre 50 k à Mina.",
      staged: true,
    });
  });
});

describe("a number of spaces", () => {
  it.each([
    ["fr", "1 case", "4 cases", "1-6 cases"],
    ["en", "1 space", "4 spaces", "1-6 spaces"],
  ] as const)("agrees in %s", (locale, one, four, range) => {
    setLocale(locale);
    expect([spaces(1), spaces(4), spaces("1-6")]).toEqual([one, four, range]);
  });

  it("follows the die in a sentence about somebody else", () => {
    expect(tellCard(drawn(1, "Tailwind", 1), game, [0], []).sentence).toBe(
      "Hugo avance de 1 case.",
    );
    expect(tellCard(drawn(1, "Detour", 3), game, [0], []).sentence).toBe(
      "Hugo recule de 3 cases.",
    );
  });
});
