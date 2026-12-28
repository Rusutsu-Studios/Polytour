import type {
  LobbyState,
  RoomCredentials,
} from "../../shared/protocol/index.js";
import { z } from "../../shared/protocol/zod.js";
import { RoomCredentialsSchema, roomStatus } from "./room-response.js";

/**
 * The seats played from this browser, so that a player who closed their tab can
 * come back. A tab still plays the seat of its own session storage: this list
 * only serves the home screen, which offers a seat that no tab has open. It
 * holds the seats' tokens, so it is short, has an end date and is never logged.
 */
const SEATS_KEY = "polytour-seats-v1";
/** As long as a room keeps a paused match without players. */
const KEPT_MS = 7 * 86_400_000;
/** Every place of a table, when one browser plays them all. */
const MAX_SEATS = 8;

const SavedSeatSchema = RoomCredentialsSchema.extend({
  /** The player's public name in that room. */
  name: z.string().max(24),
  /** When this browser forgets the seat. */
  until: z.number(),
  /** Played in front of a television, without a board. */
  controller: z.literal(true).optional(),
});
type SavedSeat = z.infer<typeof SavedSeatSchema>;

/** A seat to come back to, in a room that still exists. */
export type SeatOffer = {
  readonly credentials: RoomCredentials;
  readonly name: string;
  readonly status: LobbyState["status"];
  /** The phone was a controller, and is one again. */
  readonly controller: boolean;
};

/**
 * Only the browser's locks tell which seats are open in another tab. Without
 * them (an address that is not secure), no seat is kept.
 */
const tabsAreKnown = () =>
  typeof navigator !== "undefined" && navigator.locks !== undefined;

/** The seats still worth keeping, the last one played first. */
function savedSeats(now = Date.now()): SavedSeat[] {
  try {
    const raw = localStorage.getItem(SEATS_KEY);
    if (raw === null) return [];
    const parsed = z
      .array(SavedSeatSchema)
      .safeParse(JSON.parse(raw) as unknown);
    const kept = (parsed.success ? parsed.data : []).filter(
      ({ until }) => until > now && until <= now + KEPT_MS,
    );
    if (!parsed.success || kept.length < parsed.data.length) save(kept);
    return kept;
  } catch {
    return [];
  }
}

function save(seats: readonly SavedSeat[]) {
  try {
    if (seats.length) localStorage.setItem(SEATS_KEY, JSON.stringify(seats));
    else localStorage.removeItem(SEATS_KEY);
  } catch {
    // The tab keeps its own seat when browser storage is unavailable.
  }
}

/** The room just welcomed this player into a seat. */
export function rememberSeat(credentials: RoomCredentials, name: string) {
  if (!tabsAreKnown()) return;
  const { roomCode, seat, token } = credentials;
  const seats = savedSeats();
  const known = seats.find((saved) => saved.token === token);
  save(
    [
      {
        roomCode,
        seat,
        token,
        name,
        until: Date.now() + KEPT_MS,
        ...(known?.controller ? { controller: true as const } : {}),
      },
      ...seats.filter((saved) => saved !== known),
    ].slice(0, MAX_SEATS),
  );
}

/** Whoever comes back to this seat finds what they had in their hands. */
export function noteController(token: string, controller: boolean) {
  const seats = savedSeats();
  const known = seats.find((saved) => saved.token === token);
  if (!known || (known.controller === true) === controller) return;
  save(
    seats.map(({ controller: _before, ...saved }) =>
      saved.token === token && controller
        ? { ...saved, controller: true as const }
        : saved,
    ),
  );
}

/**
 * The tab closes, or its player quits a running match: a seat that is still
 * theirs is kept from now on.
 */
export function renewSeat(token: string) {
  const saved = savedSeats().find((entry) => entry.token === token);
  if (saved) rememberSeat(saved, saved.name);
}

/** This seat is lost, or its player does not want it any more. */
export function forgetSeat(token: string) {
  const seats = savedSeats();
  const others = seats.filter((saved) => saved.token !== token);
  if (others.length < seats.length) save(others);
}

/** Other tabs of the browser can read the names of locks: not the token's. */
async function lockName(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  const hex = Array.from(new Uint8Array(digest, 0, 8), (byte) =>
    byte.toString(16).padStart(2, "0"),
  );
  return `polytour-seat-${hex.join("")}`;
}

/**
 * Tells the other tabs that this one has the seat open, until the returned
 * function is called or the tab closes, even by a crash. A copy of the tab waits
 * behind it, so the seat stays taken as long as either is open.
 */
export function holdSeat(token: string): () => void {
  if (!tabsAreKnown()) return () => {};
  const waiting = new AbortController();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  lockName(token)
    .then((name) =>
      navigator.locks.request(name, { signal: waiting.signal }, () => held),
    )
    .catch(() => {
      // Given up before its turn came.
    });
  return () => {
    waiting.abort();
    release();
  };
}

/** Whether a tab has this seat open. When nothing can tell, it might. */
export async function seatIsOpen(token: string): Promise<boolean> {
  if (!tabsAreKnown()) return true;
  try {
    const name = await lockName(token);
    const { held = [] } = await navigator.locks.query();
    return held.some((lock) => lock.name === name);
  } catch {
    return true;
  }
}

/** Calls back once no tab has this seat open any more. */
async function whenSeatCloses(
  token: string,
  signal: AbortSignal,
  closed: () => void,
) {
  try {
    const name = await lockName(token);
    await navigator.locks.request(name, { mode: "shared", signal }, () => {});
  } catch {
    return;
  }
  if (!signal.aborted) closed();
}

/**
 * The last seat to come back to, in one room or in any: no tab has it open, and
 * the server says that its room still exists. `closed` is called when a tab
 * closes one of the seats passed over, until `signal` aborts.
 *
 * On a phone or a tablet, scanning the code of a room again opens a tab in front of the one
 * that plays there, which stays asleep behind it: with `overTabs`, that seat is
 * offered too.
 */
export async function findSeatOffer(
  roomCode: string | null,
  signal: AbortSignal,
  closed: () => void,
  overTabs = false,
): Promise<SeatOffer | null> {
  if (!tabsAreKnown()) return null;
  for (const saved of savedSeats()) {
    const { name, until: _until, controller = false, ...credentials } = saved;
    if (roomCode !== null && credentials.roomCode !== roomCode) continue;
    if (!overTabs && (await seatIsOpen(credentials.token))) {
      void whenSeatCloses(credentials.token, signal, closed);
      continue;
    }
    if (signal.aborted) return null;
    const status = await roomStatus(credentials.roomCode);
    if (status === "gone") forgetSeat(credentials.token);
    else if (status !== null) return { credentials, name, status, controller };
  }
  return null;
}

/**
 * The seat of a player who types the code of a room they already play in, under
 * the same name. Asking for a new place there would leave theirs empty.
 */
export async function ownSeat(
  roomCode: string,
  name: string,
  overTabs = false,
): Promise<RoomCredentials | null> {
  if (!tabsAreKnown()) return null;
  for (const saved of savedSeats()) {
    const { name: known, until: _until, controller: _, ...credentials } = saved;
    if (credentials.roomCode !== roomCode || known !== name) continue;
    if (overTabs || !(await seatIsOpen(credentials.token))) return credentials;
  }
  return null;
}

/** Calls back when another tab changed what this browser keeps. */
export function watchSavedSeats(changed: () => void): () => void {
  const listen = (event: StorageEvent) => {
    if (event.key === SEATS_KEY || event.key === null) changed();
  };
  window.addEventListener("storage", listen);
  return () => window.removeEventListener("storage", listen);
}
