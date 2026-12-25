import { afterEach, describe, expect, it } from "vitest";
import type { BuildLevel } from "../../shared/board/index.js";
import {
  applyAction,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type GameState,
  type PublicState,
  type Seat,
  type TargetCard,
  toPublic,
} from "../../shared/engine/index.js";
import { setLocale } from "../i18n.js";
import { describeAim, describeSale } from "./choice-news.js";

/** Ada draws; Bea is the richest and Cam the poorest of the others. */
const CASH = [900_000, 2_400_000, 300_000, 1_200_000];
const LYON = 1;
const PARIS = 3;
type Lot = { tile: number; owner: Seat; level?: BuildLevel; shielded?: true };

function table(lots: readonly Lot[]): GameState {
  const { state } = createGame(
    { ...DEFAULT_GAME_CONFIG, festivalCount: 0 },
    ["Ada", "Bea", "Cam", "Dan"].map((name) => ({
      playerId: name.toLowerCase(),
      name,
      control: "human" as const,
    })),
    11,
    { now: 0 },
  );
  return {
    ...state,
    activeSeat: 0,
    players: state.players.map((player) => ({
      ...player,
      cash: CASH[player.seat],
      properties: lots
        .filter((lot) => lot.owner === player.seat)
        .map((lot) => lot.tile),
    })),
    properties: state.properties.map((property) => {
      const lot = lots.find((entry) => entry.tile === property.tile);
      return lot
        ? {
            ...property,
            owner: lot.owner,
            level: lot.level ?? 0,
            ...(lot.shielded && { shielded: true as const }),
          }
        : property;
    }),
  };
}
/** Plays the choice in the engine, and returns what the table then reads. */
function aim(
  card: TargetCard,
  tile: number,
  lots: readonly Lot[],
  sourceTile?: number,
) {
  const state: GameState = {
    ...table(lots),
    pending: {
      kind: "card-target",
      seat: 0,
      card,
      targets: [tile],
      deadline: 1000,
      ...(sourceTile !== undefined && { sourceTile }),
    },
  };
  const result = applyAction(
    state,
    0,
    { type: "ChooseTarget", tile },
    { now: 1 },
  );
  if (!result.ok) throw new Error(result.error.message);
  const at = result.events.findIndex((event) => event.type === "CardAimed");
  const event = result.events[at];
  if (event?.type !== "CardAimed") throw new Error("Nothing announced");
  return (...seats: Seat[]) =>
    describeAim(event, toPublic(state), result.events.slice(at + 1), seats);
}

afterEach(() => setLocale("fr"));

