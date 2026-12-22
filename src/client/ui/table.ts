import {
  DEFAULT_PAWNS,
  type PawnId,
  SEAT_PLACES,
  SEATS,
} from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";

/** Everyone's figurine; rooms from before the choice keep one per place. */
export function seatPawns(
  lobby: LobbyState | null,
): Readonly<Record<Seat, PawnId>> {
  const pawns = { ...DEFAULT_PAWNS };
  for (const { seat, pawn } of lobby?.seats ?? []) if (pawn) pawns[seat] = pawn;
  return pawns;
}

/** The figurines a lobby stands on Start: one per person or bot at the table. */
export function seatedPawns(
  lobby: LobbyState | null,
): Readonly<Partial<Record<Seat, PawnId>>> {
  const pawns = seatPawns(lobby);
  return Object.fromEntries(
    (lobby?.seats ?? [])
      .filter((entry) => entry.control !== null)
      .map(({ seat }) => [seat, pawns[seat]]),
  );
}

/**
 * Where a player's card goes: a corner of the screen, and its rank from that
 * corner. A player alone in a corner always takes the corner itself.
 */
export function cardPlace(seat: Seat, seats: readonly Seat[]) {
  const { side, edge } = SEAT_PLACES[seat];
  const rank = SEATS.filter(
    (other) =>
      seats.includes(other) &&
      SEAT_PLACES[other].side === side &&
      SEAT_PLACES[other].edge === edge &&
      SEAT_PLACES[other].rank < SEAT_PLACES[seat].rank,
  ).length;
  return { side, edge, rank };
}
