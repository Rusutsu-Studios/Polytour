import type { GameEvent, Seat } from "../../shared/engine/index.js";

/**
 * Who pays whom. `null` is the bank, unless `tile` is set: the money then moves
 * between a player and that space, not through the bank.
 */
export type CashTransfer = {
  from: Seat | null;
  to: Seat | null;
  amount: number;
  tile?: number;
};

/** The airport, on every board. */
const WORLD_TOUR_TILE = 24;

export function cashTransfer(event: GameEvent): CashTransfer | null {
  switch (event.type) {
    case "SalaryPaid":
      return { from: null, to: event.seat, amount: event.amount };
    case "PropertySold":
      return {
        from: null,
        to: event.seat,
        amount: event.amount,
        tile: event.tile,
      };
    case "RentPaid":
      return {
        from: event.seat,
        to: event.owner,
        tile: event.tile,
        amount: event.amount,
      };
    case "MoneyTransferred":
      return {
        from: event.from,
        to: event.to,
        amount: event.amount,
        // The ticket is bought at the airport.
        ...(event.reason === "World Tour" && { tile: WORLD_TOUR_TILE }),
      };
    case "BoughtOut":
      return {
        from: event.seat,
        to: event.previousOwner,
        tile: event.tile,
        amount: event.amount,
      };
    case "PropertyBought":
    case "PropertyUpgraded":
      return {
        from: event.seat,
        to: null,
        amount: event.amount,
        tile: event.tile,
      };
    default:
      return null;
  }
}
