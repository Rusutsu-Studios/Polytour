import { useEffect, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { director } from "../director/director.js";
import { countedCash, isTax } from "./counted-cash.js";

export type MoneyMoves = {
  /** What a player's display counts towards during the event being played. */
  readonly cash: ReadonlyMap<Seat, number>;
  readonly playbackRate: number;
  /** This event shows its amount elsewhere, so the medallions stay quiet. */
  readonly quiet: boolean;
};
/** A view that was just restored has no news. */
const STILL: MoneyMoves = { cash: new Map(), playbackRate: 1, quiet: true };

/**
 * The money moves with its event instead of after it: the displays count while
 * the bills fly, and are done before the next decision or moment opens.
 */
export function useMoneyMoves(): MoneyMoves {
  const [moves, setMoves] = useState(STILL);
  useEffect(() => {
    const rest = () => setMoves(STILL);
    return director.registerPresenter({
      animate(event, context) {
        setMoves({
          cash: countedCash(event, context),
          playbackRate: context.playbackRate,
          quiet: isTax(event),
        });
        return Promise.resolve();
      },
      cancel: rest,
      snap: rest,
    });
  }, []);
  return moves;
}
