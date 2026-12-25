/**
 * Rooms one internet connection can create at once, and how often one more comes
 * back. Everyone at a LAN party shares the connection: 100 rooms seat 800 players,
 * and playing again in a room creates none. Only somebody who spams meets this.
 */
export const ROOM_CREATION_LIMIT = { burst: 100, every: 60_000 } as const;

/** Where a Matchmaker stores when the allowance of its connection is whole again. */
export const ROOM_ADMISSION_KEY = "rooms-whole-at";

export type RoomAdmission =
  | { success: true }
  /** In seconds. */
  | { success: false; retryAfter: number };

/** Calculates without storing: a refusal has nothing to write. */
export function nextRoomAdmission(
  saved: number | undefined,
  now: number,
): { success: true; whole: number } | { success: false; retryAfter: number } {
  const { burst, every } = ROOM_CREATION_LIMIT;
  const whole = Math.max(saved ?? now, now) + every;
  const wait = whole - (now + burst * every);
  return wait > 0
    ? { success: false, retryAfter: Math.ceil(wait / 1_000) }
    : { success: true, whole };
}

/**
 * The internet connection a request comes from: an IPv4 address, or the /64 network
 * of an IPv6 one, whose devices pick their own addresses in it. Cloudflare sets this
 * header itself, so a caller cannot choose it. Null on the computer that serves the
 * game, in development and browser tests, where nothing is counted.
 */
export function connectionOf(headers: Headers): string | null {
  const address = headers.get("CF-Connecting-IP");
  if (!address || address.startsWith("127.")) return null;
  if (!address.includes(":")) return address;
  const [start, end] = address.split("::");
  const before = start ? start.split(":") : [];
  const after = end ? end.split(":") : [];
  const zeros =
    end === undefined ? 0 : Math.max(0, 8 - before.length - after.length);
  const network = [...before, ...Array<string>(zeros).fill("0"), ...after]
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
  return network === "0:0:0:0" ? null : `${network}::/64`;
}

/** Names the counters of a connection without writing its address anywhere. */
export async function connectionKey(connection: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(connection),
  );
  const hex = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `rooms-from:${hex}`;
}
