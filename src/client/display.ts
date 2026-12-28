/**
 * What this device is for its player:
 * - `board`: the whole game, on a computer or a phone;
 * - `controller`: the answers and the player's own affairs, without a board,
 *   for a phone held in front of a television;
 * - `tv`: the table for people around it, without answers to give.
 */
export type Display = "board" | "controller" | "tv";

const KEY = "polytour.display";

/** Each tab decides for itself: one computer can hold a TV and a player. */
export function readDisplay(): Display {
  try {
    const saved = sessionStorage.getItem(KEY);
    return saved === "controller" || saved === "tv" ? saved : "board";
  } catch {
    return "board";
  }
}
export function saveDisplay(display: Display) {
  try {
    if (display === "board") sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, display);
  } catch {
    // The choice still holds until this page closes.
  }
}

/** The shortest side of the largest phones, in CSS pixels. */
const PHONE_SIDE = 540;
/** A phone in the hand: a finger to point with, and a small screen. */
export function isPhone(): boolean {
  return (
    window.matchMedia("(pointer: coarse)").matches &&
    Math.min(window.screen.width, window.screen.height) <= PHONE_SIDE
  );
}

/**
 * A phone or a tablet. Their camera opens a code in a new tab, in front of the
 * one that already plays: it is not another player.
 */
export const isHandheld = (): boolean =>
  window.matchMedia("(pointer: coarse)").matches;

/** A television's own browser, not a computer plugged into one. */
export const isTelevisionBrowser = (userAgent: string): boolean =>
  /Web0S|NetCast|SMART-?TV|HbbTV|Android TV|GoogleTV|BRAVIA|VIDAA|\bAFT\w/i.test(
    userAgent,
  );
export const onTelevision = (): boolean =>
  isTelevisionBrowser(navigator.userAgent);

/** What an address asks for: a room, how it was reached, a device to add. */
export type Arrival = {
  /** The room of an invitation, as typed or scanned; it may be malformed. */
  room: string | null;
  /** The code was scanned from a television, which shows the board. */
  besideTv: boolean;
  /** The one-time code of a player who adds this device to their place. */
  link: string | null;
  /** `/tv`, the short address to type on a television. */
  tv: boolean;
};
export function readArrival(
  address: Pick<Location, "pathname" | "search" | "hash">,
): Arrival {
  const query = new URLSearchParams(address.search);
  return {
    room: query.get("room")?.trim().toUpperCase() ?? null,
    besideTv: query.has("tv"),
    link: /^#link=([a-f0-9]{32})$/.exec(address.hash)?.[1] ?? null,
    tv: address.pathname === "/tv",
  };
}

/** What a television shows as a QR code: whoever scans it stands beside it. */
export const besideTvUrl = (origin: string, roomCode: string) =>
  `${origin}/?room=${roomCode}&tv`;
export const invitationUrl = (origin: string, roomCode: string) =>
  `${origin}/?room=${roomCode}`;
/**
 * The key stays behind the hash, which a browser never sends: it is in no log
 * and no referrer. It works once, for a few minutes.
 */
export const linkUrl = (origin: string, roomCode: string, key: string) =>
  `${origin}/?room=${roomCode}#link=${key}`;
