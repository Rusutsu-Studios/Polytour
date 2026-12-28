import { CHANCE_AMOUNTS, getBoard } from "../../shared/board/index.js";
import {
  type Action,
  actionCost,
  arrivalSalary,
  cashRankedOpponent,
  championshipCost,
  type ExtraRollReason,
  getProperty,
  type PublicState,
  powerCutLaps,
  propertyRefund,
  propertyRent,
  rentCardPayment,
  type Seat,
  shieldRule,
} from "../../shared/engine/index.js";
import { en, ofName, translate as t, words } from "../i18n.js";
import { levelName, money, tileName, tilePrice } from "./board-display.js";
import type { BoardPickAction } from "./board-pick.js";
import { cardName } from "./chance-display.js";
import { saleRefund } from "./sale-selection.js";

const NOTHING = words("", "");

/** A title, and what has to be known before the first choice. */
const COPY = {
  roll: [words("À vous de jouer !", "Your turn"), NOTHING],
  buy: [words("Acheter cette ville", "Buy this city"), NOTHING],
  build: [words("Construire", "Build"), NOTHING],
  buyout: [words("Racheter cette ville", "Buy out this city"), NOTHING],
  sell: [
    words("Une dette à régler", "Settle your debt"),
    words(
      "Choisissez une propriété à vendre pour payer votre dette.",
      "Choose a property to sell and raise cash for your debt.",
    ),
  ],
  island: [words("Quitter l’île", "Leave the Island"), NOTHING],
  travel: [
    words("Choisissez votre destination", "Choose a destination"),
    words(
      "Cliquez une case en surbrillance ou utilisez la liste.",
      "Click a highlighted space or use the list.",
    ),
  ],
  host: [
    words("Championnat", "Championship"),
    words(
      "Cliquez l’une de vos villes en surbrillance ou utilisez la liste.",
      "Click one of your highlighted cities or use the list.",
    ),
  ],
  "card-target": [
    words("Choisir une ville", "Choose a city"),
    words(
      "Choisissez la ville qui recevra l’effet de votre carte.",
      "Choose the city to receive your card’s effect.",
    ),
  ],
  "rent-card": [
    words("Régler le loyer", "Pay rent"),
    words(
      "Utilisez une carte de protection ou payez le loyer.",
      "Use a protection card or pay the rent.",
    ),
  ],
} as const;

/** What the chosen city will receive, for each card that asks for one. */
export function cardTargetCopy(
  state: PublicState,
  card: Extract<
    NonNullable<PublicState["pending"]>,
    { kind: "card-target" }
  >["card"],
  seat: Seat,
): string {
  const opponent = (most: boolean) =>
    state.players.find(
      (player) => player.seat === cashRankedOpponent(state, seat, most),
    )?.name ?? t("un adversaire", "an opponent");
  switch (card) {
    case "Contractor":
      return t(
        "Choisissez votre ville qui recevra un niveau de construction offert.",
        "Choose one of your cities to receive a free building level.",
      );
    case "Patron":
      return t(
        `Choisissez votre ville qui gagnera un niveau, payé par ${opponent(true)}.`,
        en`Choose your city to gain a level, paid for by ${opponent(true)}.`,
      );
    case "Power Cut":
      return powerCutLaps(state.config) === 1
        ? t(
            "Choisissez la ville adverse privée de loyer pendant un tour de son propriétaire.",
            "Choose the opponent’s city that earns no rent for its owner’s next lap.",
          )
        : t(
            `Choisissez la ville adverse privée de loyer pendant ${powerCutLaps(state.config)} tours de son propriétaire.`,
            en`Choose the opponent’s city that earns no rent for its owner’s next ${powerCutLaps(state.config)} laps.`,
          );
    case "Forced Sale":
      return state.config.hotelsAllowed === false
        ? t(
            "Choisissez la propriété adverse à vendre. Son propriétaire est remboursé.",
            "Choose the opponent’s property to sell. Its owner is refunded.",
          )
        : t(
            "Choisissez la propriété adverse à vendre. Son propriétaire est remboursé ; un hôtel perd seulement un niveau.",
            "Choose the opponent’s property to sell. Its owner is refunded; a Hotel only loses one level.",
          );
    case "Shield":
      if (shieldRule(state.config) === "laps")
        return t(
          `Choisissez la propriété à protéger des attaques et du rachat pendant vos ${CHANCE_AMOUNTS.shieldLaps} prochains tours de plateau.`,
          en`Choose the property to protect from attacks and buyouts for your next ${CHANCE_AMOUNTS.shieldLaps} laps.`,
        );
      return t(
        "Choisissez la propriété que le bouclier protégera de la prochaine attaque.",
        "Choose the property the shield will guard against the next attack.",
      );
    case "Gift":
      return t(
        `Choisissez la ville que vous offrez à ${opponent(false)}.`,
        en`Choose the city you give to ${opponent(false)}.`,
      );
    case "Earthquake":
    case "Land Swap":
      return t(
        "Choisissez la ville adverse qui perdra un niveau de construction.",
        "Choose the opponent’s city that will lose a building level.",
      );
  }
}

