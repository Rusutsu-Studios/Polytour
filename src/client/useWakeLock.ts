import { useEffect } from "react";
import { keepAwake } from "./wake-lock.js";

/** Keeps the screen on while `active`, on the devices that allow it. */
export function useWakeLock(active: boolean) {
  useEffect(() => (active ? keepAwake() : undefined), [active]);
}
