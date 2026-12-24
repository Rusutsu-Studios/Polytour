import {
  type BoardRule,
  getBoard,
  type Tile,
} from "../../shared/board/index.js";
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

/**
 * What a player pays because of the space they stand on goes to that space. The
 * other reasons are Chance cards, settled with the bank.
 */
const PAID_AT = new Map<string, Tile["kind"]>([
  ["Island release", "island"],
  ["Championship", "championship"],
  ["World Tour", "world-tour"],
  ["Tax", "tax"],
]);

export function cashTransfer(
  event: GameEvent,
  rule: BoardRule,
): CashTransfer | null {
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
    case "MoneyTransferred": {
      const kind = PAID_AT.get(event.reason);
      const place = kind && getBoard(rule).find((tile) => tile.kind === kind);
      return {
        from: event.from,
        to: event.to,
        amount: event.amount,
        ...(place && { tile: place.index }),
      };
    }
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
