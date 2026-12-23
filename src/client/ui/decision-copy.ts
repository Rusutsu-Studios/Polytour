import {
  CHANCE_AMOUNTS,
  getBoard,
  ruleEconomy,
} from "../../shared/board/index.js";
import {
  type Action,
  actionCost,
  arrivalSalary,
  cashRankedOpponent,
  championshipCost,
  economyRule,
  getProperty,
  type PublicState,
  propertyRefund,
  propertyRent,
  type RentBoost,
  rentBoost,
  rentCardPayment,
  type Seat,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import { levelName, money, tileName, tilePrice } from "./board-display.js";
import type { BoardPickAction } from "./board-pick.js";
import { cardName } from "./chance-display.js";
import type { IconName } from "./Icon.js";

const COPY = {
  roll: ["À vous de jouer !", "", "Your turn", ""],
  buy: ["Acheter cette ville", "", "Buy this city", ""],
  build: ["Construire", "", "Build", ""],
  buyout: ["Racheter cette ville", "", "Buy out this city", ""],
  sell: [
    "Une dette à régler",
    "Choisissez une propriété à vendre pour payer votre dette.",
    "Settle your debt",
    "Choose a property to sell and raise cash for your debt.",
  ],
  island: ["Quitter l’île", "", "Leave the Island", ""],
  travel: [
    "Choisissez votre destination",
    "Cliquez une case en surbrillance ou utilisez la liste.",
    "Choose a destination",
    "Click a highlighted space or use the list.",
  ],
  host: [
    "Championnat",
    "Cliquez l’une de vos villes en surbrillance ou utilisez la liste.",
    "Championship",
    "Click one of your highlighted cities or use the list.",
  ],
  "card-target": [
    "Choisir une ville",
    "Choisissez la ville qui recevra l’effet de votre carte.",
    "Choose a city",
    "Choose the city to receive your card’s effect.",
  ],
  "rent-card": [
    "Régler le loyer",
    "Utilisez une carte de protection ou payez le loyer.",
    "Pay rent",
    "Use a protection card or pay the rent.",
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
        `Choose your city to gain a level, paid for by ${opponent(true)}.`,
      );
    case "Power Cut":
      return t(
        `Choisissez la ville adverse privée de loyer pendant ${CHANCE_AMOUNTS.powerCutLaps} tours de son propriétaire.`,
        `Choose the opponent’s city that earns no rent for its owner’s next ${CHANCE_AMOUNTS.powerCutLaps} laps.`,
      );
    case "Forced Sale":
      return t(
        "Choisissez la propriété adverse à vendre. Son propriétaire est remboursé ; un hôtel perd seulement un niveau.",
        "Choose the opponent’s property to sell. Its owner is refunded; a Hotel only loses one level.",
      );
    case "Shield":
      return t(
        "Choisissez la propriété que le bouclier protégera de la prochaine attaque.",
        "Choose the property the shield will guard against the next attack.",
      );
    case "Gift":
      return t(
        `Choisissez la ville que vous offrez à ${opponent(false)}.`,
        `Choose the city you give to ${opponent(false)}.`,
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
  const [frTitle, frDescription, enTitle, enDescription] = COPY[kind];
  return [t(frTitle, enTitle), t(frDescription, enDescription)];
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
/** Names one decision: a new one, even of the same kind, has another key. */
export function decisionKey({ pending, activeSeat }: PublicState): string {
  return `${pending?.kind ?? "roll"}:${pending?.seat ?? activeSeat}:${pending?.deadline ?? 0}:${pending && "tile" in pending ? pending.tile : ""}`;
}
export function actionKey(action: Action): string {
  return `${action.type}:${"level" in action ? action.level : "tile" in action ? action.tile : "card" in action ? action.card : ""}`;
}
/** What an answer costs now; null when it takes no money. */
export function actionPrice(action: Action, state: PublicState): number | null {
  const { pending } = state;
  if (pending?.kind === "rent-card")
    return rentCardPayment(
      pending.amount,
      action.type === "UseRentCard" ? action.card : null,
    );
  return actionCost(state, action) || null;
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
        `Pay the fare · ${money(actionCost(state, action))}`,
      );
    case "UseEscapeCard":
      return t("Utiliser la carte d’évasion", "Use the escape card");
    case "Buyout":
      return t(
        `Racheter · ${money(actionCost(state, action))}`,
        `Buy out · ${money(actionCost(state, action))}`,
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
              `Host the championship · ${money(cost)}`,
            )
          : t("Organiser le championnat", "Host the championship");
    }
    case "ChooseTarget":
      if (state.pending?.kind === "card-target") {
        const pending = state.pending;
        if (pending.card === "Land Swap" && pending.sourceTile !== undefined)
          return t(
            `Échanger ${tileName(pending.sourceTile, state.config)} contre ${tileName(action.tile, state.config)}`,
            `Swap ${tileName(pending.sourceTile, state.config)} for ${tileName(action.tile, state.config)}`,
          );
        const city = tileName(action.tile, state.config);
        if (pending.card === "Forced Sale")
          return t(`Forcer la vente de ${city}`, `Force the sale of ${city}`);
        if (pending.card === "Shield")
          return t(`Protéger ${city}`, `Protect ${city}`);
        if (pending.card === "Gift") return t(`Offrir ${city}`, `Give ${city}`);
        if (pending.card === "Contractor" || pending.card === "Patron")
          return t(
            `Offrir un niveau à ${tileName(action.tile, state.config)}`,
            `Add a level to ${tileName(action.tile, state.config)}`,
          );
        if (pending.card === "Earthquake")
          return t(
            `Retirer un niveau à ${tileName(action.tile, state.config)}`,
            `Remove a level from ${tileName(action.tile, state.config)}`,
          );
        if (pending.card === "Power Cut")
          return t(
            `Couper le courant à ${tileName(action.tile, state.config)}`,
            `Cut the power in ${tileName(action.tile, state.config)}`,
          );
      }
      return t("Choisir cette ville", "Choose this city");
    case "Sell":
      return t("Vendre cette propriété", "Sell this property");
    case "UseRentCard":
      return cardName(action.card);
    case "Decline":
      return state.pending?.kind === "sell"
        ? t("Terminer les ventes", "Finish selling")
        : state.pending?.kind === "rent-card"
          ? t(
              `Payer le loyer · ${money(rentCardPayment(state.pending.amount, null))}`,
              `Pay rent · ${money(rentCardPayment(state.pending.amount, null))}`,
            )
          : t("Passer", "Pass");
  }
}
export function pickConfirmLabel(
  action: BoardPickAction,
  state: PublicState,
): string {
  switch (action.type) {
    case "Travel":
      return t(
        `Voyager à ${tileName(action.tile, state.config)} · ${money(actionCost(state, action))}`,
        `Travel to ${tileName(action.tile, state.config)} · ${money(actionCost(state, action))}`,
      );
    case "ChooseHost": {
      const fee = championshipCost(state, action.tile);
      const verb =
        state.championshipHost?.tile === action.tile
          ? t("Renouveler le championnat", "Renew the Championship")
          : t("Organiser le championnat", "Host the Championship");
      return `${verb} · ${fee > 0 ? money(fee) : t("gratuit", "free")}`;
    }
    case "ChooseTarget":
      return actionLabel(action, state);
  }
}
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
  if (action.type === "ChooseHost") {
    const level = levelName(property?.level ?? 0);
    const rent = money(propertyRent(state, tile));
    return t(`${level} · loyer actuel ${rent}`, `${level} · rent now ${rent}`);
  }
  if (action.type === "ChooseTarget")
    return owner
      ? `${owner.name} · ${levelName(property?.level ?? 0)}`
      : levelName(property?.level ?? 0);
  if (getBoard(state.config)[tile].kind === "start")
    // Arriving on Start is a landing, so it collects the landing rate.
    return t(
      `Salaire de ${money(arrivalSalary(state.config))} à l’arrivée`,
      `Collect ${money(arrivalSalary(state.config))} on arrival`,
    );
  if (owner)
    return resort
      ? t(
          `Votre plage · loyer ${money(propertyRent(state, tile))}`,
          `Your beach · rent ${money(propertyRent(state, tile))}`,
        )
      : t(
          `Votre ville · ${levelName(property?.level ?? 0)} · construire`,
          `Your city · ${levelName(property?.level ?? 0)} · build`,
        );
  return resort
    ? t(
        `Plage libre · ${money(tilePrice(tile, state) ?? 0)}`,
        `Unowned beach · ${money(tilePrice(tile, state) ?? 0)}`,
      )
    : t(
        `Ville libre · terrain ${money(tilePrice(tile, state) ?? 0)}`,
        `Unowned city · land ${money(tilePrice(tile, state) ?? 0)}`,
      );
}
export function confirmLabel(action: Action, state: PublicState): string {
  switch (action.type) {
    case "Buy":
      return t(
        `Acheter · ${money(actionCost(state, action))}`,
        `Buy · ${money(actionCost(state, action))}`,
      );
    case "Build":
      return t(
        `Construire · ${money(actionCost(state, action))}`,
        `Build · ${money(actionCost(state, action))}`,
      );
    case "Buyout":
      return t(
        `Confirmer le rachat · ${money(actionCost(state, action))}`,
        `Confirm buyout · ${money(actionCost(state, action))}`,
      );
    case "Sell":
      return t(
        `Vendre · ${money(propertyRefund(state, action.tile))}`,
        `Sell · ${money(propertyRefund(state, action.tile))}`,
      );
    case "Travel":
      return t(
        `Voyager ici · ${money(actionCost(state, action))}`,
        `Travel here · ${money(actionCost(state, action))}`,
      );
    case "UseRentCard":
      return state.pending?.kind === "rent-card"
        ? t(
            `Utiliser la carte · ${money(rentCardPayment(state.pending.amount, action.card))}`,
            `Use the card · ${money(rentCardPayment(state.pending.amount, action.card))}`,
          )
        : actionLabel(action, state);
    default:
      return actionLabel(action, state);
  }
}

