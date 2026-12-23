import { useLayoutEffect, useState } from "react";

/** What the match clock counts down to; a null deadline has no time limit. */
export type MatchClockState = {
  readonly deadline: number | null;
  /** The last move is played: the clock stays where it was. */
  readonly finished: boolean;
  /** When the current pause started; the clock stays at that moment. */
  readonly pausedAt: number | null;
};

/** Whole seconds left at `now`, or null without a time limit. */
export function remainingSeconds(
  { deadline, pausedAt }: Pick<MatchClockState, "deadline" | "pausedAt">,
  now: number,
): number | null {
  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - (pausedAt ?? now)) / 1000));
}

/** 2:00:00, then 59:59, down to 0:00. */
export function clockText(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours
    ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}`
    : `${minutes}:${rest}`;
}

/** Seconds left on a running clock, and what was left once the match is over. */
export function useRemainingSeconds({
  deadline,
  finished,
  pausedAt,
}: MatchClockState): number | null {
  const [seconds, setSeconds] = useState<number | null>(() =>
    remainingSeconds({ deadline, pausedAt }, Date.now()),
  );
  // Before the paint, so a pause or an extension never shows the old time.
  useLayoutEffect(() => {
    // The result arrives before its dice have landed: no time may jump then.
    if (finished) return;
    const update = () =>
      setSeconds(remainingSeconds({ deadline, pausedAt }, Date.now()));
    update();
    if (deadline === null || pausedAt !== null) return;
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [deadline, finished, pausedAt]);
  return seconds;
}
