import type { CSSProperties } from "react";
import type { PawnId } from "../../shared/board/index.js";
import {
  type PendingDecision,
  type PublicState,
  propertyRefund,
  type Seat,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import { cardName } from "./chance-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./DecisionWatch.css";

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
  const { t } = useLocale();
  const nameOf = (seat: number | null) =>
    state.players.find((player) => player.seat === seat)?.name;
  const name = nameOf(pending.seat) ?? "";
  const city = tile === null ? null : tileName(tile, state.config);
  const cash =
    state.players.find((player) => player.seat === pending.seat)?.cash ?? 0;
  const selling = pending.kind === "sell";
  const title = selling
    ? cash < 0
      ? t(
          `${name} vend pour payer ${nameOf(pending.creditor) ?? "la banque"}`,
          `${name} is selling to pay ${nameOf(pending.creditor) ?? "the bank"}`,
        )
      : t(
          `${name} a payé et peut encore vendre`,
          `${name} has paid and may keep selling`,
        )
    : pending.kind === "travel"
      ? t(`${name} choisit sa destination`, `${name} is choosing a destination`)
      : pending.kind === "host"
        ? t(
            `${name} choisit la ville du championnat`,
            `${name} is choosing the championship city`,
          )
        : pending.kind === "card-target"
          ? t(
              `${name} joue ${cardName(pending.card)}`,
              `${name} is playing ${cardName(pending.card)}`,
            )
          : t(`${name} réfléchit`, `${name} is thinking`);
  return (
    <section
      className="decision-watch"
      data-kind={pending.kind}
      style={{ "--player-color": PLAYER_COLORS[pending.seat] } as CSSProperties}
      aria-live="polite"
    >
      <PlayerAvatar seat={pending.seat} pawn={pawns[pending.seat]} />
      <div className="decision-watch-text">
        <strong>{title}</strong>
        <span>
          <Icon name="search" size={15} />
          {city === null
            ? t("Regarde le plateau…", "Looking at the board…")
            : t(`Regarde ${city}`, `Looking at ${city}`)}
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
