import { CHANCE_AMOUNTS } from "../../shared/board/index.js";
import {
  cashRankedOpponent,
  chanceRule,
  type GameEvent,
  getProperty,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import { en, translate as t } from "../i18n.js";
import { money } from "./board-display.js";
import { type CardDraw, unusableCardPay } from "./chance-display.js";
import { spaceCount } from "./counts.js";

/** What somebody else's card does to a player of this screen. */
export type CardReach = { readonly seat: Seat; readonly good: boolean };

/**
 * Whether a card drawn by another player lands on one of `seats`. Only what is
 * already certain counts: a card whose player may still choose somebody else is
 * their news, not yours.
 */
export function cardReach(
  event: CardDraw,
  state: PublicState,
  upcoming: readonly GameEvent[],
  seats: readonly Seat[],
): CardReach | null {
  if (seats.includes(event.seat)) return null;
  const mine = (seat: Seat | null | undefined) =>
    seat !== null && seat !== undefined && seats.includes(seat);
  const opened = upcoming.find((next) => next.type === "DecisionOpened");
  const choice =
    opened?.pending.kind === "card-target" &&
    opened.pending.card === event.card &&
    opened.pending.seat === event.seat
      ? opened.pending
      : null;
  switch (event.card) {
    case "Birthday": {
      const payer = state.turnOrder.find(mine);
      return payer === undefined ? null : { seat: payer, good: false };
    }
    case "Rescue Boat": {
      const saved = state.players.find(
        (player) => player.onIsland && mine(player.seat),
      );
      return saved ? { seat: saved.seat, good: true } : null;
    }
    case "Charity":
    case "Gift": {
      const poorest = cashRankedOpponent(state, event.seat, false);
      return poorest !== undefined &&
        mine(poorest) &&
        (event.card === "Charity" || choice)
        ? { seat: poorest, good: true }
        : null;
    }
    case "Patron": {
      const payer = cashRankedOpponent(state, event.seat, true);
      return payer !== undefined && mine(payer) && choice
        ? { seat: payer, good: false }
        : null;
    }
    case "Earthquake":
    case "Power Cut":
    case "Forced Sale":
    case "Land Swap": {
      const owners =
        choice?.targets.map((tile) => getProperty(state, tile)?.owner) ?? [];
      const owner = owners[0];
      return owner !== null && owner !== undefined && owners.every(mine)
        ? { seat: owner, good: false }
        : null;
    }
    default:
      return null;
  }
}

/**
 * The card as everyone else reads it: the same effect, told about its player.
 * With `you`, it reaches the one player who reads it.
 */
export function describeCardNews(
  event: CardDraw,
  state: PublicState,
  you: boolean,
  upcoming: readonly GameEvent[] = [],
): string {
  const name =
    state.players.find((player) => player.seat === event.seat)?.name ??
    t("Un joueur", "A player");
  const steps = event.roll ?? CHANCE_AMOUNTS.detourSteps;
  const paid = unusableCardPay(event, upcoming);
  if (paid !== null)
    return t(
      `${name} n’a aucune cible : la banque lui verse ${money(paid)}.`,
      en`${name} has no target: the bank pays them ${money(paid)}.`,
    );
  if (
    (event.card === "Guardian Angel" ||
      event.card === "Coupon" ||
      event.card === "Escape") &&
    !event.kept
  )
    return t(
      `${name} a déjà cette carte : elle est défaussée.`,
      en`${name} already holds this card: it is discarded.`,
    );
  switch (event.card) {
    case "Grand Tour":
      return t(
        `${name} va au Départ et touche son salaire.`,
        en`${name} goes to Start and collects a salary.`,
      );
    case "Stranded":
      return t(`${name} part sur l’île.`, en`${name} goes to the Island.`);
    case "Jet Set":
      return t(`${name} va au Tour du monde.`, en`${name} goes to World tour.`);
    case "Stadium Call":
      return t(
        `${name} va au Championnat.`,
        en`${name} goes to the Championship.`,
      );
    case "Windfall":
      return t(
        `${name} reçoit ${money(CHANCE_AMOUNTS.windfall)} de la banque.`,
        en`${name} collects ${money(CHANCE_AMOUNTS.windfall)} from the bank.`,
      );
    case "Parking Fine":
      return t(
        `${name} paie ${money(CHANCE_AMOUNTS.fine)}.`,
        en`${name} pays ${money(CHANCE_AMOUNTS.fine)}.`,
      );
    case "Birthday":
      return you
        ? t(
            `Vous offrez ${money(CHANCE_AMOUNTS.birthday)} à ${name}.`,
            en`You give ${money(CHANCE_AMOUNTS.birthday)} to ${name}.`,
          )
        : t(
            `${name} reçoit ${money(CHANCE_AMOUNTS.birthday)} de chaque adversaire.`,
            en`${name} collects ${money(CHANCE_AMOUNTS.birthday)} from each opponent.`,
          );
    case "Audit":
      return chanceRule(state.config) === "reworked"
        ? t(
            `${name} va au centre des impôts.`,
            en`${name} goes to the Tax office.`,
          )
        : t(
            `${name} paie ${CHANCE_AMOUNTS.auditPercent} % de son cash.`,
            en`${name} pays ${CHANCE_AMOUNTS.auditPercent}% of their cash.`,
          );
    case "Guardian Angel":
      return t(
        `${name} garde cette carte : un loyer offert.`,
        en`${name} keeps this card: it skips one rent.`,
      );
    case "Coupon":
      return t(
        `${name} garde cette carte : un loyer à moitié prix.`,
        en`${name} keeps this card: it halves one rent.`,
      );
    case "Escape":
      return t(
        `${name} garde cette carte pour quitter l’île sans payer.`,
        en`${name} keeps this card to leave the Island for free.`,
      );
    case "Earthquake":
      return you
        ? t(
            `${name} va détruire un de vos bâtiments.`,
            en`${name} will knock down one of your buildings.`,
          )
        : t(
            `${name} vise un bâtiment adverse.`,
            en`${name} aims at an opponent’s building.`,
          );
    case "Land Swap":
      return you
        ? t(
            `${name} peut échanger une ville avec vous.`,
            en`${name} may swap a city with you.`,
          )
        : t(
            `${name} peut échanger une ville avec un adversaire.`,
            en`${name} may swap a city with an opponent.`,
          );
    case "Detour":
      return t(
        `${name} recule de ${spaceCount(steps)}.`,
        en`${name} moves back ${spaceCount(steps)}.`,
      );
    case "Tailwind":
      return t(
        `${name} avance de ${spaceCount(steps)}.`,
        en`${name} moves forward ${spaceCount(steps)}.`,
      );
    case "Power Cut":
      return you
        ? t(
            `${name} va couper le courant d’une de vos villes.`,
            en`${name} will cut the power of one of your cities.`,
          )
        : t(
            `${name} vise le courant d’une ville adverse.`,
            en`${name} aims at the power of an opponent’s city.`,
          );
    case "Forced Sale":
      return you
        ? t(
            `${name} va vous forcer à vendre une propriété.`,
            en`${name} will force you to sell a property.`,
          )
        : t(
            `${name} vise une propriété adverse, pour la faire vendre.`,
            en`${name} aims at an opponent’s property, to force its sale.`,
          );
    case "Shield":
      return t(
        `${name} protège une de ses propriétés.`,
        en`${name} protects one of their properties.`,
      );
    case "Patron":
      return you
        ? t(
            `${name} construit à vos frais.`,
            en`${name} builds at your expense.`,
          )
        : t(
            `${name} construit aux frais du plus riche.`,
            en`${name} builds at the richest opponent’s expense.`,
          );
    case "Fan Trip":
      return t(
        `${name} va dans la ville du championnat.`,
        en`${name} goes to the championship’s host city.`,
      );
    case "Gift":
      return you
        ? t(`${name} vous offre une ville.`, en`${name} gives you a city.`)
        : t(
            `${name} offre une ville à l’adversaire le plus pauvre.`,
            en`${name} gives a city to the poorest opponent.`,
          );
    case "Roll Again":
      return t(`${name} relance les dés.`, en`${name} rolls the dice again.`);
    case "Contractor":
      return t(
        `${name} construit gratuitement dans une de ses villes.`,
        en`${name} builds for free in one of their cities.`,
      );
    case "Rescue Boat":
      return you
        ? t(
            `${name} vous ramène de l’île.`,
            en`${name} brings you back from the Island.`,
          )
        : t("Tout le monde quitte l’île.", "Everyone leaves the Island.");
    case "Charity":
      return you
        ? t(
            `${name} vous donne ${money(CHANCE_AMOUNTS.charity)}.`,
            en`${name} gives you ${money(CHANCE_AMOUNTS.charity)}.`,
          )
        : t(
            `${name} donne ${money(CHANCE_AMOUNTS.charity)} à l’adversaire le plus pauvre.`,
            en`${name} gives ${money(CHANCE_AMOUNTS.charity)} to the poorest opponent.`,
          );
  }
}
