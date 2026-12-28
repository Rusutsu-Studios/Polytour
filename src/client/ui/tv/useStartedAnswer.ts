import { useLayoutEffect, useState } from "react";
import type { PendingDecision, Seat } from "../../../shared/engine/index.js";
import { decisionKey } from "./held-seats.js";

/** Buttons of the television itself say nothing about the choice under them. */
const ELSEWHERE = ".tv-bar, .tv-join";

/** The decision somebody has begun to answer on this television, if any. */
export function useStartedAnswer(
  active: boolean,
  answered: readonly Seat[],
  pending: PendingDecision | null,
): string | null {
  const [started, setStarted] = useState<string | null>(null);
  const key = decisionKey(pending);
  const open = active && pending !== null && answered.includes(pending.seat);
  // Ready together with the choice: on a slow television an ordinary effect can
  // miss a key pressed as soon as it shows.
  useLayoutEffect(() => {
    if (!open) return;
    const touched = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(ELSEWHERE))
        return;
      setStarted(key);
    };
    window.addEventListener("pointerdown", touched, true);
    window.addEventListener("keydown", touched, true);
    return () => {
      window.removeEventListener("pointerdown", touched, true);
      window.removeEventListener("keydown", touched, true);
    };
  }, [open, key]);
  return started;
}
