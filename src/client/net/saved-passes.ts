import { z } from "../../shared/protocol/zod.js";

/**
 * What this browser holds in a room without a seat: a place in line, or a
 * television. A tab keeps its own in session storage; these copies outlive it.
 * - `waiting`: a phone that then scans the code of its player's own seat gives
 *   its place in line back, or it would sit down twice in the next lobby;
 * - `screen`: a television that lost power shows its room again, even one that
 *   was locked in the meantime.
 * They hold tokens: one of each at most, and they are never logged.
 */
const KEYS = {
  waiting: "polytour-waiting-v1",
  screen: "polytour-screen-v1",
} as const;
type Kind = keyof typeof KEYS;

const PassSchema = z.object({ roomCode: z.string(), token: z.string().min(1) });
type Pass = z.infer<typeof PassSchema>;

function read(kind: Kind): Pass | null {
  try {
    const raw = localStorage.getItem(KEYS[kind]);
    return raw === null
      ? null
      : (PassSchema.safeParse(JSON.parse(raw) as unknown).data ?? null);
  } catch {
    return null;
  }
}

export function rememberPass(kind: Kind, { roomCode, token }: Pass) {
  try {
    localStorage.setItem(KEYS[kind], JSON.stringify({ roomCode, token }));
  } catch {
    // Neither is needed to go on.
  }
}

/** The token this browser holds in that room, if it has one of this kind. */
export function savedPass(kind: Kind, roomCode: string): string | undefined {
  const pass = read(kind);
  return pass?.roomCode === roomCode ? pass.token : undefined;
}

/** This token opens nothing any more, or opens a seat from now on. */
export function forgetPass(token: string) {
  for (const kind of ["waiting", "screen"] as const)
    if (read(kind)?.token === token)
      try {
        localStorage.removeItem(KEYS[kind]);
      } catch {
        // It is only useless.
      }
}
