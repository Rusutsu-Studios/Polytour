import { createContext, useContext } from "react";
import { DEFAULT_PAWNS, type PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";

/** Everyone's figurine at this table, for any portrait drawn inside it. */
export const SeatPawns =
  createContext<Readonly<Record<Seat, PawnId>>>(DEFAULT_PAWNS);

export function useSeatPawns() {
  return useContext(SeatPawns);
}
