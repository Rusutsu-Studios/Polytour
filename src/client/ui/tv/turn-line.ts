import {
  type PendingDecision,
  type PublicState,
  propertyRefund,
  type Seat,
} from "../../../shared/engine/index.js";
import { en, ofName, translate as t } from "../../i18n.js";
import { money, tileName } from "../board-display.js";
import { watchTitle } from "../DecisionWatch.js";

/** An amount that explains the decision, with one or two words over it. */
export type TurnAmount = {
  readonly label: string;
  readonly text: string;
  readonly tone: "loss" | "gain" | "calm";
};

/** Whose turn it is and what they are deciding, in one line for the room. */
export function turnTitle(
  state: PublicState,
  seat: Seat,
  /** Null while the table still watches the last move. */
  pending: PendingDecision | null,
): string {
  const nameOf = (of: Seat | null) =>
    state.players.find((player) => player.seat === of)?.name ?? "";
  const name = nameOf(seat);
  const city = (tile: number) => tileName(tile, state.config);
  if (!pending) return t(`Au tour ${ofName(name)}`, en`${name}’s turn`);
  switch (pending.kind) {
    case "roll":
      return pending.again
        ? t(`${name} relance les dés`, en`${name} rolls again`)
        : t(`${name} va lancer les dés`, en`${name} is about to roll`);
    case "island":
      return t(`${name} peut quitter l’île`, en`${name} can leave the Island`);
    case "buy":
      return t(
        `${name} peut acheter ${city(pending.tile)}`,
        en`${name} can buy ${city(pending.tile)}`,
      );
    case "build":
      return t(
        `${name} peut améliorer ${city(pending.tile)}`,
        en`${name} can build in ${city(pending.tile)}`,
      );
    case "buyout":
      return t(
        `${name} peut racheter ${city(pending.tile)}`,
        en`${name} can buy out ${city(pending.tile)}`,
      );
    case "rent-card":
      return t(
        `${name} doit un loyer à ${nameOf(pending.owner)}`,
        en`${name} owes ${nameOf(pending.owner)} rent`,
      );
    default:
      return watchTitle(state, pending);
  }
}

export function turnAmount(
  state: PublicState,
  pending: PendingDecision | null,
  /** The city this player is looking at on their own device. */
  tile: number | null,
): TurnAmount | null {
  if (pending?.kind === "buyout")
    return {
      label: t("Prix", "Price"),
      text: money(pending.price),
      tone: "calm",
    };
  if (pending?.kind === "rent-card")
    return {
      label: t("Loyer", "Rent"),
      text: money(pending.amount),
      tone: "loss",
    };
  if (pending?.kind !== "sell") return null;
  const cash =
    state.players.find((player) => player.seat === pending.seat)?.cash ?? 0;
  if (cash < 0)
    return {
      label: t("Il manque", "Still owes"),
      text: money(-cash),
      tone: "loss",
    };
  return tile === null
    ? null
    : {
        label: tileName(tile, state.config),
        text: `+${money(propertyRefund(state, tile))}`,
        tone: "gain",
      };
}
