import { getBoard, ruleEconomy } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  type Action,
  actionCost,
  buyoutPriceAt,
  cityTopLevel,
  economyRule,
  getProperty,
  lapShieldActive,
  maxBuildLevel,
  type PublicState,
  previewPropertyRent,
  rentCardPayment,
  type Seat,
} from "../../shared/engine/index.js";
import { en, ofName, translate as t } from "../i18n.js";
import { money, tileName } from "./board-display.js";
import { cardName } from "./chance-display.js";
import {
  cardTargetCopy,
  decisionCopy,
  rollAgainCopy,
} from "./decision-copy.js";
import { type BuildShortfall, buildShortfall } from "./decision-shortfall.js";
import type { SpaceArtKind } from "./SpaceArt.js";

export type ConstructionAction = Extract<Action, { type: "Buy" | "Build" }>;
/** The decisions that need reading: buy, build, buy out, leave the island, rent. */
export type TrayPending = Extract<
  NonNullable<PublicState["pending"]>,
  { kind: "buy" | "build" | "buyout" | "island" | "rent-card" }
>;
export const ISLAND_WAYS: readonly { action: Action; art: SpaceArtKind }[] = [
  { action: { type: "Roll" }, art: "roll" },
  { action: { type: "PayIsland" }, art: "ferry" },
  { action: { type: "UseEscapeCard" }, art: "escape" },
];

/** The levels the rules allow now; legalActions then leaves out what cash denies. */
export function ruleCap(
  state: PublicState,
  pending: TrayPending,
  seat: Seat,
): number {
  if (pending.kind !== "buy" && pending.kind !== "build") return 0;
  return state.config.hotelPurchaseRule === "staged-hotels"
    ? Math.min(
        pending.maxLevel,
        maxBuildLevel(state, seat, pending.tile, pending.kind === "buy"),
      )
    : pending.maxLevel;
}

/**
 * Every level the room allows, up to the hotel; the ones this player cannot
 * take now stay on the table, locked, so they read as "not yet".
 */
export function levelSteps(
  state: PublicState,
  pending: TrayPending,
  seat: Seat,
  actions: readonly Action[],
): { action: ConstructionAction; legal: boolean }[] {
  if (pending.kind !== "buy" && pending.kind !== "build") return [];
  if (getBoard(state.config)[pending.tile].kind === "resort") return [];
  const legal = actions.filter(
    (action): action is ConstructionAction =>
      action.type === "Buy" || action.type === "Build",
  );
  const first =
    pending.kind === "buy"
      ? 0
      : (getProperty(state, pending.tile)?.level ?? 0) + 1;
  const last = Math.min(
    cityTopLevel(state.config),
    Math.max(4, ruleCap(state, pending, seat)),
  );
  const steps: { action: ConstructionAction; legal: boolean }[] = [];
  for (let level = first; level <= last; level++) {
    const action = legal.find((choice) => choice.level === level);
    steps.push({
      action: action ?? {
        type: pending.kind === "buy" ? "Buy" : "Build",
        level: level as BuildLevel,
      },
      legal: Boolean(action),
    });
  }
  return steps;
}

/** Why a level of the building is out of reach; `cap` comes from `ruleCap`. */
export function lockedLevelReason(
  state: PublicState,
  locked: BuildLevel,
  cap: number,
): string {
  return locked <= cap
    ? t("Pas assez d’argent", "Not enough cash")
    : locked === 4 && state.config.hotelPurchaseRule === "staged-hotels"
      ? t(
          "Hôtel : 3 maisons, un tour complet, puis revenir ici",
          "Hotel: three houses, one complete lap, then land here again",
        )
      : locked === 4
        ? t(
            "Hôtel après votre premier tour complet",
            "Hotel after your first complete lap",
          )
        : locked === 3
          ? t(
              "3 maisons après votre premier tour complet",
              "Three houses after your first complete lap",
            )
          : t("Pas encore disponible", "Not available yet");
}

/** Why this way off the island is closed to the player. */
export function lockedIslandReason(
  state: PublicState,
  seat: Seat,
  action: Action,
): string {
  if (action.type !== "UseEscapeCard")
    return t("Pas assez d’argent", "Not enough cash");
  const player = state.players.find((each) => each.seat === seat);
  return player?.heldCards.includes("Escape")
    ? t(
        "Cette carte ne peut pas être utilisée maintenant.",
        "This card cannot be used right now.",
      )
    : state.config.escapeCard === true
      ? t(
          "Vous n’avez pas de carte d’évasion. Obtenez-la sur une case Surprise.",
          "You do not have an escape card. Draw one on a Chance space.",
        )
      : t(
          "Les cartes d’évasion ne font pas partie des règles de cette salle.",
          "Escape cards are not part of this room’s rules.",
        );
}

export type LedgerLine = {
  readonly label: string;
  readonly amount: string;
  /** What the player ends up with: the line that decides. */
  readonly balance?: true;
  readonly loss?: boolean;
};

/**
 * The accounts of a decision for the answer chosen so far. The price is not one
 * of them: every answer carries its own.
 */
