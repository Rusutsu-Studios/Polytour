import type { Seat } from "../shared/engine/index.js";

/**
 * How long somebody has been holding the roll button. The button fills up and
 * the dice lean back together, so both read it here. It only changes how the
 * throw looks: the server rolls the same dice whatever the power.
 */
export type DiceCharge = {
  readonly seat: Seat;
  readonly startedAt: number;
  /** From 0 to 1 once the dice are thrown; null while the button is held. */
  readonly thrown: number | null;
};

/** A quick press throws as usual: only holding the button counts. */
export const CHARGE_DELAY = 180;
/** From there to the strongest throw. */
export const CHARGE_TIME = 900;
/** The dice stay back this long while the server rolls them. */
const PATIENCE = 2_000;

/** From 0 to 1, at a time of `performance.now()`. */
export const chargeLevel = (charge: DiceCharge, now: number) =>
  charge.thrown ??
  Math.min(
    1,
    Math.max(0, (now - charge.startedAt - CHARGE_DELAY) / CHARGE_TIME),
  );

let current: DiceCharge | null = null;
let forget: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
function change(next: DiceCharge | null) {
  clearTimeout(forget);
  if (current === next) return;
  current = next;
  for (const listener of listeners) listener();
}

export const diceCharge = {
  get: () => current,
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  hold: (seat: Seat) =>
    change({ seat, startedAt: performance.now(), thrown: null }),
  /** Lets the dice go: their power from 1 to 100, or nothing for a quick press. */
  release(): number | undefined {
    if (!current || current.thrown !== null) return undefined;
    const thrown = chargeLevel(current, performance.now());
    if (thrown === 0) {
      change(null);
      return undefined;
    }
    change({ ...current, thrown });
    forget = setTimeout(() => change(null), PATIENCE);
    return Math.max(1, Math.round(thrown * 100));
  },
  /** The button was left without a throw. */
  cancel() {
    if (current?.thrown === null) change(null);
  },
  /** The throw plays now, or never will. */
  clear: () => change(null),
};
