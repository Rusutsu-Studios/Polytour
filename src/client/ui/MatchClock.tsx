import { useLocale } from "../i18n.js";
import Digits from "./Digits.js";
import {
  clockText,
  type MatchClockState,
  useRemainingSeconds,
} from "./match-clock.js";

/** The time left in the match, or the infinity sign without a time limit. */
export default function MatchClock({ clock }: { clock: MatchClockState }) {
  const { t } = useLocale();
  const seconds = useRemainingSeconds(clock);
  const paused = clock.pausedAt !== null || undefined;
  if (seconds === null) {
    const label = t("Durée illimitée", "Unlimited duration");
    return (
      <span
        className="match-clock"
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
  const text = clockText(seconds);
  // A timer stays silent for screen readers unless they ask for it.
  return (
    <span
      className="match-clock"
      role="timer"
      aria-label={label}
      title={label}
      data-paused={paused}
      data-long={text.length > 7 || undefined}
      data-last-minutes={(!clock.finished && seconds <= 300) || undefined}
    >
      <time dateTime={`PT${seconds}S`}>
        <Digits text={text} />
      </time>
    </span>
  );
}
