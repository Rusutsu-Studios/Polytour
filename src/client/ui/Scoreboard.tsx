import { type ReactNode, useEffect, useRef, useState } from "react";
import type { PublicState } from "../../shared/engine/index.js";
import { en, translate as t } from "../i18n.js";
import Icon from "./Icon.js";
import MatchClock from "./MatchClock.js";
import type { MatchClockState } from "./match-clock.js";
import "./Scoreboard.css";

/** The space left of the back corner: its cup would stand behind a left tag. */
const LEFT_OF_BACK_CORNER = 15;

/**
 * The clock at the top of the board, with the tools on both sides of it. A
 * match that has ended has no time left to show: the tools close up.
 */
export default function Scoreboard({
  game,
  clock,
  ended,
  connection,
  question,
  onPauseMenu,
  championship,
  requests,
  children,
}: {
  game: PublicState;
  clock: MatchClockState;
  /** The podium has been reached. */
  ended: boolean;
  connection: string;
  /** What the room asks you while you have a choice to make. */
  question: ReactNode;
  onPauseMenu: () => void;
  /** The city that hosts the championship. */
  championship: ReactNode;
  /** People waiting for the leader, when the tool that says so is put away. */
  requests: number;
  /** The tool buttons. */
  children: ReactNode;
}) {
  const hostsOnTheLeft = game.championshipHost?.tile === LEFT_OF_BACK_CORNER;
  const [championshipEnd, otherEnd] = hostsOnTheLeft
    ? (["right", "left"] as const)
    : (["left", "right"] as const);
  // A phone keeps the most used tools on the bar and puts the others away.
  const [more, setMore] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more) return;
    const close = (event: PointerEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      // Pressing a tool acts first, then the others are put away again.
      if (
        event instanceof PointerEvent &&
        bar.current?.contains(event.target as Node)
      )
        return;
      setMore(false);
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", close);
    };
  }, [more]);
  return (
    <div className="scoreboard" data-ended={ended} data-more={more} ref={bar}>
      <header className="match-topbar">
        {!ended && <MatchClock clock={clock} />}
      </header>
      {/* Tags hang from both ends of the bar: the board's back corner, with the
          stadium, stands right under the clock. */}
      <div className="match-notes" data-end={championshipEnd}>
        {championship}
      </div>
      <div className="match-notes" data-end={otherEnd}>
        {question}
        {!ended &&
          game.config.timeLimitMinutes !== null &&
          game.config.roundLimit < 10_000 && (
            <span className="toy-tag">
              {t(
                `Manche ${game.round}/${game.config.roundLimit}`,
                en`Round ${game.round}/${game.config.roundLimit}`,
              )}
            </span>
          )}
        {clock.pausedAt !== null && (
          <button
            type="button"
            className="toy-tag match-paused"
            onClick={onPauseMenu}
          >
            {t("Partie en pause", "Game paused")}
          </button>
        )}
        {/* Only a problem is worth reading: a healthy connection stays silent. */}
        <span
          className="match-connection"
          role="status"
          data-state={connection}
        >
          {connection !== "online" && (
            <>
              <span className="connection-dot" data-state={connection} />
              {connection === "offline"
                ? t("Hors ligne", "Offline")
                : t("Reconnexion…", "Reconnecting…")}
            </>
          )}
        </span>
      </div>
      <nav
        className="game-tools"
        aria-label={t("Outils de la partie", "Game tools")}
      >
        {children}
        <button
          type="button"
          className="game-tool-button game-tool-more"
          aria-label={t("Autres outils", "More tools")}
          aria-expanded={more}
          onClick={() => setMore((open) => !open)}
        >
          <Icon name="more" size={24} />
          {requests > 0 && !more && (
            <span className="tool-badge" aria-hidden="true">
              {requests}
            </span>
          )}
        </button>
      </nav>
    </div>
  );
}