describe("what a card is aimed at", () => {
  it("tells a forced sale to its author, its victim and the others", () => {
    const read = aim("Forced Sale", PARIS, [{ tile: PARIS, owner: 1 }]);
    for (const seat of [0, 2] as const)
      expect(read(seat)).toMatchObject({
        title: "Bea vend Paris",
        tone: "plain",
      });
    expect(read(1)).toMatchObject({ title: "Vous vendez Paris", tone: "bad" });
    expect(read(1).fact).toMatch(/^Vous récupérez [^.]+\.$/);
    expect(read(2).fact).toMatch(/^Bea récupère [^.]+\.$/);
    // Two players share this screen: "you" would name only one of them.
    expect(read(1, 2)).toMatchObject({ title: "Bea vend Paris", tone: "bad" });
    expect(read().tone).toBe("plain");
  });

  it("says that only the Hotel is sold", () => {
    const read = aim("Forced Sale", PARIS, [
      { tile: PARIS, owner: 1, level: 4 },
    ]);
    expect(read(2).title).toBe("Bea vend l’hôtel de Paris");
  });

  it("says when a shield stopped the attack", () => {
    for (const card of ["Earthquake", "Power Cut", "Forced Sale"] as const) {
      const read = aim(card, PARIS, [
        { tile: PARIS, owner: 1, level: 1, shielded: true },
      ]);
      expect(read(2)).toEqual({
        title: "Un bouclier protège Paris",
        fact: "L’attaque échoue et le bouclier se brise.",
        tone: "plain",
      });
      expect(read(1)).toMatchObject({
        title: "Votre bouclier protège Paris",
        tone: "good",
      });
      expect(read(0).tone).toBe("bad");
    }
  });

  it("names both cities of a swap, and who gets which", () => {
    const read = aim(
      "Land Swap",
      PARIS,
      [
        { tile: LYON, owner: 0 },
        { tile: PARIS, owner: 1 },
      ],
      LYON,
    );
    expect(read(3)).toMatchObject({
      title: "Lyon contre Paris",
      fact: "Ada reçoit Paris, Bea reçoit Lyon.",
    });
    expect(read(1).fact).toBe("Ada reçoit Paris, vous recevez Lyon.");
    expect(read(0).fact).toBe("Vous recevez Paris, Bea reçoit Lyon.");
  });

  it("names who pays for a building, and who receives a city", () => {
    const patron = aim("Patron", PARIS, [{ tile: PARIS, owner: 0, level: 1 }]);
    expect(patron(3).title).toBe("Une maison de plus à Paris");
    expect(patron(3).fact).toMatch(/^Bea paie [^.]+\.$/);
    expect(patron(1).fact).toMatch(/^Vous payez [^.]+\.$/);
    expect(patron(1).tone).toBe("bad");
    expect(patron(0).tone).toBe("good");
    const gift = aim("Gift", PARIS, [{ tile: PARIS, owner: 0, level: 1 }]);
    expect(gift(3)).toMatchObject({
      title: "Paris pour Cam",
      fact: "Ada offre la ville et ses bâtiments.",
    });
    expect(gift(2)).toMatchObject({ title: "Paris pour vous", tone: "good" });
    expect(gift(0)).toMatchObject({
      fact: "Vous offrez la ville et ses bâtiments.",
      tone: "bad",
    });
  });

  it("tells a building lost, a power cut, a protection and a new house", () => {
    const shaken = aim("Earthquake", PARIS, [
      { tile: PARIS, owner: 1, level: 2 },
    ]);
    expect(shaken(2)).toMatchObject({
      title: "Paris tremble",
      fact: "Bea perd un bâtiment.",
    });
    const cut = aim("Power Cut", PARIS, [{ tile: PARIS, owner: 1 }]);
    expect(cut(2)).toMatchObject({
      title: "Paris sans courant",
      fact: "Pas de loyer pour Bea pendant 1 tour de plateau.",
    });
    const own: Lot[] = [{ tile: PARIS, owner: 0 }];
    expect(aim("Shield", PARIS, own)(2)).toMatchObject({
      title: "Un bouclier pour Paris",
      fact: "Ni attaque ni rachat pendant 3 tours de plateau.",
    });
    expect(aim("Contractor", PARIS, own)(0)).toEqual({
      title: "Une maison de plus à Paris",
      fact: "C’est gratuit.",
      tone: "good",
    });
  });

  it.each(["fr", "en"] as const)(
    "is complete and never says you to the others, in %s",
    (locale) => {
      setLocale(locale);
      const theirs: Lot[] = [{ tile: PARIS, owner: 1, level: 1 }];
      const own: Lot[] = [{ tile: PARIS, owner: 0, level: 1 }];
      const swap: Lot[] = [...theirs, { tile: LYON, owner: 0 }];
      const all = [
        aim("Earthquake", PARIS, theirs),
        aim("Power Cut", PARIS, theirs),
        aim("Forced Sale", PARIS, theirs),
        aim("Land Swap", PARIS, swap, LYON),
        aim("Shield", PARIS, own),
        aim("Gift", PARIS, own),
        aim("Contractor", PARIS, own),
        aim("Patron", PARIS, own),
      ];
      for (const read of all) {
        const { title, fact } = read(3);
        expect(title).toMatch(/^[A-Z].*[^.]$/);
        expect(fact).toMatch(/^[A-Z0-9].*\.$/);
        expect(`${title} ${fact}`).not.toMatch(
          /\b(vous|votre|vos|you|your)\b|undefined|A player|Un joueur/i,
        );
        // The stage names the player and the card: a few words are enough.
        expect(title.length).toBeLessThanOrEqual(32);
        expect(fact.length).toBeLessThanOrEqual(56);
      }
    },
  );
});

describe("a sale for a debt", () => {
  const sale = (
    tiles: readonly number[],
    creditor: Seat | null,
    cash = -500_000,
  ) => {
    const base = toPublic(
      table(tiles.map((tile) => ({ tile, owner: 1, level: 1 }))),
    );
    const state: PublicState = {
      ...base,
      players: base.players.map((player) =>
        player.seat === 1 ? { ...player, cash } : player,
      ),
    };
    const event: Extract<GameEvent, { type: "SaleConfirmed" }> = {
      type: "SaleConfirmed",
      seat: 1,
      creditor,
      tiles,
      amount: 720_000,
    };
    return (...seats: Seat[]) => describeSale(event, state, seats);
  };
  it("names one or two properties, and counts more of them", () => {
    expect(sale([PARIS], 0)(2)).toMatchObject({
      title: "Bea vend Paris",
      fact: "720\u00a0k pour régler sa dette envers Ada.",
      tone: "plain",
    });
    expect(sale([PARIS, LYON], null)(2)).toMatchObject({
      title: "Bea vend Paris et Lyon",
      fact: "720\u00a0k pour régler sa dette à la banque.",
    });
    expect(sale([PARIS, LYON, 5, 6], 0)(2).title).toBe("Bea vend 4 propriétés");
  });
  it("speaks to the seller and to whom they owe", () => {
    expect(sale([PARIS], 0)(1)).toMatchObject({
      title: "Vous vendez Paris",
      tone: "bad",
    });
    expect(sale([PARIS], 0)(0).fact).toContain("sa dette envers vous");
  });
  it("speaks of no debt once it is settled", () => {
    expect(sale([PARIS], 0, 0)(2).fact).toBe("La vente rapporte 720\u00a0k.");
  });
});
