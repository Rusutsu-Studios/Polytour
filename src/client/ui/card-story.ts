import { CHANCE_AMOUNTS } from "../../shared/board/index.js";
import {
  cashRankedOpponent,
  chanceRule,
  type GameEvent,
  type PublicState,
  propertyOwner,
  type Seat,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { money } from "./board-display.js";
import { type CardDraw, describeCard, spaces } from "./chance-display.js";

export type CardStory = {
  sentence: string;
  /** It is about someone on this screen: it takes the stage. */
  staged: boolean;
};

const playerName = (state: PublicState, seat: Seat) =>
  state.players.find((player) => player.seat === seat)?.name ??
  t("Un joueur", "A player");

/** The choice the card opens at once, if there is anything to choose. */
function targetsOf(event: CardDraw, upcoming: readonly GameEvent[]) {
  const next = upcoming.find((entry) => entry.type === "DecisionOpened");
  return next?.type === "DecisionOpened" &&
    next.pending.kind === "card-target" &&
    next.pending.seat === event.seat &&
    next.pending.card === event.card
    ? next.pending.targets
    : [];
}

/** The opponent the card is bound to touch, as the engine will pick them. */
function touched(
  event: CardDraw,
  state: PublicState,
  seats: readonly Seat[],
  upcoming: readonly GameEvent[],
): Seat | null {
  const targets = targetsOf(event, upcoming);
  const here = (seat: Seat | null | undefined) =>
    seat != null && seat !== event.seat && seats.includes(seat) ? seat : null;
  switch (event.card) {
    case "Birthday":
      return here(state.turnOrder.find((seat) => here(seat) !== null));
    case "Rescue Boat":
      return here(
        state.players.find(
          (player) => player.onIsland && here(player.seat) !== null,
        )?.seat,
      );
    case "Charity":
      return here(cashRankedOpponent(state, event.seat, false));
    case "Gift":
    case "Patron":
      return targets.length > 0
        ? here(cashRankedOpponent(state, event.seat, event.card === "Patron"))
        : null;
    case "Earthquake":
    case "Power Cut":
    case "Forced Sale":
    case "Land Swap": {
      // Only when nobody else can be hit.
      const owners = targets.map((tile) => here(propertyOwner(state, tile)));
      return owners.length > 0 && owners.every((seat) => seat !== null)
        ? owners[0]
        : null;
    }
    default:
      return null;
  }
}

/** The card told to the one player on this screen that it touches. */
function toldToYou(event: CardDraw, name: string): string {
  switch (event.card) {
    case "Birthday":
      return t(
        `Vous offrez ${money(CHANCE_AMOUNTS.birthday)} à ${name}.`,
        `You give ${name} ${money(CHANCE_AMOUNTS.birthday)}.`,
      );
    case "Rescue Boat":
      return t("Vous quittez l’île.", "You leave the Island.");
    case "Charity":
      return t(
        `${name} vous donne ${money(CHANCE_AMOUNTS.charity)}.`,
        `${name} gives you ${money(CHANCE_AMOUNTS.charity)}.`,
      );
    case "Gift":
      return t(`${name} vous offre une ville.`, `${name} gives you a city.`);
    case "Patron":
      return t(
        `Vous payez un niveau de construction à ${name}.`,
        `You pay for one of ${name}’s building levels.`,
      );
    case "Earthquake":
      return t(
        `${name} vise un de vos bâtiments.`,
        `${name} aims at one of your buildings.`,
      );
    case "Power Cut":
      return t(
        `${name} coupe le courant d’une de vos villes.`,
        `${name} cuts the power of one of your cities.`,
      );
    case "Forced Sale":
      return t(
        `${name} vous force à vendre une propriété.`,
        `${name} forces you to sell a property.`,
      );
    default:
      return t(
        `${name} peut échanger une ville avec vous.`,
        `${name} may swap a city with you.`,
      );
  }
}

/** The card told about somebody else: a fact, never an order. */
function toldAbout(event: CardDraw, state: PublicState, name: string): string {
  const { config } = state;
  const poorest = cashRankedOpponent(state, event.seat, false);
  const receiver =
    poorest === undefined
      ? t("un adversaire", "an opponent")
      : playerName(state, poorest);
  switch (event.card) {
    case "Grand Tour":
      return t(
        `${name} va au Départ et touche son salaire.`,
        `${name} goes to Start and collects a salary.`,
      );
    case "Stranded":
      return t(`${name} part sur l’île.`, `${name} goes to the Island.`);
    case "Jet Set":
      return t(`${name} va au Tour du monde.`, `${name} goes to World tour.`);
    case "Stadium Call":
      return t(
        `${name} va au Championnat.`,
        `${name} goes to the Championship.`,
      );
    case "Windfall":
      return t(
        `${name} reçoit ${money(CHANCE_AMOUNTS.windfall)} de la banque.`,
        `${name} collects ${money(CHANCE_AMOUNTS.windfall)} from the bank.`,
      );
    case "Parking Fine":
      return t(
        `${name} paie ${money(CHANCE_AMOUNTS.fine)}.`,
        `${name} pays ${money(CHANCE_AMOUNTS.fine)}.`,
      );
    case "Birthday":
      return t(
        `Chaque adversaire offre ${money(CHANCE_AMOUNTS.birthday)} à ${name}.`,
        `Each opponent gives ${name} ${money(CHANCE_AMOUNTS.birthday)}.`,
      );
    case "Audit":
      return chanceRule(config) === "reworked"
        ? t(
            `${name} va au centre des impôts.`,
            `${name} goes to the Tax office.`,
          )
        : t(
            `${name} paie ${CHANCE_AMOUNTS.auditPercent} % de son cash.`,
            `${name} pays ${CHANCE_AMOUNTS.auditPercent}% of their cash.`,
          );
    case "Guardian Angel":
    case "Coupon":
    case "Escape":
      if (!event.kept)
        return t(
          `${name} a déjà cette carte.`,
          `${name} already has this card.`,
        );
      return event.card === "Guardian Angel"
        ? t(
            `${name} la garde : un loyer offert.`,
            `${name} keeps it: one rent skipped.`,
          )
        : event.card === "Coupon"
          ? t(
              `${name} le garde : un loyer à moitié prix.`,
              `${name} keeps it: half of one rent.`,
            )
          : t(
              `${name} la garde pour quitter l’île sans payer.`,
              `${name} keeps it to leave the Island for free.`,
            );
    case "Earthquake":
      return t(
        `${name} peut détruire un bâtiment adverse.`,
        `${name} may knock down an opponent’s building.`,
      );
    case "Land Swap":
      return t(
        `${name} peut échanger une ville avec un adversaire.`,
        `${name} may swap a city with an opponent.`,
      );
    case "Detour": {
      const back =
        chanceRule(config) === "reworked" && event.roll !== undefined
          ? event.roll
          : CHANCE_AMOUNTS.detourSteps;
      return t(
        `${name} recule de ${spaces(back)}.`,
        `${name} moves back ${spaces(back)}.`,
      );
    }
    case "Tailwind":
      return t(
        `${name} avance de ${spaces(event.roll ?? 1)}.`,
        `${name} moves forward ${spaces(event.roll ?? 1)}.`,
      );
    case "Forced Sale":
      return t(
        `${name} peut forcer un adversaire à vendre une propriété.`,
        `${name} may force an opponent to sell a property.`,
      );
    case "Shield":
      return t(
        `${name} peut protéger une de ses propriétés.`,
        `${name} may protect one of their properties.`,
      );
    case "Patron":
      return t(
        `${name} peut gagner un niveau, payé par le plus riche.`,
        `${name} may gain a level, paid by the richest.`,
      );
    case "Fan Trip":
      return t(
        `${name} va dans la ville du championnat.`,
        `${name} goes to the championship’s host city.`,
      );
    case "Gift":
      return t(
        `${name} offre une ville à ${receiver}.`,
        `${name} gives ${receiver} a city.`,
      );
    case "Roll Again":
      return t(`${name} relance les dés.`, `${name} rolls the dice again.`);
    case "Power Cut":
      return t(
        `${name} peut couper le courant d’une ville adverse.`,
        `${name} may cut the power of an opponent’s city.`,
      );
    case "Contractor":
      return t(
        `${name} peut construire gratuitement dans une de ses villes.`,
        `${name} may build for free in one of their cities.`,
      );
    case "Rescue Boat":
      return t("Tout le monde quitte l’île.", "Everyone leaves the Island.");
    case "Charity":
      return t(
        `${name} donne ${money(CHANCE_AMOUNTS.charity)} à ${receiver}.`,
        `${name} gives ${receiver} ${money(CHANCE_AMOUNTS.charity)}.`,
      );
  }
}

/**
 * One drawn card, told to the players on this screen. Their own card speaks to
 * them, a card that touches them says how, and any other is news about someone.
 */
export function tellCard(
  event: CardDraw,
  state: PublicState,
  seats: readonly Seat[],
  upcoming: readonly GameEvent[],
): CardStory {
  if (seats.includes(event.seat))
    return { sentence: describeCard(event, state).short, staged: true };
  const name = playerName(state, event.seat);
  const staged = touched(event, state, seats, upcoming) !== null;
  return {
    sentence:
      // Several players share this screen: "you" would not say which of them.
      staged && seats.length === 1
        ? toldToYou(event, name)
        : toldAbout(event, state, name),
    staged,
  };
}
