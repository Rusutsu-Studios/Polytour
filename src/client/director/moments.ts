import { DECISION_TIMING } from "../../shared/board/index.js";
import type { GameEvent } from "../../shared/engine/index.js";
import { isRead, type ReadEvent } from "../../shared/protocol/read-events.js";

/**
 * The engine reserves this reading time before the next decision. Catch-up
 * never compresses a card below six seconds, nor the shorter notices at all.
 */
export function readingTime(event: ReadEvent, playbackRate: number): number {
  switch (event.type) {
    case "CardDrawn":
      return Math.max(
        DECISION_TIMING.taxAnimation,
        DECISION_TIMING.cardAnimation / playbackRate,
      );
    case "PurchaseUnaffordable":
      return DECISION_TIMING.noticeAnimation;
    case "CardAimed":
    case "SaleConfirmed":
      return DECISION_TIMING.choiceAnimation;
    case "PlayerBankrupt":
      return DECISION_TIMING.bankruptcyAnimation;
    case "SentToIsland":
      return DECISION_TIMING.tripleDoubleAnimation;
    case "MoneyTransferred":
      return DECISION_TIMING.taxAnimation;
  }
}

/**
 * How long everybody has had it in front of them before it can be skipped in
 * front of a television: a double tap never skips what nobody has seen.
 */
export const SEEN_MS = 700;

/**
 * What a phone waits to see on the television before it tells it: the first
 * player, a throw, and whatever is read. Everything else is a walk or money on
 * its way, whose end nobody has to guess.
 */
export const isTold = (event: GameEvent): boolean =>
  event.type === "DiceRolled" ||
  (event.type === "GameCreated" &&
    event.state.config.turnOrderRule === "clockwise") ||
  isRead(event);
