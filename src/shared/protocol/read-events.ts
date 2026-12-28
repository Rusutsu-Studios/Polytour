import { DECISION_TIMING } from "../board/index.js";
import type { GameEvent } from "../engine/index.js";

type TaxPayment = Extract<GameEvent, { type: "MoneyTransferred" }>;
/**
 * What is read before the match goes on: a card, a note, an announcement. It is
 * what a player may pass on; a throw, a walk and the opening wheel are the show.
 */
export type ReadEvent =
  | Extract<
      GameEvent,
      {
        type:
          | "CardDrawn"
          | "PurchaseUnaffordable"
          | "PlayerBankrupt"
          | "SentToIsland"
          | "CardAimed"
          | "SaleConfirmed";
      }
    >
  | TaxPayment;

export function isRead(event: GameEvent): event is ReadEvent {
  switch (event.type) {
    case "CardDrawn":
    case "PurchaseUnaffordable":
    case "PlayerBankrupt":
    case "CardAimed":
    case "SaleConfirmed":
      return true;
    case "SentToIsland":
      return event.reason === "triple-double";
    case "MoneyTransferred":
      return event.reason === "Tax" && event.from !== null;
    default:
      return false;
  }
}

/** What still plays of this event once it has been read, at the normal rate. */
export const afterReading = (event: GameEvent): number =>
  event.type === "SentToIsland" ? DECISION_TIMING.islandAnimation : 0;