export type RentEffect = {
  source: Exclude<RentBoost["source"], "combined">;
  icon: IconName;
  label: string;
  multiplier: number;
};

export function effectLabel(source: RentBoost["source"]): string {
  switch (source) {
    case "country":
      return t("Monopole", "Complete country");
    case "festival":
      return t("Festival", "Festival");
    case "championship":
      return t("Championnat", "Championship");
    case "combined":
      return t("Bonus cumulés", "Combined bonuses");
  }
}

/**
 * What multiplies the rent of a space, one bonus at a time. The engine quotes
 * each of them alone, so its stacking rule is never written twice.
 */
export function rentEffects(
  state: PublicState,
  tile: number,
): { effects: RentEffect[]; total: number } {
  const total = rentBoost(state, tile);
  if (!total) return { effects: [], total: 1 };
  const alone = (boost: RentBoost | null): RentEffect[] =>
    boost && boost.source !== "combined"
      ? [
          {
            source: boost.source,
            icon:
              boost.source === "country"
                ? "crown"
                : boost.source === "festival"
                  ? "festival"
                  : "trophy",
            label: effectLabel(boost.source),
            multiplier: boost.multiplier,
          },
        ]
      : [];
  if (total.source !== "combined")
    return { effects: alone(total), total: total.multiplier };
  const unowned = state.properties.map((property) =>
    property.tile === tile ? { ...property, owner: null } : property,
  );
  return {
    effects: [
      ...alone(
        rentBoost(
          { ...state, championshipHost: null, festivalTiles: [] },
          tile,
        ),
      ),
      ...alone(
        rentBoost(
          { ...state, championshipHost: null, properties: unowned },
          tile,
        ),
      ),
      ...alone(
        rentBoost({ ...state, festivalTiles: [], properties: unowned }, tile),
      ),
    ],
    total: total.multiplier,
  };
}

/** The same, once `seat` owns the space. */
export function futureRentEffects(
  state: PublicState,
  tile: number,
  seat: Seat,
) {
  const { championshipPersists } = ruleEconomy(economyRule(state.config));
  const staysHost =
    championshipPersists || getProperty(state, tile)?.owner === seat;
  return rentEffects(
    {
      ...state,
      championshipHost:
        !staysHost && state.championshipHost?.tile === tile
          ? null
          : state.championshipHost,
      properties: state.properties.map((property) =>
        property.tile === tile ? { ...property, owner: seat } : property,
      ),
    },
    tile,
  );
}