export function decisionLedger(
  state: PublicState,
  pending: TrayPending,
  seat: Seat,
  selected: Action | undefined,
  level: BuildLevel,
): LedgerLine[] {
  const cash = state.players.find((each) => each.seat === seat)?.cash;
  const shortfall = buildShortfall(state);
  if (shortfall)
    return [
      {
        label: t("Coût des travaux", "Building cost"),
        amount: money(shortfall.cost),
      },
      { label: t("Votre argent", "Your cash"), amount: money(shortfall.cash) },
      {
        label: t("Il vous manque", "Short by"),
        amount: money(shortfall.missing),
        balance: true,
        loss: true,
      },
    ];
  const tile = "tile" in pending ? pending.tile : null;
  const cost = !selected
    ? 0
    : pending.kind === "rent-card"
      ? rentCardPayment(
          pending.amount,
          selected.type === "UseRentCard" ? selected.card : null,
        )
      : actionCost(state, selected);
  const spends =
    pending.kind === "rent-card" ||
    (selected !== undefined &&
      ["Buy", "Build", "Buyout", "PayIsland"].includes(selected.type));
  const lines: LedgerLine[] = [];
  if (pending.kind === "rent-card")
    lines.push({
      label: t("Loyer avant protection", "Rent before protection"),
      amount: money(pending.amount),
    });
  if (!spends)
    lines.push({
      label: t("Votre argent", "Your cash"),
      amount: money(cash ?? 0),
    });
  if (tile !== null && pending.kind !== "rent-card")
    lines.push({
      label: t("Nouveau loyer", "New rent"),
      amount: money(previewPropertyRent(state, tile, seat, level)),
    });
  if (tile !== null && (pending.kind === "buy" || pending.kind === "build")) {
    const property = getProperty(state, tile);
    const price =
      property && lapShieldActive(state, property)
        ? null
        : buyoutPriceAt(state, tile, level);
    lines.push({
      label: t("Rachat par un adversaire", "Opponent buyout"),
      amount: price === null ? t("Protégé", "Protected") : money(price),
    });
  }
  if (spends && cash !== undefined)
    lines.push({
      label: t("Argent restant", "Cash remaining"),
      amount: money(cash - cost),
      balance: true,
      loss: cash < cost,
    });
  return lines;
}

/** What the decision is called, and what has to be known to take it. */
export function decisionHeading(
  state: PublicState,
  shortfall: BuildShortfall | null,
): readonly [title: string, description: string] {
  const pending = state.pending;
  const [title, description] = decisionCopy(pending?.kind ?? "roll");
  switch (pending?.kind) {
    case "island": {
      const player = state.players.find((each) => each.seat === pending.seat);
      const left = Math.max(
        0,
        ruleEconomy(economyRule(state.config)).islandMaxFailedEscapes -
          (player?.islandTurns ?? 0),
      );
      const free =
        left === 1
          ? t(
              "Vous serez libéré après 1 lancer raté supplémentaire.",
              "You are released after 1 more failed roll.",
            )
          : t(
              `Vous serez libéré après ${left} lancers ratés supplémentaires.`,
              en`You are released after ${left} more failed rolls.`,
            );
      return [
        title,
        `${
          state.config.escapeCard === true
            ? t(
                `Faites un double, utilisez votre carte d’évasion ou payez ${money(pending.fee)} pour repartir.`,
                en`Roll doubles, use your escape card or pay ${money(pending.fee)} to leave.`,
              )
            : t(
                `Faites un double ou payez ${money(pending.fee)} pour repartir.`,
                en`Roll doubles or pay ${money(pending.fee)} to leave.`,
              )
        } ${free}`,
      ];
    }
    case "card-target":
      return [
        cardName(pending.card),
        pending.card === "Land Swap" && pending.sourceTile !== undefined
          ? t(
              `Votre ville ${ofName(tileName(pending.sourceTile, state.config))} sera échangée avec la ville choisie. Les constructions restent sur chaque propriété.`,
              en`Your city of ${tileName(pending.sourceTile, state.config)} will be swapped for the selected city. Buildings stay on each property.`,
            )
          : cardTargetCopy(state, pending.card, pending.seat),
      ];
    case "buy":
      return getBoard(state.config)[pending.tile].kind === "resort"
        ? [t("Acheter une plage", "Buy a beach"), description]
        : [title, description];
    case "roll":
      return [
        pending.again ? rollAgainCopy(pending.again) : title,
        description,
      ];
    default:
      return shortfall
        ? [
            t("Travaux hors budget", "Can’t afford to build"),
            t(
              `Pas assez d’argent pour construire : il vous manque ${money(shortfall.missing)}.`,
              en`Not enough cash to build: you are ${money(shortfall.missing)} short.`,
            ),
          ]
        : [title, description];
  }
}

/** Moving the championship has a price, once it may also stay where it is. */
export function championshipCopy(state: PublicState): string {
  const fee = money(ruleEconomy(economyRule(state.config)).championshipFee);
  return t(
    `Déplacer le championnat coûte ${fee}, le renouveler est gratuit. Chaque édition ajoute ×1 au loyer de la ville hôte.`,
    en`Moving the championship costs ${fee}; renewing it is free. Each edition adds ×1 to the host city’s rent.`,
  );
}
