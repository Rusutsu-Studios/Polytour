import { useLayoutEffect, useState } from "react";

/** What the match clock counts down to; a null deadline has no time limit. */
export type MatchClockState = {
  readonly deadline: number | null;
  readonly finished: boolean;
  /** When the current pause started; the clock stays at that moment. */
  readonly pausedAt: number | null;
};

/** Whole seconds left at `now`, or null without a time limit. */
export function remainingSeconds(
  { deadline, finished, pausedAt }: MatchClockState,
  now: number,
): number | null {
  if (deadline === null) return null;
  if (finished) return 0;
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

/**
 * Clockwise turns of a dial's hands, from twelve. They tell the time left the
 * way a dial tells the hour: 1:45 left reads as a quarter to two.
 */
export function clockHands(seconds: number | null) {
  const turn = (period: number) =>
    (((seconds ?? 0) % period) / period) * Math.PI * 2;
  return { hour: turn(12 * 3600), minute: turn(3600) };
}

/**
 * Seconds left on a running clock, rounded down to `step`. A component that
 * asks for minutes only renders again when the minute changes.
 */
export function useRemainingSeconds(
  clock: MatchClockState | null,
  step = 1,
): number | null {
  const deadline = clock?.deadline ?? null;
  const finished = clock?.finished ?? false;
  const pausedAt = clock?.pausedAt ?? null;
  const [seconds, setSeconds] = useState<number | null>(() =>
    read({ deadline, finished, pausedAt }, step),
  );
  // Before the paint, so a pause or an extension never shows the old time.
  useLayoutEffect(() => {
    const update = () =>
      setSeconds(read({ deadline, finished, pausedAt }, step));
    update();
    if (deadline === null || finished || pausedAt !== null) return;
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [deadline, finished, pausedAt, step]);
  return seconds;
}

function read(clock: MatchClockState, step: number) {
  const seconds = remainingSeconds(clock, Date.now());
  return seconds === null ? null : Math.floor(seconds / step) * step;
}
