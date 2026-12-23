import { useLayoutEffect, useRef, useState } from "react";
import {
  type BoardDock,
  type DockSituation,
  dockRelease,
} from "./sheet-dock.js";

/** How long the board waits for the next decision of the same turn. */
export const DOCK_HOLD_MS = 1500;

/**
 * The sheet the board makes room for. When the last one closes the board keeps
 * its place until the turn is over or calm, so linked decisions share one
 * position and nothing slides under moving dice, pawns or money.
 */
export function useHeldDock(
  wanted: BoardDock | null,
  situation: Omit<DockSituation, "openedByPlayer">,
  openedByPlayer: boolean,
): BoardDock | null {
  const [held, setHeld] = useState(wanted);
  const byPlayer = useRef(openedByPlayer);
  const release = dockRelease({
    ...situation,
    openedByPlayer: byPlayer.current,
  });
  useLayoutEffect(() => {
    if (wanted) {
      byPlayer.current = openedByPlayer;
      setHeld((previous) =>
        previous?.side === wanted.side &&
        previous.compact === wanted.compact &&
        previous.focus === wanted.focus
          ? previous
          : wanted,
      );
      return;
    }
    if (!held || release === "wait") return;
    if (release === "now") {
      setHeld(null);
      return;
    }
    const timer = setTimeout(() => setHeld(null), DOCK_HOLD_MS);
    return () => clearTimeout(timer);
  }, [wanted, openedByPlayer, held, release]);
  return wanted ?? held;
}
