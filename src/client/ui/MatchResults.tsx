import { motion } from "motion/react";
import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ECONOMY } from "../../shared/board/index.js";
import type {
  PlayerState,
  PublicState,
  WinKind,
} from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, playerStyle, tileName } from "./board-display.js";
import CoinIcon from "./CoinIcon.js";
import Icon from "./Icon.js";
import { catchFocus } from "./keyboard-focus.js";
import PawnPortrait from "./PawnPortrait.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { ReturnToLobby } from "./RoomPeople.js";
import { Confetti } from "./Show.js";
import { useSeatPawns } from "./seat-pawns.js";
import VictoryArt from "./VictoryArt.js";
import "./MatchResults.css";

export function victoryReason(kind: WinKind) {
  const reasons: Record<WinKind, string> = {
    "last-standing": t(
      "Tous les autres joueurs ont fait faillite.",
      "All other players went bankrupt.",
    ),
    "triple-monopoly": t(
      "Trois monopoles : toutes les villes de trois pays.",
      "Three monopolies: every city of three countries.",
    ),
    "line-monopoly": t(
      "Une ligne entière du plateau.",
      "Every property on one side of the board.",
    ),
    "resort-monopoly": t(
      "Toutes les destinations de vacances réunies.",
      "All four beaches.",
    ),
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

/** Silver on the left of gold, bronze on its right. */
const podiumOrder = (count: number) => (count > 2 ? [1, 0, 2] : [1, 0]);

export default function MatchResults({
  players,
  result,
  won,
  config,
  board,
  onBoard,
  leader,
  leaderName,
  disabled,
  pending,
  onLobby,
  onLeave,
  onJournal,
  leaving,
  reducedMotion: motionReduced,
  tv = false,
}: {
  players: readonly PlayerState[];
  result: NonNullable<PublicState["result"]>;
  /** The spaces that won the match, lit on the board. */
  won: readonly number[];
  config: PublicState["config"];
  /** The podium has made way for the finished board. */
  board: boolean;
  onBoard: (shown: boolean) => void;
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
  /** A television has its own bar to leave, and nobody reads the log on it. */
  tv?: boolean;
}) {
  const pawns = useSeatPawns();
  const heading = useRef<HTMLHeadingElement>(null);
  const swap = useRef<HTMLButtonElement>(null);
  // The ceremony plays once: back from the board, everyone already stands.
  const [seen, setSeen] = useState(false);
  const still = motionReduced || seen;
  const show = (shown: boolean) => {
    setSeen(true);
    onBoard(shown);
  };
  useEffect(() => catchFocus(heading.current), []);
  // Each button takes the place of the other one, and its focus with it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: it answers the swap itself.
  useLayoutEffect(() => {
    if (seen) catchFocus(swap.current);
  }, [board]);
  const { standings } = result;
  // Three steps at most: the sheet beside them ranks everyone, and the picture
  // of the champion keeps its place.
  const crowded = standings.length > ECONOMY.standardPlayers;
  const steps = Math.min(3, standings.length);
  const ranks = podiumRanks(standings);
  const player = (seat: number) => players.find((entry) => entry.seat === seat);
  const winner = player(result.winner);
  const winnerWealth =
    standings.find((standing) => standing.seat === result.winner)?.netWorth ??
    0;
  if (board)
    return (
      <div className="end-return">
        <PlayerAvatar seat={result.winner} mood="joy" />
        <p>
          <strong>{t(`${winner?.name} a gagné`, `${winner?.name} won`)}</strong>
          <span>{victoryReason(result.kind)}</span>
          {won.length > 0 && (
            <span className="sr-only">
              {t("Cases gagnantes : ", "Winning spaces: ")}
              {won.map((tile) => tileName(tile, config)).join(", ")}
            </span>
          )}
        </p>
        <button
          ref={swap}
          type="button"
          className="button primary"
          onClick={() => show(false)}
        >
          <Icon name="trophy" />
          {t("Voir le podium", "Show the podium")}
        </button>
      </div>
    );
  return (
    <div className="end-stage">
      <div className="end-sky" aria-hidden="true">
        <i className="show-rays" />
      </div>
      {/* The champion, in the winner's colour. */}
      <motion.div
        className="end-champion print"
        initial={still ? false : { opacity: 0, scale: 0.8, rotate: -12 }}
        animate={{ opacity: 1, scale: 1, rotate: -4 }}
        transition={{
          delay: 0.55,
          type: "spring",
          stiffness: 220,
          damping: 18,
        }}
      >
        <VictoryArt seat={result.winner} />
      </motion.div>
      <div className="end-title">
        <p className="victory-call">{t("Victoire !", "Victory!")}</p>
        <motion.h2
          ref={heading}
          id="winner-heading"
          className="stroked"
          data-lettering={winner?.name}
          tabIndex={-1}
          style={{ "--letters": winner?.name.length ?? 1 } as CSSProperties}
          initial={still ? false : { opacity: 0, scale: 1.7 }}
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
      {/* The window of the podium folds away and leaves the finished board. */}
      <div className="end-tools">
        {!tv && (
          <button
            type="button"
            className="button secondary"
            onClick={(event) => onJournal(event.currentTarget)}
          >
            <Icon name="journal" />
            {t("Carnet de voyage", "Game log")}
          </button>
        )}
        <button
          ref={swap}
          type="button"
          className="button secondary"
          onClick={() => show(true)}
        >
          <Icon name="globe" />
          {t("Voir le plateau", "Show the board")}
        </button>
      </div>
      <div className="podium" style={{ "--steps": steps } as CSSProperties}>
        {podiumOrder(steps).map((place) => {
          const { seat, netWorth } = standings[place];
          const rank = ranks[place];
          const first = place === 0;
          return (
            <motion.div
              key={seat}
              className="podium-place"
              data-rank={rank}
              style={playerStyle(seat)}
              initial={still ? false : { y: "38em" }}
              animate={{ y: 0 }}
              transition={{
                delay: 0.1 + (steps - 1 - place) * 0.12,
                type: "spring",
                stiffness: 260,
                damping: 22,
              }}
            >
              <span className="podium-pawn" aria-hidden="true">
                <PawnPortrait
                  pawn={pawns[seat]}
                  seat={seat}
                  mood={
                    first ? "joy" : player(seat)?.bankrupt ? "dizzy" : "calm"
                  }
                />
                {first && !still && <Confetti />}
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
        initial={still ? false : { x: "110%" }}
        animate={{ x: 0 }}
        transition={{ delay: 0.35, duration: 0.3, ease: [0.2, 0.8, 0.3, 1] }}
      >
        <div className="standings-label">
          <h3>{t("Classement final", "Final standings")}</h3>
          <span>{t("Argent + propriétés", "Cash + properties")}</span>
        </div>
        <ol className="standings" data-crowded={crowded}>
          {standings.map((standing, index) => {
            const entry = player(standing.seat);
            const count = entry?.properties.length ?? 0;
            return (
              <li
                key={standing.seat}
                data-winner={standing.seat === result.winner}
                style={playerStyle(standing.seat)}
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
          {!tv && (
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
          )}
        </div>
      </motion.div>
    </div>
  );
}
