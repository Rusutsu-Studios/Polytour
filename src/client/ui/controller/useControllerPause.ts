import { useEffect, useRef, useState } from "react";
import type { PublicState, Seat } from "../../../shared/engine/index.js";
import type { useRoom } from "../../net/room.js";
import type { SettingsTab } from "../PauseMenu.js";

/**
 * The menu of a phone, as on the board (see MatchView): a vote or a pause opens
 * it for several people, and for someone alone it stops the match while it is
 * open. Only this phone's own menu ends the pause that it asked for.
 */
export function useControllerPause(
  state: PublicState,
  room: ReturnType<typeof useRoom>,
  mySeats: readonly Seat[],
  blocked: boolean,
) {
  const [open, setOpen] = useState<{
    tab?: SettingsTab;
    /** False for a page opened only to be read. */
    pauses: boolean;
  } | null>(null);
  const humans = state.players.filter(
    (player) => player.control === "human" && !player.bankrupt,
  );
  const solo = humans.length === 1;
  const seat =
    humans.find((player) => mySeats.includes(player.seat))?.seat ?? null;
  const { pause } = state;
  const announcement =
    pause &&
    `${pause.kind}:${pause.kind === "vote" ? pause.deadline : pause.startedAt}`;
  // Nobody asked for this one: the phone offers to resume without its menu.
  const unattended = pause?.kind === "paused" && pause.unattended === true;
  useEffect(() => {
    if (announcement && !solo && !unattended) setOpen({ pauses: true });
  }, [announcement, solo, unattended]);
  /** What this phone did about a solo pause: nothing, asked, or saw it start. */
  const mine = useRef<"none" | "asked" | "paused">("none");
  const wanted = open?.pauses === true;
  const { act } = room;
  useEffect(() => {
    if (!solo || seat === null || blocked || state.status !== "active") return;
    if (state.pause?.kind === "paused") {
      if (mine.current === "none") return;
      mine.current = "paused";
      if (!open) {
        mine.current = "none";
        act({ type: "ResumeGame" }, seat);
      }
    } else if (mine.current === "paused") {
      // Resumed from another device: the menu has nothing left to hold.
      mine.current = "none";
      setOpen(null);
    } else if (
      // Also after a refusal: the time to decide had just run out.
      wanted &&
      !state.pause &&
      state.pending &&
      state.pending.deadline > Date.now()
    ) {
      mine.current = "asked";
      act({ type: "RequestPause" }, seat);
    } else if (!open) mine.current = "none";
  }, [solo, seat, blocked, open, wanted, state, act]);
  return {
    open,
    solo,
    seat,
    show: (tab?: SettingsTab, pauses = true) => setOpen({ tab, pauses }),
    close: () => setOpen(null),
  };
}
