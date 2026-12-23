import type { PublicState, Seat } from "../../shared/engine/index.js";

/**
 * Whether a seat's pawn is drawn solid. Only the player in turn is, together
 * with anyone who has to decide during that turn; everyone else waits as a
 * see-through figure. In previews and once a match is over, all are solid.
 * It reads nothing but the state on screen, so the Director decides when the
 * look changes.
 */
export function isSolid(
  state: PublicState | null,
  seat: Seat,
  preview = false,
): boolean {
  if (preview || state?.status !== "active") return true;
  return seat === state.activeSeat || seat === state.pending?.seat;
}
