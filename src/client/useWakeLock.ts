import { useEffect, useState } from "react";
import { keepScreenOn } from "./wake-lock.js";

/**
 * How long a table where nothing happens keeps the screen on. An OLED television
 * keeps the mark of a picture forgotten there for hours.
 */
const REST_AFTER = 20 * 60_000;

/**
 * Keeps the screen on while `active`, on the devices that allow it, until
 * `table` has stayed the same for a long time.
 */
export function useWakeLock(active: boolean, table: unknown) {
  const [forgotten, setForgotten] = useState<{ table: unknown } | null>(null);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setForgotten({ table }), REST_AFTER);
    return () => {
      clearTimeout(timer);
      // The same page may come back later: a television between two rooms.
      setForgotten(null);
    };
  }, [active, table]);
  const on = active && !(forgotten && forgotten.table === table);
  useEffect(() => (on ? keepScreenOn() : undefined), [on]);
}
