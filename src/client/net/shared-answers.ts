import type { Seat } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";

/** What the room says to an answer that comes just after another one. */
const TOO_LATE: ReadonlySet<string> = new Set([
  "stale",
  "stale-state",
  "not-your-turn",
  "not-active-seat",
  "illegal-action",
  "randomness-pending",
  "game-already-started",
]);

/**
 * A player who holds a phone beside their computer may answer on both. The
 * slower one did nothing wrong: the match simply goes on with the other answer.
 */
export function answeredElsewhere(
  reason: string,
  lobby: LobbyState | null,
  seat: Seat | null,
): boolean {
  if (seat === null || !TOO_LATE.has(reason)) return false;
  const devices = lobby?.seats.find((entry) => entry.seat === seat)?.devices;
  return (devices ?? 1) > 1;
}
