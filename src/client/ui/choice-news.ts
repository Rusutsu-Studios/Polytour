import { type BuildLevel, CHANCE_AMOUNTS } from "../../shared/board/index.js";
import {
  type GameEvent,
  getProperty,
  type PublicState,
  powerCutLaps,
  propertyRefund,
  type Seat,
  shieldRule,
} from "../../shared/engine/index.js";
import { en, ofName, translate as t } from "../i18n.js";
import { money, tileName } from "./board-display.js";
import type { ShowTone } from "./Show.js";

export type CardAim = Extract<GameEvent, { type: "CardAimed" }>;
export type SaleNews = Extract<GameEvent, { type: "SaleConfirmed" }>;
/** What a player just decided, in the words of whoever reads it. */
export type ChoiceNews = {
  readonly title: string;
  readonly fact: string;
  readonly tone: ShowTone;
};

/** What a card or a sale does, right after its announcement. */
const EFFECTS = [
  "ShieldBroken",
  "PropertyDowngraded",
  "PowerCut",
  "PropertySold",
  "ShieldRaised",
  "PropertyGiven",
  "PropertyUpgraded",
  "PropertiesSwapped",
] as const satisfies readonly GameEvent["type"][];
type Effect = Extract<GameEvent, { type: (typeof EFFECTS)[number] }>;
const isEffect = (event: GameEvent): event is Effect =>
  (EFFECTS as readonly string[]).includes(event.type);

/** What a building site leaves behind it. */
function built(level: BuildLevel, city: string): string {
  switch (level) {
    case 0:
      return t(`Travaux à ${city}`, en`Works in ${city}`);
    case 1:
    case 2:
    case 3:
      return t(`Une maison de plus à ${city}`, en`One more house in ${city}`);
    case 4:
      return t(`Un hôtel à ${city}`, en`A Hotel in ${city}`);
    case 5:
      return t(`Un monument à ${city}`, en`A Landmark in ${city}`);
  }
}

/**
 * The target of a card, told to the whole table before the card acts: a few
 * words and one short line, because the stage already names the player and the
 * card. `seats` are the players of this screen: alone there, one reads "you".
 */
export function describeAim(
  event: CardAim,
  state: PublicState,
  upcoming: readonly GameEvent[],
  seats: readonly Seat[],
): ChoiceNews {
  const effect = upcoming.find(isEffect);
  const me = seats.length === 1 ? seats[0] : null;
  const name = (seat: Seat | null | undefined) =>
    state.players.find((player) => player.seat === seat)?.name ??
    t("Un joueur", "A player");
  const here = (seat: Seat | null | undefined) =>
    seat !== null && seat !== undefined && seats.includes(seat);
  const property = getProperty(state, event.tile);
  const owner = property?.owner ?? null;
  const level = property?.level ?? 0;
  const city = tileName(event.tile, state.config);
  const victim = name(owner);
  const mine = me === event.seat;
  const hit = me !== null && me === owner;
  /** An attack is only bad news for whoever it falls on. */
  const attack: ShowTone = here(owner) ? "bad" : "plain";
  const gift: ShowTone = here(event.seat) ? "good" : "plain";

  if (effect?.type === "ShieldBroken")
    return {
      title: hit
        ? t(`Votre bouclier protège ${city}`, en`Your shield protects ${city}`)
        : t(`Un bouclier protège ${city}`, en`A shield protects ${city}`),
      fact: t(
        "L’attaque échoue et le bouclier se brise.",
        "The attack fails and the shield breaks.",
      ),
      tone: here(owner) ? "good" : here(event.seat) ? "bad" : "plain",
    };

  switch (event.card) {
    case "Earthquake":
      return {
        title: t(`${city} tremble`, en`${city} shakes`),
        fact: hit
          ? t("Vous perdez un bâtiment.", "You lose a building.")
          : t(`${victim} perd un bâtiment.`, en`${victim} loses a building.`),
        tone: attack,
      };
    case "Power Cut": {
      const laps = powerCutLaps(state.config);
      const time =
        laps === 1
          ? t("pendant 1 tour de plateau", "for 1 lap")
          : t(`pendant ${laps} tours de plateau`, en`for ${laps} laps`);
      return {
        title: t(`${city} sans courant`, en`No power in ${city}`),
        fact: hit
          ? t(`Pas de loyer pour vous ${time}.`, en`No rent for you ${time}.`)
          : t(
              `Pas de loyer pour ${victim} ${time}.`,
              en`No rent for ${victim} ${time}.`,
            ),
        tone: attack,
      };
    }
    case "Forced Sale": {
      const sold =
        effect?.type === "PropertyDowngraded"
          ? t(`l’hôtel ${ofName(city)}`, en`the Hotel in ${city}`)
          : city;
      const amount = money(refundOf(event.tile, state, upcoming));
      return {
        title: hit
          ? t(`Vous vendez ${sold}`, en`You sell ${sold}`)
          : t(`${victim} vend ${sold}`, en`${victim} sells ${sold}`),
        fact: hit
          ? t(`Vous récupérez ${amount}.`, en`You get ${amount} back.`)
          : t(
              `${victim} récupère ${amount}.`,
              en`${victim} gets ${amount} back.`,
            ),
        tone: attack,
      };
    }
    case "Land Swap": {
      if (effect?.type !== "PropertiesSwapped")
        return { title: city, fact: `${victim}.`, tone: attack };
      const given = tileName(effect.tile, state.config);
      const taken = tileName(effect.otherTile, state.config);
      const first = mine
        ? t(`Vous recevez ${taken}`, en`You get ${taken}`)
        : t(
            `${name(event.seat)} reçoit ${taken}`,
            en`${name(event.seat)} gets ${taken}`,
          );
      const second = hit
        ? t(`vous recevez ${given}`, en`you get ${given}`)
        : t(`${victim} reçoit ${given}`, en`${victim} gets ${given}`);
      return {
        title: t(`${given} contre ${taken}`, en`${given} for ${taken}`),
        fact: `${first}, ${second}.`,
        tone: attack,
      };
    }
    case "Shield":
      return {
        title: t(`Un bouclier pour ${city}`, en`A shield for ${city}`),
        fact:
          shieldRule(state.config) === "laps"
            ? t(
                `Ni attaque ni rachat pendant ${CHANCE_AMOUNTS.shieldLaps} tours de plateau.`,
                en`No attack or buyout for ${CHANCE_AMOUNTS.shieldLaps} laps.`,
              )
            : t(
                "Il arrêtera la prochaine attaque.",
                "It will stop the next attack.",
              ),
        tone: gift,
      };
    case "Gift": {
      const to = effect?.type === "PropertyGiven" ? effect.to : null;
      const what =
        level > 0
          ? t("la ville et ses bâtiments", "the city and its buildings")
          : t("le terrain", "the land");
      return {
        title:
          me !== null && me === to
            ? t(`${city} pour vous`, en`${city} for you`)
            : t(`${city} pour ${name(to)}`, en`${city} for ${name(to)}`),
        fact: mine
          ? t(`Vous offrez ${what}.`, en`You give ${what}.`)
          : t(
              `${name(event.seat)} offre ${what}.`,
              en`${name(event.seat)} gives ${what}.`,
            ),
        tone: here(to) ? "good" : here(event.seat) ? "bad" : "plain",
      };
    }
    case "Contractor":
    case "Patron": {
      const title = built(
        effect?.type === "PropertyUpgraded" ? effect.level : level,
        city,
      );
      const bill = upcoming.find(
        (next) =>
          next.type === "MoneyTransferred" && next.reason === event.card,
      );
      if (
        event.card === "Contractor" ||
        bill?.type !== "MoneyTransferred" ||
        bill.from === null
      )
        return {
          title,
          fact: t("C’est gratuit.", "It is free."),
          tone: gift,
        };
      const paid = money(bill.amount);
      return {
        title,
        fact:
          me !== null && me === bill.from
            ? t(`Vous payez ${paid}.`, en`You pay ${paid}.`)
            : t(
                `${name(bill.from)} paie ${paid}.`,
                en`${name(bill.from)} pays ${paid}.`,
              ),
        tone: here(bill.from) ? "bad" : gift,
      };
    }
  }
}