export function decisionCopy(
  kind: keyof typeof COPY,
): readonly [string, string] {
  const [title, description] = COPY[kind];
  return [t(...title), t(...description)];
}

/**
 * Why the same player rolls once more, said right where they roll. The tag may
 * break these lines, and their punctuation stays with its word.
 */
export function rollAgainCopy(reason: ExtraRollReason): string {
  switch (reason) {
    case "double":
      return t("Double\u00a0: vous rejouez\u00a0!", "Doubles: roll again!");
    case "start":
      return t(
        "Arrêt sur le départ\u00a0: vous rejouez\u00a0!",
        "You landed on Start: roll again!",
      );
    case "card":
      return t(
        "Votre carte\u00a0: un lancer de plus\u00a0!",
        "Your card: one more roll!",
      );
  }
}

/**
 * A forced sale whose debt is already covered: the seller carries on by
 * choice, so they decide when the phase ends.
 */
export function settledSale(state: PublicState): boolean {
  const pending = state.pending;
  return (
    state.config.sellBeyondDebt === true &&
    pending?.kind === "sell" &&
    (state.players.find((player) => player.seat === pending.seat)?.cash ?? 0) >=
      0
  );
}

export function actionKey(action: Action): string {
  return `${action.type}:${"level" in action ? action.level : "tile" in action ? action.tile : "card" in action ? action.card : ""}`;
}

export function actionLabel(action: Action, state: PublicState): string {
  switch (action.type) {
    case "Buy":
    case "Build":
      return `${levelName(action.level)} · ${money(actionCost(state, action))}`;
    case "Roll":
      return t("Lancer les dés", "Roll the dice");
    case "RequestPause":
      return t("Demander une pause", "Request pause");
    case "VotePause":
      return action.accept
        ? t("Accepter la pause", "Accept pause")
        : t("Refuser la pause", "Decline pause");
    case "ResumeGame":
      return t("Reprendre la partie", "Resume game");
    case "PayIsland":
      return t(
        `Payer la traversée · ${money(actionCost(state, action))}`,
        en`Pay the fare · ${money(actionCost(state, action))}`,
      );
    case "UseEscapeCard":
      return t("Utiliser la carte d’évasion", "Use the escape card");
    case "Buyout":
      return t(
        `Racheter · ${money(actionCost(state, action))}`,
        en`Buy out · ${money(actionCost(state, action))}`,
      );
    case "Travel":
      return t("Voyager ici", "Travel here");
    case "ChooseHost": {
      const cost = actionCost(state, action);
      return state.championshipHost?.tile === action.tile
        ? t("Renouveler le championnat", "Renew the championship")
        : cost > 0
          ? t(
              `Organiser le championnat · ${money(cost)}`,
              en`Host the championship · ${money(cost)}`,
            )
          : t("Organiser le championnat", "Host the championship");
    }
    case "ChooseTarget":
      if (state.pending?.kind === "card-target") {
        const pending = state.pending;
        if (pending.card === "Land Swap" && pending.sourceTile !== undefined)
          return t(
            `Échanger ${tileName(pending.sourceTile, state.config)} contre ${tileName(action.tile, state.config)}`,
            en`Swap ${tileName(pending.sourceTile, state.config)} for ${tileName(action.tile, state.config)}`,
          );
        const city = tileName(action.tile, state.config);
        if (pending.card === "Forced Sale")
          return t(
            `Forcer la vente ${ofName(city)}`,
            en`Force the sale of ${city}`,
          );
        if (pending.card === "Shield")
          return t(`Protéger ${city}`, en`Protect ${city}`);
        if (pending.card === "Gift")
          return t(`Offrir ${city}`, en`Give ${city}`);
        if (pending.card === "Contractor" || pending.card === "Patron")
          return t(
            `Offrir un niveau à ${tileName(action.tile, state.config)}`,
            en`Add a level to ${tileName(action.tile, state.config)}`,
          );
        if (pending.card === "Earthquake")
          return t(
            `Retirer un niveau à ${tileName(action.tile, state.config)}`,
            en`Remove a level from ${tileName(action.tile, state.config)}`,
          );
        if (pending.card === "Power Cut")
          return t(
            `Couper le courant à ${tileName(action.tile, state.config)}`,
            en`Cut the power in ${tileName(action.tile, state.config)}`,
          );
      }
      return t("Choisir cette ville", "Choose this city");
    case "Sell":
      return t("Vendre cette propriété", "Sell this property");
    case "SellMany":
      return t("Vendre ces propriétés", "Sell these properties");
    case "UseRentCard":
      return cardName(action.card);
    case "Decline":
      return state.pending?.kind === "sell"
        ? t("Terminer les ventes", "Finish selling")
        : state.pending?.kind === "rent-card"
          ? t(
              `Payer le loyer · ${money(rentCardPayment(state.pending.amount, null))}`,
              en`Pay rent · ${money(rentCardPayment(state.pending.amount, null))}`,
            )
          : t("Passer", "Pass");
  }
}

