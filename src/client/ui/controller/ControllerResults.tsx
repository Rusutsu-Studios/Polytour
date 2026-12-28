import type { PublicState, Seat } from "../../../shared/engine/index.js";
import { useDirector } from "../../director/director.js";
import { en, useLocale } from "../../i18n.js";
import ActionButton from "../ActionButton.js";
import { money, playerStyle } from "../board-display.js";
import CoinIcon from "../CoinIcon.js";
import { podiumRanks, victoryReason } from "../MatchResults.js";
import PlayerAvatar from "../PlayerAvatar.js";
import { ReturnToLobby } from "../RoomPeople.js";
import { Confetti } from "../Show.js";

/** The end of the match on the phone: who won, one's own place, and what next. */
export default function ControllerResults({
  state,
  result,
  mySeats,
  leader,
  leaderName,
  disabled,
  pending,
  leaving,
  onLobby,
  onLeave,
}: {
  state: PublicState;
  result: NonNullable<PublicState["result"]>;
  mySeats: readonly Seat[];
  leader: boolean;
  leaderName: string | undefined;
  disabled: boolean;
  pending: boolean;
  leaving: boolean;
  onLobby: () => void;
  onLeave: () => void;
}) {
  const { t, locale } = useLocale();
  const { reducedMotion } = useDirector();
  const { standings } = result;
  const ranks = podiumRanks(standings);
  const player = (seat: Seat) =>
    state.players.find((entry) => entry.seat === seat);
  const won = mySeats.includes(result.winner);
  const mine = standings.findIndex(({ seat }) => mySeats.includes(seat));
  /** The other languages say the place as a plain number. */
  const place = (rank: number) =>
    locale === "fr"
      ? rank === 1
        ? "1er"
        : `${rank}e`
      : locale === "en"
        ? `${rank}${["th", "st", "nd", "rd"][rank] ?? "th"}`
        : `${rank}`;
  return (
    <section
      className="ctl-results"
      aria-labelledby="ctl-results-title"
      style={playerStyle(result.winner)}
    >
      <div className="ctl-winner">
        {won && !reducedMotion && <Confetti />}
        <PlayerAvatar seat={result.winner} mood="joy" />
        <div>
          <h2 id="ctl-results-title">
            {won && mySeats.length === 1
              ? t("Vous avez gagné !", "You won!")
              : t(
                  `${player(result.winner)?.name} a gagné`,
                  en`${player(result.winner)?.name} won`,
                )}
          </h2>
          <p>{victoryReason(result.kind)}</p>
          {!won && mine >= 0 && mySeats.length === 1 && (
            <p>
              <b>
                {t(
                  `Vous finissez ${place(ranks[mine])}.`,
                  en`You finish ${place(ranks[mine])}.`,
                )}
              </b>
            </p>
          )}
        </div>
      </div>
      <ol className="ctl-standings">
        {standings.map((standing, index) => (
          <li
            key={standing.seat}
            style={playerStyle(standing.seat)}
            data-mine={mySeats.includes(standing.seat) || undefined}
          >
            <b>{ranks[index]}</b>
            <PlayerAvatar seat={standing.seat} />
            <strong>{player(standing.seat)?.name}</strong>
            <span>
              <CoinIcon />
              {player(standing.seat)?.bankrupt
                ? t("Faillite", "Bankrupt")
                : money(standing.netWorth)}
            </span>
          </li>
        ))}
      </ol>
      <div className="ctl-results-next">
        {leader ? (
          <ReturnToLobby
            finished
            disabled={disabled || leaving}
            pending={pending}
            onConfirm={onLobby}
          />
        ) : (
          <p>
            {t(
              `${leaderName ?? t("Le chef de salle", "The room leader")} peut ramener tout le monde au salon pour une autre partie.`,
              en`${leaderName ?? t("Le chef de salle", "The room leader")} can bring everyone back to the lobby for another game.`,
            )}
          </p>
        )}
        <ActionButton
          type="button"
          className="button secondary"
          disabled={leaving}
          disabledReason={t(
            "Vous quittez la salle. Veuillez patienter.",
            "You are leaving the room. Please wait.",
          )}
          onClick={onLeave}
        >
          {t("Quitter la salle", "Leave the room")}
        </ActionButton>
      </div>
    </section>
  );
}
