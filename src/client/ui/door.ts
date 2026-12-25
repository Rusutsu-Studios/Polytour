import { useEffect, useRef } from "react";
import type { LobbyState } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import type { useRoom } from "../net/room.js";

/** Somebody, or a television, that only the leader can let in. */
export type AtTheDoor = { readonly id: string; readonly name: string };

export function atTheDoor(
  lobby: Pick<LobbyState, "waiting" | "screens"> | null,
): AtTheDoor[] {
  return [
    ...(lobby?.waiting.filter((entry) => !entry.approved) ?? []).map(
      ({ id, name }) => ({ id, name }),
    ),
    ...(lobby?.screens?.filter((screen) => screen.asks) ?? []).map(
      ({ id }) => ({ id, name: t("Une télé", "A TV") }),
    ),
  ];
}

type Room = Pick<
  ReturnType<typeof useRoom>,
  "lobby" | "you" | "connection" | "pending" | "lock"
>;

/** Whether this device has to close the door of the room it is filmed in. */
export function closesDoor(
  lobby: Pick<LobbyState, "locked" | "hostSeat" | "seats" | "screens">,
  you: { readonly seat: number | null; readonly screen?: string | null },
  /** Streamer has just been turned on, or this device has just arrived. */
  fresh: boolean,
): boolean {
  if (lobby.locked) return false;
  if (you.seat !== null) return you.seat === lobby.hostSeat;
  if (!you.screen) return false;
  const led = lobby.seats.some(
    (entry) => entry.seat === lobby.hostSeat && entry.control === "human",
  );
  // A leader who opens the door again from their own phone has the last word.
  return !led || fresh;
}

/**
 * With Streamer on, a code seen by thousands is not enough to come in: the room
 * stays locked, and its leader accepts each newcomer.
 */
export function useClosedDoor(room: Room, streamer: boolean): void {
  const { lobby, you, connection, pending, lock } = room;
  const fresh = useRef(true);
  const tried = useRef<LobbyState | null>(null);
  useEffect(() => {
    if (!streamer) {
      fresh.current = true;
      return;
    }
    if (!lobby || !you || connection !== "online" || pending) return;
    // A refusal leaves the lobby as it was: asking again would change nothing.
    if (tried.current === lobby) return;
    const closing = closesDoor(lobby, you, fresh.current);
    fresh.current = false;
    if (!closing) return;
    tried.current = lobby;
    lock(true);
  }, [streamer, lobby, you, connection, pending, lock]);
}
