import { motion } from "motion/react";
import { type CSSProperties, useState } from "react";
import type {
  PlayerState,
  PublicState,
  WinKind,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, PLAYER_COLORS } from "./board-display.js";
import CoinIcon from "./CoinIcon.js";
import Icon from "./Icon.js";
import PawnPortrait from "./PawnPortrait.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { ReturnToLobby } from "./RoomPeople.js";
import { Confetti } from "./Show.js";
import Trophy from "./Trophy.js";
import "./MatchResults.css";

function victoryReason(kind: WinKind) {
  const reasons: Record<WinKind, string> = {
    "last-standing": t(
      "Tous les autres joueurs ont fait faillite.",
      "All other players went bankrupt.",
    ),
    "triple-monopoly": t(
      "Trois monopoles réunis.",
      "Three complete countries.",
    ),
    "line-monopoly": t(
      "Une ligne entière du plateau conquise.",
      "Every property on one side of the board.",
    ),
    "resort-monopoly": t("Les quatre plages réunies.", "All four beaches."),
    "round-limit": t(
      "La plus grande fortune à la fin des manches.",
      "Highest net worth at the round limit.",
    ),
    "time-limit": t(
      "La plus grande fortune à la fin du temps imparti.",
      "Highest net worth when time runs out.",
    ),
  };
  return reasons[kind];
}

/**
 * The place of each standing. The engine already separates equal fortunes
 * (cash, beaches, playing order, then who lasted longest), so its order is the
 * ranking and no step is ever shared.
 */
export function podiumRanks(
  standings: NonNullable<PublicState["result"]>["standings"],
) {
  return standings.map((_standing, index) => index + 1);
}

/** Silver on the left of gold, bronze on its right, anyone else before them. */
function podiumOrder(count: number) {
  const places = Array.from({ length: count }, (_, index) => index);
  return [...places.slice(3), 1, 0, ...places.slice(2, 3)];
}

