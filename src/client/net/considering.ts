import type { GameEvent, PublicState } from "../../shared/engine/index.js";

/**
 * Whether a seller still looks at the same city after these events, for the
 * players who watch the sale. A pause, its vote and another player's change of
 * control leave the seller's own choice alone, so nothing sends it again.
 */
export function sellerKeepsLooking(
  events: readonly GameEvent[],
  state: PublicState | null,
): boolean {
  const pending = state?.pending;
  return (
    pending?.kind === "sell" &&
    events.every(
      (event) =>
        event.type === "PauseChanged" ||
        event.type === "GameResumed" ||
        (event.type === "PlayerControlChanged" && event.seat !== pending.seat),
    )
  );
}