export function pickConfirmLabel(
  action: BoardPickAction,
  state: PublicState,
  /** On a phone's button, under the name of the city and the title. */
  brief = false,
): string {
  switch (action.type) {
    case "Travel":
      if (brief)
        return `${t("Voyager", "Travel")} · ${money(actionCost(state, action))}`;
      return t(
        `Voyager à ${tileName(action.tile, state.config)} · ${money(actionCost(state, action))}`,
        en`Travel to ${tileName(action.tile, state.config)} · ${money(actionCost(state, action))}`,
      );
    case "ChooseHost": {
      const fee = championshipCost(state, action.tile);
      const verb =
        state.championshipHost?.tile === action.tile
          ? brief
            ? t("Renouveler", "Renew")
            : t("Renouveler le championnat", "Renew the Championship")
          : brief
            ? t("Organiser", "Host")
            : t("Organiser le championnat", "Host the Championship");
      return `${verb} · ${fee > 0 ? money(fee) : t("gratuit", "free")}`;
    }
    case "ChooseTarget":
      return actionLabel(action, state);
  }
}

/** Nothing more is built on a hotel. */
const HOTEL = 4;

/** One line describing what the clicked space means for this decision. */
export function pickDetail(
  action: BoardPickAction,
  state: PublicState,
): string {
  const tile = action.tile;
  const property = getProperty(state, tile);
  const owner =
    property?.owner != null
      ? state.players.find((player) => player.seat === property.owner)
      : undefined;
  const resort = getBoard(state.config)[tile].kind === "resort";
  if (action.type === "ChooseTarget")
    return owner
      ? `${owner.name} · ${levelName(property?.level ?? 0)}`
      : levelName(property?.level ?? 0);
  if (getBoard(state.config)[tile].kind === "start")
    // Arriving on Start is a landing, so it collects the landing rate.
    return t(
      `Salaire de ${money(arrivalSalary(state.config))} à l’arrivée`,
      en`Collect ${money(arrivalSalary(state.config))} on arrival`,
    );
  if (owner)
    return resort
      ? t(
          `Votre plage · loyer ${money(propertyRent(state, tile))}`,
          en`Your beach · rent ${money(propertyRent(state, tile))}`,
        )
      : (property?.level ?? 0) >= HOTEL
        ? t(
            `Votre ville · ${levelName(HOTEL)}`,
            en`Your city · ${levelName(HOTEL)}`,
          )
        : t(
            `Votre ville · ${levelName(property?.level ?? 0)} · construire`,
            en`Your city · ${levelName(property?.level ?? 0)} · build`,
          );
  return resort
    ? t(
        `Plage libre · ${money(tilePrice(tile, state) ?? 0)}`,
        en`Unowned beach · ${money(tilePrice(tile, state) ?? 0)}`,
      )
    : t(
        `Ville libre · terrain ${money(tilePrice(tile, state) ?? 0)}`,
        en`Unowned city · land ${money(tilePrice(tile, state) ?? 0)}`,
      );
}

export function confirmLabel(action: Action, state: PublicState): string {
  switch (action.type) {
    case "Buy":
      return t(
        `Acheter · ${money(actionCost(state, action))}`,
        en`Buy · ${money(actionCost(state, action))}`,
      );
    case "Build":
      return t(
        `Construire · ${money(actionCost(state, action))}`,
        en`Build · ${money(actionCost(state, action))}`,
      );
    case "Buyout":
      return t(
        `Confirmer le rachat · ${money(actionCost(state, action))}`,
        en`Confirm buyout · ${money(actionCost(state, action))}`,
      );
    case "Sell":
      return t(
        `Vendre · ${money(propertyRefund(state, action.tile))}`,
        en`Sell · ${money(propertyRefund(state, action.tile))}`,
      );
    case "SellMany": {
      const count = action.tiles.length;
      const amount = money(saleRefund(state, action.tiles));
      return count === 2
        ? t(`Vendre les 2 · ${amount}`, en`Sell both · ${amount}`)
        : t(
            `Vendre les ${count} · ${amount}`,
            en`Sell all ${count} · ${amount}`,
          );
    }
    case "Travel":
      return t(
        `Voyager ici · ${money(actionCost(state, action))}`,
        en`Travel here · ${money(actionCost(state, action))}`,
      );
    case "UseRentCard": {
      if (state.pending?.kind !== "rent-card")
        return actionLabel(action, state);
      const rent = rentCardPayment(state.pending.amount, action.card);
      return `${t("Utiliser la carte", "Use the card")} · ${rent > 0 ? money(rent) : t("gratuit", "free")}`;
    }
    default:
      return actionLabel(action, state);
  }
}
