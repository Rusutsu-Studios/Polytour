import { useCallback, useEffect, useRef, useState } from "react";
import {
  findSeatOffer,
  forgetSeat,
  type SeatOffer,
  seatIsOpen,
  watchSavedSeats,
} from "./saved-seats.js";

/**
 * The seat the home screen offers to come back to, or null. It follows the other
 * tabs: a seat they open is withdrawn, one they close is offered.
 */
export function useSeatOffer(
  /** False inside a room, where there is nothing to offer. */
  away: boolean,
  /** The only room to look in, for someone who followed its invitation. */
  roomCode: string | null,
  /** A seat open in another tab is offered too: see `findSeatOffer`. */
  overTabs = false,
) {
  const [offer, setOffer] = useState<SeatOffer | null>(null);
  const lookAgain = useRef(() => {});
  useEffect(() => {
    if (!away) return;
    let search = new AbortController();
    async function look() {
      search.abort();
      search = new AbortController();
      const { signal } = search;
      const found = await findSeatOffer(
        roomCode,
        signal,
        () => void look(),
        overTabs,
      );
      if (!signal.aborted) setOffer(found);
    }
    // A server that did not answer may do so when the player comes back.
    const seen = () => {
      if (!document.hidden) void look();
    };
    lookAgain.current = () => void look();
    void look();
    const unwatch = watchSavedSeats(() => void look());
    document.addEventListener("visibilitychange", seen);
    return () => {
      search.abort();
      unwatch();
      document.removeEventListener("visibilitychange", seen);
      setOffer(null);
    };
  }, [away, roomCode, overTabs]);
  /** The offered seat, unless another tab opened it in the meantime. */
  const accept = useCallback(async () => {
    if (!offer) return null;
    if (overTabs || !(await seatIsOpen(offer.credentials.token)))
      return offer.credentials;
    lookAgain.current();
    return null;
  }, [offer, overTabs]);
  /** The player does not want that seat any more: the one before it may come. */
  const decline = useCallback(() => {
    if (offer) forgetSeat(offer.credentials.token);
    lookAgain.current();
  }, [offer]);
  return { offer, accept, decline };
}