/** What a forced sale gives back, read from its own events. */
function refundOf(
  tile: number,
  state: PublicState,
  upcoming: readonly GameEvent[],
): number {
  for (const event of upcoming) {
    if (event.type === "PropertySold" && event.tile === tile)
      return event.amount;
    if (event.type === "MoneyTransferred" && event.reason === "Forced Sale")
      return event.amount;
  }
  return propertyRefund(state, tile);
}

/** A player sells what a debt costs them: everybody reads what comes back. */
export function describeSale(
  { seat, creditor, tiles, amount }: SaleNews,
  state: PublicState,
  seats: readonly Seat[],
): ChoiceNews {
  const me = seats.length === 1 ? seats[0] : null;
  const seller = state.players.find((player) => player.seat === seat);
  const name = seller?.name ?? t("Un joueur", "A player");
  const cities = tiles.map((tile) => tileName(tile, state.config));
  const what =
    cities.length > 2
      ? t(`${cities.length} propriétés`, en`${cities.length} properties`)
      : cities.join(t(" et ", " and "));
  const total = money(amount);
  const mine = me === seat;
  const debt = (seller?.cash ?? 0) < 0;
  /** Whose debt this pays, and to whom. */
  const settled = () => {
    if (creditor === null)
      return mine
        ? t(
            `${total} pour régler votre dette à la banque.`,
            en`${total} toward your debt to the bank.`,
          )
        : t(
            `${total} pour régler sa dette à la banque.`,
            en`${total} toward the debt to the bank.`,
          );
    if (me === creditor)
      return t(
        `${total} pour régler sa dette envers vous.`,
        en`${total} toward the debt to you.`,
      );
    const other = state.players.find(
      (player) => player.seat === creditor,
    )?.name;
    return mine
      ? t(
          `${total} pour régler votre dette envers ${other}.`,
          en`${total} toward your debt to ${other}.`,
        )
      : t(
          `${total} pour régler sa dette envers ${other}.`,
          en`${total} toward the debt to ${other}.`,
        );
  };
  return {
    title: mine
      ? t(`Vous vendez ${what}`, en`You sell ${what}`)
      : t(`${name} vend ${what}`, en`${name} sells ${what}`),
    fact: debt
      ? settled()
      : t(`La vente rapporte ${total}.`, en`The sale brings in ${total}.`),
    tone: seats.includes(seat) ? "bad" : "plain",
  };
}
