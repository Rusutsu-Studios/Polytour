import { afterEach, describe, expect, it } from "vitest";
import {
  CHANCE_CARDS,
  type ChanceCard,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameConfig,
  toPublic,
  UNUSABLE_CARD,
} from "../../shared/engine/index.js";
import { setLocale } from "../i18n.js";
import { describeCardNews } from "./card-news.js";
import {
  describeCard,
  describeChanceCard,
  describeChanceCardDetails,
} from "./chance-display.js";

afterEach(() => setLocale("fr"));

describe("luck-card descriptions without a draw", () => {
  it.each(["fr", "en"] as const)(
    "uses the configured landing salary in %s instead of the default amount",
    (locale) => {
      setLocale(locale);
      const config = { ...DEFAULT_GAME_CONFIG, startSalary: 760_000 };
      // Grand Tour lands on Start, so it collects 150% of the configured salary.
      const description = describeChanceCard("Grand Tour", config);
      expect(description.text).toContain(
        locale === "fr" ? "1,14\u00a0M" : "1.14\u00a0M",
      );
      expect(description.text).not.toContain("400\u00a0k");
    },
  );

  it("says how many times the room's salary Grand Tour pays", () => {
    const read = (startSalary: number) =>
      describeChanceCard("Grand Tour", { ...DEFAULT_GAME_CONFIG, startSalary });
    expect(read(400_000).badge).toBe("1,5 fois votre salaire");
    expect(read(400_000).text).toBe(
      "Rejoignez le Départ : vous touchez 1,5 fois votre salaire de 400\u00a0k, soit 600\u00a0k, et vous rejouez.",
    );
    expect(read(500_000).text).toContain("de 500\u00a0k, soit 750\u00a0k");
    setLocale("en");
    expect(read(500_000).badge).toBe("1.5 times your salary");
    expect(read(500_000).text).toContain(
      "1.5 times your 500\u00a0k salary, which is 750\u00a0k",
    );
  });

  it.each(["fr", "en"] as const)(
    "keeps the flat salary in %s on a saved match without the landing bonus",
    (locale) => {
      setLocale(locale);
      const config = {
        ...DEFAULT_GAME_CONFIG,
        startSalary: 760_000,
        startLandingBonus: false,
      };
      const description = describeChanceCard("Grand Tour", config);
      expect(description.text).toContain("760\u00a0k");
    },
  );

  it.each(["fr", "en"] as const)(
    "keeps reference Hotels and saved prototype Landmarks distinct in %s",
    (locale) => {
      setLocale(locale);
      const savedConfig: GameConfig = {
        gameId: "saved-card-help",
        startingCash: 2_000_000,
        startSalary: 400_000,
        roundLimit: 20,
      };
      const referenceQuake = describeChanceCard(
        "Earthquake",
        DEFAULT_GAME_CONFIG,
      );
      const savedQuake = describeChanceCard("Earthquake", savedConfig);
      expect(referenceQuake.text).toContain(
        locale === "fr" ? "hôtels compris" : "Hotels included",
      );
      expect(savedQuake.text).toContain(
        locale === "fr" ? "monuments sont protégés" : "Landmarks are protected",
      );
      expect(
        describeChanceCard("Land Swap", DEFAULT_GAME_CONFIG).text,
      ).toContain(locale === "fr" ? "hors hôtels" : "Hotels are excluded");
      expect(describeChanceCard("Land Swap", savedConfig).text).toContain(
        locale === "fr" ? "hors monuments" : "Landmarks are excluded",
      );
      expect(
        describeChanceCard("Stadium Call", DEFAULT_GAME_CONFIG).text,
      ).toContain("50\u00a0k");
      expect(
        describeChanceCard("Stadium Call", savedConfig).text,
      ).not.toContain("50\u00a0k");
    },
  );

  it.each(["Guardian Angel", "Coupon", "Escape"] as const)(
    "explains %s as usable in help and retains duplicate draw feedback",
    (card) => {
      const state = toPublic(
        createGame(
          DEFAULT_GAME_CONFIG,
          [
            { playerId: "test-card-player", name: "Player", control: "human" },
            { playerId: "test-card-bot", name: "Bot", control: "bot" },
          ],
          49,
          { now: 0 },
        ).state,
      );
      for (const locale of ["fr", "en"] as const) {
        setLocale(locale);
        const catalogue = describeChanceCard(card, state.config);
        const firstDraw = describeCard(
          { type: "CardDrawn", seat: 0, card, kept: true },
          state,
        );
        const duplicate = describeCard(
          { type: "CardDrawn", seat: 0, card, kept: false },
          state,
        );
        expect(catalogue.tone).toBe("keep");
        expect(catalogue).toEqual(firstDraw);
        expect(catalogue.text).not.toContain(
          locale === "fr" ? "doublon" : "duplicate",
        );
        expect(duplicate.title).toBe(catalogue.title);
        expect(duplicate.badge).toBe(
          locale === "fr" ? "Déjà dans votre main" : "Already in your hand",
        );
        expect(duplicate.text).toContain(
          locale === "fr"
            ? "Ce doublon ne rejoint pas votre main"
            : "The duplicate is not added to your hand",
        );
      }
    },
  );

  it.each(["fr", "en"] as const)(
    "keeps Stranded departure help aligned with reference and saved room rules in %s",
    (locale) => {
      setLocale(locale);
      for (const { config, fee, failures, escapeCard } of [
        {
          config: DEFAULT_GAME_CONFIG,
          fee: "200\u00a0k",
          failures: 3,
          escapeCard: true,
        },
        {
          config: { ...DEFAULT_GAME_CONFIG, escapeCard: false },
          fee: "200\u00a0k",
          failures: 3,
          escapeCard: false,
        },
        {
          config: {
            ...DEFAULT_GAME_CONFIG,
            economyRule: undefined,
            escapeCard: undefined,
          },
          fee: "100\u00a0k",
          failures: 2,
          escapeCard: false,
        },
      ]) {
        const summary = describeChanceCard("Stranded", config).text;
        const details = describeChanceCardDetails("Stranded", config).join(" ");
        const cardName = locale === "fr" ? "carte d’évasion" : "escape card";
        expect(summary.includes(cardName)).toBe(escapeCard);
        expect(details.includes(cardName)).toBe(escapeCard);
        expect(details).toContain(fee);
        expect(details).toContain(
          `${failures} ${locale === "fr" ? "tentatives de double ratées" : "failed doubles attempts"}`,
        );
        expect(details).toContain(
          locale === "fr"
            ? "termine votre tour, sans salaire ni tour complet"
            : "ends your turn, without salary or lap credit",
        );
      }
    },
  );

  it.each(["fr", "en"] as const)(
    "shows when the retained escape card can be used in %s",
    (locale) => {
      setLocale(locale);
      const card = describeChanceCard("Escape", DEFAULT_GAME_CONFIG);
      expect(card.tone).toBe("keep");
      expect(card.text).toContain(
        locale === "fr"
          ? "Au début d’un de vos tours sur l’île"
          : "At the start of one of your turns on the Island",
      );
      expect(card.text).toContain(
        locale === "fr"
          ? "Lancez ensuite les dés normalement"
          : "Then roll normally",
      );
      expect(
        describeChanceCardDetails("Escape", DEFAULT_GAME_CONFIG).join(" "),
      ).toContain(
        locale === "fr" ? "défaussée après usage" : "Discard it after use",
      );
      expect(
        describeChanceCard("Rescue Boat", DEFAULT_GAME_CONFIG).text,
      ).toContain(locale === "fr" ? "bateau de secours" : "rescue boat");
    },
  );

  it.each(["fr", "en"] as const)(
    "explains the room's optional gift bankruptcy rule in %s",
    (locale) => {
      setLocale(locale);
      for (const card of ["Birthday", "Charity"] as const) {
        const normalGift = describeChanceCardDetails(
          card,
          DEFAULT_GAME_CONFIG,
        ).join(" ");
        const cappedGift = describeChanceCardDetails(card, {
          ...DEFAULT_GAME_CONFIG,
          giftCanBankrupt: false,
        }).join(" ");
        expect(normalGift).toContain(
          locale === "fr" ? "vendre des propriétés" : "sell properties",
        );
        expect(cappedGift).toContain(
          locale === "fr" ? "limité au cash disponible" : "capped at the payer",
        );
        expect(cappedGift).toContain(
          locale === "fr"
            ? "ne provoque ni vente ni faillite"
            : "cannot force a sale or bankruptcy",
        );
      }
    },
  );

  it.each(["fr", "en"] as const)(
    "explains Contractor targets and the direct-Hotel exception in %s",
    (locale) => {
      setLocale(locale);
      const staged = describeChanceCardDetails(
        "Contractor",
        DEFAULT_GAME_CONFIG,
      ).join(" ");
      const direct = describeChanceCardDetails("Contractor", {
        ...DEFAULT_GAME_CONFIG,
        hotelsDirectly: true,
      }).join(" ");
      expect(staged).toContain(locale === "fr" ? "2 maisons" : "2 houses");
      expect(direct).toContain(
        locale === "fr"
          ? "même avant votre premier tour complet"
          : "even before your first completed lap",
      );
      expect(direct).not.toContain(locale === "fr" ? "2 maisons" : "2 houses");
      for (const detail of [staged, direct]) {
        expect(detail).toContain(
          locale === "fr"
            ? "Les plages, les hôtels et les monuments"
            : "Beaches, Hotels and Landmarks",
        );
        expect(detail).toContain(
          locale === "fr"
            ? "la banque vous verse 100\u00a0k"
            : "the bank pays you 100\u00a0k",
        );
      }
    },
  );

  it.each(["fr", "en"] as const)(
    "explains the Shield and a card without a target by the rules of the room in %s",
    (locale) => {
      setLocale(locale);
      const read = (card: ChanceCard, saved = false) => {
        const {
          shieldRule: _shield,
          unusableCardPay: _pay,
          ...older
        } = DEFAULT_GAME_CONFIG;
        const config: GameConfig = saved ? older : DEFAULT_GAME_CONFIG;
        const { badge, short, text } = describeChanceCard(card, config);
        return [
          badge,
          short,
          text,
          ...describeChanceCardDetails(card, config),
        ].join(" ");
      };
      const fr = locale === "fr";
      expect(read("Shield")).toMatch(fr ? /3 tours/ : /3 laps/);
      expect(read("Shield")).toContain(fr ? "la racheter" : "buy it out");
      expect(read("Shield", true)).toContain(
        fr ? "Les rachats ne sont pas bloqués" : "Buyouts are not blocked",
      );
      const paid = fr ? "vous verse 100\u00a0k" : "pays you 100\u00a0k";
      const nothing = fr ? "défaussée sans effet" : "discarded without effect";
      for (const card of [
        "Contractor",
        "Patron",
        "Shield",
        "Earthquake",
        "Power Cut",
        "Forced Sale",
        "Land Swap",
      ] as const) {
        expect(read(card), card).toContain(paid);
        expect(read(card, true), card).toContain(nothing);
      }
      // Giving a city away is no gift to its drawer: nothing makes up for it.
      expect(read("Gift")).toContain(nothing);
    },
  );

  it("says on the drawn card that the bank pays when there is no target", () => {
    const state = toPublic(
      createGame(
        DEFAULT_GAME_CONFIG,
        ["Ada", "Bea"].map((name) => ({
          playerId: name,
          name,
          control: "human" as const,
        })),
        3,
        { now: 0 },
      ).state,
    );
    const drawn = {
      type: "CardDrawn",
      seat: 0,
      card: "Contractor",
      kept: false,
    } as const;
    const pay = {
      type: "MoneyTransferred",
      from: null,
      to: 0,
      amount: 100_000,
      reason: UNUSABLE_CARD,
    } as const;
    expect(describeCard(drawn, state, [pay]).short).toBe(
      "Aucune cible : la banque vous verse 100\u00a0k.",
    );
    expect(describeCardNews(drawn, state, false, [pay])).toBe(
      "Ada n’a aucune cible : la banque lui verse 100\u00a0k.",
    );
    for (const other of [
      [],
      [{ ...pay, reason: "Patron" }],
      [{ type: "DecisionClosed" } as const, pay],
    ])
      expect(describeCard(drawn, state, other).short).toBe(
        "Construisez gratuitement dans une de vos villes.",
      );
  });

  it.each(["fr", "en"] as const)(
    "gives the Power Cut length of the room in %s",
    (locale) => {
      setLocale(locale);
      const read = (powerCutLaps: 1 | 3 | undefined) => {
        const config = { ...DEFAULT_GAME_CONFIG, powerCutLaps };
        const card = describeChanceCard("Power Cut", config);
        return [
          card.badge,
          card.text,
          ...describeChanceCardDetails("Power Cut", config),
        ].join(" ");
      };
      const now = read(1);
      expect(now).toContain(
        locale === "fr" ? "Aucun loyer pendant 1 tour " : "No rent for 1 lap ",
      );
      expect(now).toContain(
        locale === "fr" ? "pendant un tour de son" : "owner’s next lap.",
      );
      expect(now).not.toMatch(/3|1 tours|1 laps/);
      // Matches saved before the change, marked or not, keep three laps.
      for (const saved of [read(3), read(undefined)]) {
        expect(saved).toContain(
          locale === "fr" ? "pendant 3 tours de son" : "owner’s next 3 laps.",
        );
        expect(saved).toContain(locale === "fr" ? "3 fois" : "3 times");
      }
    },
  );

  it.each(["fr", "en"] as const)(
    "announces the extra roll on Start only where it exists in %s",
    (locale) => {
      setLocale(locale);
      const again = locale === "fr" ? /rejoue[zr]/ : /roll again/;
      const read = (card: ChanceCard, startExtraRoll?: boolean) => {
        const config = { ...DEFAULT_GAME_CONFIG, startExtraRoll };
        const { short, text } = describeChanceCard(card, config);
        return [short, text, ...describeChanceCardDetails(card, config)].join(
          " ",
        );
      };
      for (const card of ["Grand Tour", "Tailwind"] as const) {
        expect(read(card, true)).toMatch(again);
        expect(read(card, false)).not.toMatch(again);
        expect(read(card)).not.toMatch(again);
      }
    },
  );

  it.each(["fr", "en"] as const)(
    "never mentions a Hotel in %s when the room has none",
    (locale) => {
      setLocale(locale);
      const config = {
        ...DEFAULT_GAME_CONFIG,
        hotelsAllowed: false,
        hotelsDirectly: true,
      };
      for (const card of CHANCE_CARDS) {
        const { short, text, badge } = describeChanceCard(card, config);
        const copy = [
          badge,
          short,
          text,
          ...describeChanceCardDetails(card, config),
        ].join(" ");
        expect(copy, card).not.toMatch(/h[oô]tel/i);
      }
      expect(describeChanceCardDetails("Contractor", config)[0]).toContain(
        locale === "fr" ? "elle est de 3 maisons" : "the limit is 3 houses",
      );
    },
  );
});
