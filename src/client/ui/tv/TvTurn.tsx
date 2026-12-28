import type {
  PendingDecision,
  PublicState,
  Seat,
} from "../../../shared/engine/index.js";
import { en, useLocale } from "../../i18n.js";
import { playerStyle, tileName } from "../board-display.js";
import Icon from "../Icon.js";
import PlayerAvatar from "../PlayerAvatar.js";
import { turnAmount, turnTitle } from "./turn-line.js";
import "./TvTurn.css";

/**
 * The line under the board that the whole room reads: whose turn it is, what
 * they are deciding, and that the answer comes from the device in their hand.
 */
export default function TvTurn({
  state,
  seat,
  pending,
  tile,
  online,
}: {
  state: PublicState;
  seat: Seat;
  /** Null while the last move is still being played. */
  pending: PendingDecision | null;
  /** The city they are looking at; null while they look around. */
  tile: number | null;
  /** Their phone or computer is still there. */
  online: boolean;
}) {
  const { t } = useLocale();
  const human =
    state.players.find((player) => player.seat === seat)?.control === "human";
  const amount = turnAmount(state, pending, tile);
  return (
    <section
      className="tv-turn"
      data-kind={pending?.kind}
      style={playerStyle(seat)}
      aria-live="polite"
    >
      <PlayerAvatar seat={seat} mood={human && !online ? "away" : "calm"} />
      <div className="tv-turn-text">
        <strong>{turnTitle(state, seat, pending)}</strong>
        <span>
          {!human ? (
            <>
              <Icon name="bot" size={24} />
              Bot
            </>
          ) : !online ? (
            <>
              <span className="connection-dot" data-state="offline" />
              {t(
                "Hors ligne, mais le temps continue",
                "Offline, but the clock keeps running",
              )}
            </>
          ) : tile !== null ? (
            <>
              <Icon name="search" size={24} />
              {t(
                `Regarde ${tileName(tile, state.config)}`,
                en`Looking at ${tileName(tile, state.config)}`,
              )}
            </>
          ) : (
            <>
              <Icon name="phone" size={24} />
              {t(
                "Réponse sur son téléphone ou son PC",
                "Answers on their phone or PC",
              )}
            </>
          )}
        </span>
      </div>
      {amount && (
        <div className="tv-turn-amount" data-tone={amount.tone}>
          <small>{amount.label}</small>
          <strong>{amount.text}</strong>
        </div>
      )}
    </section>
  );
}
