import type { GameEvent, Seat } from "../../shared/engine/index.js";
import type { AnimationContext } from "../director/director.js";

/** A tax has a moment of its own, with its amount on a tag. */
export const isTax = (event: GameEvent) =>
  event.type === "MoneyTransferred" && event.reason === "Tax";

/** The displays that count while `event` is played, and where they stop. */
export function countedCash(
  event: GameEvent,
  {
    previous,
    next,
    salary,
  }: Pick<AnimationContext, "previous" | "next" | "salary">,
): ReadonlyMap<Seat, number> {
  const cash = new Map<Seat, number>();
  // A salary is paid when the pawn crosses Start, not when it sets off, and a
  // ruined player's display is the least of the news.
  if (salary || event.type === "PlayerBankrupt" || isTax(event)) return cash;
  for (const player of next.players) {
    const before = previous?.players.find((each) => each.seat === player.seat);
    if (before && before.cash !== player.cash)
      cash.set(player.seat, player.cash);
  }
  return cash;
}
