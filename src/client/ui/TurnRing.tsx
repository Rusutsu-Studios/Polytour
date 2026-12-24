import type { CSSProperties } from "react";
import { useRef } from "react";
import type { GameConfig, PublicState } from "../../shared/engine/index.js";
import { decisionWindow } from "../../shared/engine/index.js";

const RADIUS = 42;

/**
 * The ring around a player's medallion, which is also their clock. The
 * engine's deadline also holds the animations that open the decision, so the
 * ring waits at full until the player's own window starts, then drains in
 * real time. CSS runs the drain: no per-second re-render, and it stays smooth.
 */
export default function TurnRing({
  pending,
  config,
  pausedAt,
}: {
  pending: PublicState["pending"];
  config: GameConfig;
  pausedAt: number | null;
}) {
  const startedAt = useRef(pausedAt ?? Date.now());
  const windowMs = pending ? decisionWindow(config, pending.kind) : 0;
  const delay = pending ? pending.deadline - windowMs - startedAt.current : 0;
  return (
    <svg
      className="player-timer"
      viewBox="0 0 100 100"
      aria-hidden="true"
      focusable="false"
    >
      <circle className="player-timer-edge" cx="50" cy="50" r="50" />
      <circle className="player-timer-track" cx="50" cy="50" r={RADIUS} />
      {pending && (
        <circle
          className="player-timer-fill"
          cx="50"
          cy="50"
          r={RADIUS}
          pathLength="100"
          style={
            {
              "--timer-window": `${windowMs}ms`,
              "--timer-delay": `${delay}ms`,
              animationPlayState: pausedAt !== null ? "paused" : "running",
            } as CSSProperties
          }
        />
      )}
      <circle className="player-timer-edge" cx="50" cy="50" r="36.5" />
      <circle className="player-timer-disc" cx="50" cy="50" r="33.5" />
    </svg>
  );
}
