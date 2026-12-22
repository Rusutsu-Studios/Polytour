import type { BuildLevel } from "../../shared/board/types.js";
import {
  actionCost,
  getProperty,
  maxBuildLevel,
  type PublicState,
} from "../../shared/engine/index.js";

export type BuildShortfall = {
  /** The next level of the city, which is always the cheapest one. */
  readonly level: BuildLevel;
  readonly cost: number;
  readonly cash: number;
  readonly missing: number;
};

/**
 * A build decision opens on the player's own city whatever their cash. When
 * even the next level is too expensive, this says by how much; null otherwise.
 */
export function buildShortfall(state: PublicState): BuildShortfall | null {
  const pending = state.pending;
  if (pending?.kind !== "build") return null;
  const cash = state.players.find(
    (player) => player.seat === pending.seat,
  )?.cash;
  const next = (getProperty(state, pending.tile)?.level ?? 0) + 1;
  // A level the rules still lock is not a matter of cash: same cap as the engine.
  const cap =
    state.config.hotelPurchaseRule === "staged-hotels"
      ? Math.min(
          pending.maxLevel,
          maxBuildLevel(state, pending.seat, pending.tile, false),
        )
      : pending.maxLevel;
  if (cash === undefined || next > cap) return null;
  const level = next as BuildLevel;
  const cost = actionCost(state, { type: "Build", level });
  return cost > cash ? { level, cost, cash, missing: cost - cash } : null;
}
