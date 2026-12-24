import {
  type Action,
  type PublicState,
  propertyRefund,
} from "../../shared/engine/index.js";

export type SaleAction = Extract<Action, { type: "Sell" | "SellMany" }>;

/** Older matches close a sale once the debt is covered: one property at a time. */
export function sellsTogether(state: PublicState): boolean {
  return state.config.sellBeyondDebt === true;
}

/**
 * The selection after a click on a property for sale. A second click removes
 * it; the last entry is always the most recent choice still standing.
 */
export function toggleSale(
  chosen: readonly number[],
  tile: number,
  together: boolean,
): readonly number[] {
  if (!together) return [tile];
  return chosen.includes(tile)
    ? chosen.filter((other) => other !== tile)
    : [...chosen, tile];
}

/** What confirming the selection sends: nothing, one sale or one group. */
export function saleAction(tiles: readonly number[]): SaleAction | undefined {
  if (tiles.length === 0) return undefined;
  return tiles.length === 1
    ? { type: "Sell", tile: tiles[0] }
    : { type: "SellMany", tiles };
}

export function saleRefund(
  state: PublicState,
  tiles: readonly number[],
): number {
  return tiles.reduce((sum, tile) => sum + propertyRefund(state, tile), 0);
}
