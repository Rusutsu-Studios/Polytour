import { useEffect, useRef, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { LINK_LIFETIME } from "../../shared/protocol/index.js";
import type { SeatLink, useRoom } from "../net/room.js";

/** A code this close to its end is replaced: scanning it takes a moment. */
const RENEW_MARGIN_MS = 20_000;

export type LinkPhase =
  | { readonly status: "hidden" | "loading" | "failed" }
  | {
      readonly status: "ready";
      readonly link: SeatLink;
      readonly secondsLeft: number;
    };

/**
 * What there is to show of the code for one player. `known` is the code that
 * was there before this panel, or that has served since: it works only once.
 */
export function linkPhase({
  wanted,
  link,
  seat,
  known,
  receivedAt,
  now,
  failed,
}: {
  wanted: boolean;
  link: SeatLink | null;
  seat: Seat;
  known: string | null;
  /** By this device's own clock, which may not agree with the server's. */
  receivedAt: number;
  now: number;
  failed: boolean;
}): LinkPhase {
  if (!wanted) return { status: "hidden" };
  const left = receivedAt + LINK_LIFETIME - now;
  if (
    link &&
    link.seat === seat &&
    link.key !== known &&
    left > RENEW_MARGIN_MS
  )
    return { status: "ready", link, secondsLeft: Math.ceil(left / 1000) };
  return { status: failed ? "failed" : "loading" };
}

/**
 * Keeps a code that works on screen for as long as `wanted`: the first one, the
 * next one when it gets old, and another when the player asks after a refusal.
 * The room keeps `link` after it has served: `used` says that it has.
 */
export function useSeatLink(
  room: ReturnType<typeof useRoom>,
  seat: Seat,
  wanted: boolean,
) {
  const { link, pendingOp, connection, linkDevice } = room;
  const [known, setKnown] = useState(link?.key ?? null);
  const [received, setReceived] = useState({ key: link?.key, at: Date.now() });
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now);
  if (received.key !== link?.key) {
    const at = Date.now();
    setReceived({ key: link?.key, at });
    setNow(at);
  }
  const online = connection === "online";
  // A place has one code at a time: a page nobody looks at must not take it
  // away from the one that is being scanned.
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const look = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, []);
  const phase = linkPhase({
    wanted,
    link,
    seat,
    known,
    receivedAt: received.at,
    now,
    failed,
  });
  /** One question at a time: sent, on its way, then answered. */
  const asking = useRef<"no" | "sent" | "waiting">("no");
  const askedAfter = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (pendingOp === "link-device") {
      if (asking.current === "sent") asking.current = "waiting";
      return;
    }
    if (asking.current === "waiting" || !online) {
      if (asking.current === "waiting" && phase.status === "loading" && online)
        setFailed(true);
      asking.current = "no";
      return;
    }
    // The answer can come before this component heard of its own question.
    if (asking.current === "sent" && link?.key !== askedAfter.current)
      asking.current = "no";
    if (asking.current === "sent" || pendingOp !== null || !visible) return;
    if (phase.status !== "loading") return;
    asking.current = "sent";
    askedAfter.current = link?.key;
    linkDevice(seat);
  });
  // Another player, or a connection that is back, deserves another try.
  // biome-ignore lint/correctness/useExhaustiveDependencies: these two are the reasons to try again.
  useEffect(() => setFailed(false), [seat, online]);
  const ready = phase.status === "ready";
  useEffect(() => {
    if (!ready) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ready]);
  return {
    phase,
    retry: () => setFailed(false),
    /** The code has just served: the next one has to be another. */
    used: () => setKnown(link?.key ?? null),
  };
}
