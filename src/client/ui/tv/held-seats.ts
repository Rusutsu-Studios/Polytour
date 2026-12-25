import type { PendingDecision, Seat } from "../../../shared/engine/index.js";

/** Tells a decision from the next one of the same player. */
export const decisionKey = (pending: PendingDecision | null): string | null =>
  pending && `${pending.kind}:${pending.seat}:${pending.deadline}`;

/**
 * The players a television answers for right now. A phone that wakes up takes
 * its player back, except in the middle of a choice: whoever has started one in
 * front of the television finishes it there, and the phone has the next one.
 */
export function heldSeats(
  /** The players with no other device to answer with. */
  answered: readonly Seat[],
  /** Everyone who plays on this computer. */
  everyone: readonly Seat[],
  pending: PendingDecision | null,
  /** The decision somebody has touched here, see `decisionKey`. */
  started: string | null,
): readonly Seat[] {
  if (
    !pending ||
    started !== decisionKey(pending) ||
    answered.includes(pending.seat) ||
    !everyone.includes(pending.seat)
  )
    return answered;
  return [...answered, pending.seat];
}
