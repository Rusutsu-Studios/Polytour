import { useLayoutEffect } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";

/**
 * Tints the whole interface, dialogs included, with the colour of the seat
 * this browser plays. `undefined` leaves the choice to another view.
 */
export function useSeatAccent(seat: Seat | null | undefined) {
  useLayoutEffect(() => {
    if (seat === undefined || seat === null) return;
    const root = document.documentElement;
    root.style.setProperty("--seat", PLAYER_COLORS[seat]);
    return () => {
      root.style.removeProperty("--seat");
    };
  }, [seat]);
}
