import type { PawnId } from "../../shared/board/index.js";
import {
  type PendingDecision,
  type PublicState,
  propertyRefund,
  type Seat,
} from "../../shared/engine/index.js";
import { en, translate as t, useLocale } from "../i18n.js";
import { money, tileName } from "./board-display.js";
import { cardName } from "./chance-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./DecisionWatch.css";

/** What this player is choosing, for everyone who waits. */
export function watchTitle(state: PublicState, pending: PendingDecision) {
  const nameOf = (seat: number | null) =>
    state.players.find((player) => player.seat === seat)?.name;
  const name = nameOf(pending.seat) ?? "";
  const cash =
    state.players.find((player) => player.seat === pending.seat)?.cash ?? 0;
  switch (pending.kind) {
    case "sell": {
      const creditor = nameOf(pending.creditor) ?? t("la banque", "the bank");
      return cash < 0
        ? t(
            `${name} vend pour payer ${creditor}`,
            en`${name} is selling to pay ${creditor}`,
          )
        : t(
            `${name} a payé et peut encore vendre`,
            en`${name} has paid and may keep selling`,
          );
    }
    case "travel":
      return t(
        `${name} choisit sa destination`,
        en`${name} is choosing a destination`,
      );
    case "host":
      return t(
        `${name} choisit la ville du championnat`,
        en`${name} is choosing the championship city`,
      );
    case "card-target":
      return t(
        `${name} joue ${cardName(pending.card)}`,
        en`${name} is playing ${cardName(pending.card)}`,
      );
    default:
      return t(`${name} réfléchit`, en`${name} is thinking`);
  }
}

/**
 * What another player is deciding, for everyone who waits: why they sell, what
 * they still owe, and the city they are looking at right now.
 */
export default function DecisionWatch({
  state,
  pending,
  tile,
  pawns,
}: {
  state: PublicState;
  pending: PendingDecision;
  /** The space they picked but have not confirmed; null while they look around. */
  tile: number | null;
  pawns: Readonly<Record<Seat, PawnId>>;
}) {
  // Drawn again when the language changes.
  useLocale();
  const city = tile === null ? null : tileName(tile, state.config);
  const cash =
    state.players.find((player) => player.seat === pending.seat)?.cash ?? 0;
  const selling = pending.kind === "sell";
  const title = watchTitle(state, pending);
  return (
    <section
      className="decision-watch"
      data-kind={pending.kind}
      aria-live="polite"
    >
      <PlayerAvatar seat={pending.seat} pawn={pawns[pending.seat]} />
      <div className="decision-watch-text">
        <strong>{title}</strong>
        <span>
          <Icon name="search" size={20} />
          {city === null
            ? t("Regarde le plateau…", "Looking at the board…")
            : t(`Regarde ${city}`, en`Looking at ${city}`)}
          {selling && tile !== null && (
            <b>{`+${money(propertyRefund(state, tile))}`}</b>
          )}
        </span>
      </div>
      {selling && cash < 0 && (
        <div className="decision-watch-debt">
          <small>{t("Il manque", "Still owes")}</small>
          <strong>{money(-cash)}</strong>
        </div>
      )}
    </section>
  );
}
