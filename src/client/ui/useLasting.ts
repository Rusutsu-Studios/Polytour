import { useEffect, useState } from "react";

/** How long an answer may take before the screen says it is waiting for it. */
export const SHORT_WAIT_MS = 200;

/**
 * True once `active` has held for `delayMs` without a break. A normal short
 * wait then never flickers, and a long one is still explained.
 */
export function useLasting(active: boolean, delayMs = SHORT_WAIT_MS): boolean {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setLasting(true), delayMs);
    return () => {
      clearTimeout(timer);
      setLasting(false);
    };
  }, [active, delayMs]);
  return active && lasting;
}
