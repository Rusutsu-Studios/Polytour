import type { CSSProperties } from "react";
import { useLocale } from "../i18n.js";
import {
  clockText,
  type MatchClockState,
  useRemainingSeconds,
} from "./match-clock.js";

/** The time left in the match, or the infinity sign without a time limit. */
export default function MatchClock({
  clock,
  className,
  style,
}: {
  clock: MatchClockState;
  className?: string;
  style?: CSSProperties;
}) {
  const { t } = useLocale();
  const seconds = useRemainingSeconds(clock);
  const classes = className ? `match-clock ${className}` : "match-clock";
  const paused = clock.pausedAt !== null || undefined;
  if (seconds === null) {
    const label = t("Durée illimitée", "Unlimited duration");
    return (
      <span
        className={classes}
        style={style}
        role="img"
        aria-label={label}
        title={label}
        data-paused={paused}
      >
        ∞
      </span>
    );
  }
  const label = t("Temps de partie restant", "Time remaining");
  // A timer stays silent for screen readers unless they ask for it.
  return (
    <span
      className={classes}
      style={style}
      role="timer"
      aria-label={label}
      title={label}
      data-paused={paused}
    >
      <time dateTime={`PT${seconds}S`}>{clockText(seconds)}</time>
    </span>
  );
}
