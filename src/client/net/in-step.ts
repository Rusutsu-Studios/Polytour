import type { ClientMessage } from "../../shared/protocol/index.js";

/** What a television and the phones in front of it have told each other. */
export type InStep = {
  /** Both are here, and hear each other. Always false on a page with a board. */
  readonly kept: boolean;
  /** The last event a television has shown. */
  readonly shown: number;
  /** The last event somebody skipped: everything up to it has been read. */
  readonly skipped: number;
  /** This page is a phone that follows a television, not a television itself. */
  readonly follows: boolean;
};
type News = Extract<ClientMessage, { type: "shown" | "skip" }>;

/**
 * Keeps the television and the phones in step. Events are named by their number
 * in the match, so late news never touches the event after it, and what was
 * said once is not said again: two televisions cost no more messages than one.
 */
export function createInStep() {
  let value: InStep = { kept: false, shown: 0, skipped: 0, follows: false };
  let say: ((news: News) => void) | null = null;
  const listeners = new Set<() => void>();
  const update = (patch: Partial<InStep>) => {
    value = { ...value, ...patch };
    for (const listener of listeners) listener();
  };
  /** Whether this was news. */
  const hear = ({ type, seq }: News): boolean => {
    if (seq <= (type === "shown" ? value.shown : value.skipped)) return false;
    // Nobody skips what no television has shown.
    const shown = Math.max(value.shown, seq);
    update(type === "shown" ? { shown } : { shown, skipped: seq });
    return true;
  };
  return {
    getSnapshot: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** This device stands on the state after this event. */
    reset: (seq: number) => update({ shown: seq, skipped: seq }),
    /** How to reach the others, or null once there is nobody to reach. */
    connect(send: ((news: News) => void) | null, phone = false) {
      say = send;
      const kept = send !== null;
      const follows = kept && phone;
      if (value.kept !== kept || value.follows !== follows)
        update({ kept, follows });
    },
    hear,
    /** Notes it here, and tells the others when it is news. */
    tell(news: News) {
      if (hear(news)) say?.(news);
    },
  };
}
export type Steps = ReturnType<typeof createInStep>;

export const inStep = createInStep();