export default function MatchResults({
  players,
  result,
  leader,
  leaderName,
  disabled,
  pending,
  onLobby,
  onLeave,
  onJournal,
  leaving,
  reducedMotion,
}: {
  players: readonly PlayerState[];
  result: NonNullable<PublicState["result"]>;
  /** Only the room leader brings everyone back for another game. */
  leader: boolean;
  leaderName: string | undefined;
  disabled: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  onLobby: () => void;
  onLeave: () => void;
  onJournal: (button: HTMLButtonElement) => void;
  leaving: boolean;
  reducedMotion: boolean;
}) {
  // The finished board stays one click away behind the ceremony.
  const [board, setBoard] = useState(false);
  const { standings } = result;
  const ranks = podiumRanks(standings);
  const player = (seat: number) => players.find((entry) => entry.seat === seat);
  const winner = player(result.winner);
  const winnerWealth =
    standings.find((standing) => standing.seat === result.winner)?.netWorth ??
    0;
  if (board)
    return (
      <button
        type="button"
        className="button primary end-return"
        onClick={() => setBoard(false)}
      >
        <Icon name="trophy" />
        {t("Voir le podium", "Show the podium")}
      </button>
    );
  return (
    <div className="end-stage">
      <div className="end-sky" aria-hidden="true">
        <i className="show-rays" />
      </div>
      <div className="end-title">
        <p className="victory-call">{t("Victoire !", "Victory!")}</p>
        <motion.h2
          id="winner-heading"
          style={{ "--letters": winner?.name.length ?? 1 } as CSSProperties}
          initial={reducedMotion ? false : { opacity: 0, scale: 1.7 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ delay: 0.75, duration: 0.2, ease: [0.5, 0, 0.9, 0.6] }}
        >
          {winner?.name}
          <span className="sr-only">
            {" "}
            {t("remporte la partie", "wins the game")}
          </span>
        </motion.h2>
        <p className="victory-reason">{victoryReason(result.kind)}</p>
      </div>
      <div
        className="podium"
        style={{ "--steps": standings.length } as CSSProperties}
      >
        {podiumOrder(standings.length).map((place) => {
          const { seat, netWorth } = standings[place];
          const rank = ranks[place];
          const first = place === 0;
          return (
            <motion.div
              key={seat}
              className="podium-place"
              data-rank={rank}
              style={{ "--player-color": PLAYER_COLORS[seat] } as CSSProperties}
              initial={reducedMotion ? false : { y: "38em" }}
              animate={{ y: 0 }}
              transition={{
                delay: 0.1 + (standings.length - 1 - place) * 0.12,
                type: "spring",
                stiffness: 260,
                damping: 22,
              }}
            >
              <span className="podium-pawn" aria-hidden="true">
                <PawnPortrait
                  seat={seat}
                  mood={
                    first ? "joy" : player(seat)?.bankrupt ? "dizzy" : "calm"
                  }
                />
                {first && (
                  <i className="winner-trophy">
                    <Trophy />
                  </i>
                )}
                {first && !reducedMotion && <Confetti />}
              </span>
              <div className="podium-step">
                <strong className="podium-name" aria-hidden="true">
                  {player(seat)?.name}
                </strong>
                <b className="podium-rank" aria-hidden="true">
                  {rank}
                </b>
                <span
                  className={`podium-wealth ${first ? "winner-wealth" : ""}`}
                  aria-hidden={!first}
                >
                  {first && (
                    <span className="sr-only">
                      {t("Fortune finale", "Final net worth")}{" "}
                    </span>
                  )}
                  <CoinIcon />
                  {money(first ? winnerWealth : netWorth)}
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>
      <motion.div
        className="end-sheet"
        initial={reducedMotion ? false : { x: "110%" }}
        animate={{ x: 0 }}
        transition={{ delay: 0.35, duration: 0.3, ease: [0.2, 0.8, 0.3, 1] }}
      >
        <div className="standings-label">
          <h3>{t("Classement final", "Final standings")}</h3>
          <span>{t("Argent + propriétés", "Cash + properties")}</span>
        </div>
        <ol className="standings">
          {standings.map((standing, index) => {
            const entry = player(standing.seat);
            const count = entry?.properties.length ?? 0;
            return (
              <li
                key={standing.seat}
                data-winner={standing.seat === result.winner}
                style={
                  {
                    "--player-color": PLAYER_COLORS[standing.seat],
                  } as CSSProperties
                }
              >
                <span className="standing-rank">{ranks[index]}</span>
                <PlayerAvatar seat={standing.seat} />
                <div>
                  <b title={entry?.name}>{entry?.name}</b>
                  <small>
                    {entry?.bankrupt
                      ? t("Faillite", "Bankrupt")
                      : t(
                          `${money(entry?.cash ?? 0)} + ${count} propriété${count > 1 ? "s" : ""}`,
                          `${money(entry?.cash ?? 0)} + ${count} ${count === 1 ? "property" : "properties"}`,
                        )}
                  </small>
                </div>
                <strong>{money(standing.netWorth)}</strong>
              </li>
            );
          })}
        </ol>
        <div className="end-actions">
          {leader ? (
            <ReturnToLobby
              finished
              disabled={disabled || leaving}
              pending={pending}
              onConfirm={onLobby}
            />
          ) : (
            <p className="results-leader-note">
              {t(
                `${leaderName ?? "Le chef de salle"} peut ramener tout le monde au salon pour une autre partie.`,
                `${leaderName ?? "The room leader"} can bring everyone back to the lobby for another game.`,
              )}
            </p>
          )}
          <ActionButton
            type="button"
            className="button secondary"
            onClick={onLeave}
            disabled={leaving}
            disabledReason={t(
              "Vous quittez la salle. Veuillez patienter.",
              "You are leaving the room. Please wait.",
            )}
          >
            {t("Quitter la salle", "Leave the room")}
          </ActionButton>
          <div className="end-links">
            <button
              type="button"
              className="text-button"
              onClick={(event) => onJournal(event.currentTarget)}
            >
              <Icon name="journal" size={18} />
              {t("Voir le journal de la partie", "View game log")}
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setBoard(true)}
            >
              <Icon name="globe" size={18} />
              {t("Voir le plateau", "Show the board")}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
