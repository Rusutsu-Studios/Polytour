import { ECONOMY } from "../../../shared/board/index.js";
import type { Seat } from "../../../shared/engine/index.js";
import type { LobbyState } from "../../../shared/protocol/index.js";
import { atTheDoor } from "../door.js";

/** What the table waits for, told to everyone in front of the television. */
export type LobbyNews =
  /** Nobody sits here yet: whoever comes first leads the room. */
  | { readonly type: "empty" }
  /** Someone at the door, whom only the leader can let in. */
  | {
      readonly type: "asks";
      readonly id: string;
      readonly name: string;
      readonly others: number;
    }
  | { readonly type: "missing"; readonly count: number }
  | { readonly type: "ready" };

export function lobbyNews(
  lobby: Pick<LobbyState, "seats" | "waiting" | "screens">,
): LobbyNews {
  const taken = lobby.seats.filter((entry) => entry.control !== null);
  if (!taken.some((entry) => entry.control === "human"))
    return { type: "empty" };
  const [first, ...rest] = atTheDoor(lobby);
  if (first) return { type: "asks", ...first, others: rest.length };
  const count = ECONOMY.minimumPlayers - taken.length;
  return count > 0 ? { type: "missing", count } : { type: "ready" };
}

/**
 * Whether this very television may start the match and lead the room: it holds
 * the leader's place, and the leader has no phone or computer of their own.
 */
export function leadsFromTv(
  lobby: Pick<LobbyState, "hostSeat"> | null,
  own: Seat | null,
  /** The places whose answers this television takes. */
  seats: readonly Seat[],
): boolean {
  return own !== null && own === lobby?.hostSeat && seats.includes(own);
}
