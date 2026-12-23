import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import type { PublicState } from "../../shared/engine/index.js";
import { translate as t } from "../i18n.js";
import Digits from "./Digits.js";
import "./Scoreboard.css";

function MatchClock({
  deadline,
  finished,
  pausedAt,
}: {
  deadline: number;
  finished: boolean;
  pausedAt: number | null;
}) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (finished || pausedAt !== null) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [finished, pausedAt]);
  const seconds = Math.max(0, Math.ceil((deadline - (pausedAt ?? now)) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const text = `${hours ? `${hours}:` : ""}${hours ? String(minutes).padStart(2, "0") : minutes}:${String(seconds % 60).padStart(2, "0")}`;
  return (
    <time
      className="match-clock"
      dateTime={`PT${seconds}S`}
      title={t("Temps de partie restant", "Time remaining")}
      data-last-minutes={(!finished && seconds <= 300) || undefined}
    >
      <span>
        <Digits text={text} />
      </span>
    </time>
  );
}

/**
 * The clock at the top of the board, with the tools on both sides of it. A
 * match that has ended has no time left to show: the tools close up.
 */
export default function Scoreboard({
  game,
  deadline,
  finished,
  ended,
  pausedAt,
  connection,
  onPauseMenu,
  children,
}: {
  game: PublicState;
  deadline: number | null;
  /** The server has ended the match; the last events may still play. */
  finished: boolean;
  /** The podium has been reached. */
  ended: boolean;
  pausedAt: number | null;
  connection: string;
  onPauseMenu: () => void;
  /** The tool buttons. */
  children: ReactNode;
}) {
  return (
    <div className="scoreboard" data-ended={ended}>
      <header className="match-topbar">
        {ended ? null : game.config.timeLimitMinutes === null ? (
          <span
            className="match-clock"
            role="img"
            aria-label={t("Durée illimitée", "Unlimited duration")}
            title={t("Durée illimitée", "Unlimited duration")}
          >
            ∞
          </span>
        ) : (
          deadline !== null && (
            <MatchClock
              deadline={deadline}
              finished={finished}
              pausedAt={pausedAt}
            />
          )
        )}
        <div className="match-notes">
          {!ended &&
            game.config.timeLimitMinutes !== null &&
            game.config.roundLimit < 10_000 && (
              <span className="toy-tag">
                {t(
                  `Manche ${game.round}/${game.config.roundLimit}`,
                  `Round ${game.round}/${game.config.roundLimit}`,
                )}
              </span>
            )}
          {pausedAt !== null && (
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
      </header>
      <nav
        className="game-tools"
        aria-label={t("Outils de la partie", "Game tools")}
      >
        {children}
      </nav>
    </div>
  );
}
