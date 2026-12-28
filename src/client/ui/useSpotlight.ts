import { useEffect, useMemo, useState } from "react";
import type { PublicState, Seat } from "../../shared/engine/index.js";

/** Whose spaces stand out on the board, and which ones they are. */
export type Spotlight = {
  readonly seat: Seat;
  readonly tiles: readonly number[];
};

/**
 * The spaces of one player, shown from the house of their panel: for as long as
 * the pointer or the keyboard stays on it, or until it is pressed again.
 */
export function useSpotlight(
  game: PublicState,
  /** Who chooses a space on the board, or its winners at the end of the match. */
  shown: Seat | "end" | null,
) {
  const [hovered, setHovered] = useState<Seat | null>(null);
  const [pinned, setPinned] = useState<Seat | null>(null);
  const tilesOf = (seat: Seat | null) =>
    game.players.find((player) => player.seat === seat)?.properties ?? [];
  // The house of a player who owns nothing is not a button any more: it cannot
  // say that the pointer has left it.
  if (hovered !== null && !tilesOf(hovered).length) setHovered(null);
  if (pinned !== null && !tilesOf(pinned).length) setPinned(null);
  const seat = hovered ?? pinned;
  const tiles = tilesOf(seat);
  const spotlight = useMemo<Spotlight | null>(
    () => (seat !== null && tiles.length ? { seat, tiles } : null),
    [seat, tiles],
  );
  // A choice on the board, or the end of the match, needs its own colours back.
  useEffect(() => {
    if (shown !== null) setPinned(null);
  }, [shown]);
  useEffect(() => {
    const clear = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setHovered(null);
      setPinned(null);
    };
    window.addEventListener("keydown", clear);
    return () => window.removeEventListener("keydown", clear);
  }, []);
  return {
    spotlight,
    pinned,
    hover: (next: Seat, inside: boolean) =>
      setHovered((current) =>
        inside ? next : current === next ? null : current,
      ),
    pin: (next: Seat) =>
      setPinned((current) => (current === next ? null : next)),
  };
}
