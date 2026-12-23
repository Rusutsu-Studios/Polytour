/**
 * How many stored changes people get at once, and how often one more comes
 * back. A busy lobby stays far below: a leader who fills eight places, sets
 * every bot and the rules makes about thirty changes. Moves of the match are
 * not counted.
 */
export const CHANGE_LIMITS = {
  /** One device, whoever plays on it: places, levels, figurines, rules. */
  device: { burst: 40, every: 3_000 },
  /** Everyone in the room together. */
  room: { burst: 90, every: 1_000 },
  /** Pauses of someone who plays alone and needs nobody's agreement. */
  soloPause: { burst: 20, every: 10_000 },
} as const;

/**
 * When each allowance will be whole again. The room stores it with the change
 * it pays for, so neither a new connection nor a sleep of the room refills it.
 */
export type Allowances = Readonly<Record<string, number>>;

function spend(
  saved: Allowances | null,
  now: number,
  costs: readonly {
    key: string;
    limit: { burst: number; every: number };
    /** Counts, but never refuses. */
    always?: boolean;
  }[],
): Allowances | null {
  const next: Record<string, number> = {};
  for (const [key, whole] of Object.entries(saved ?? {}))
    if (whole > now) next[key] = whole;
  for (const { key, limit, always } of costs) {
    const whole = (next[key] ?? now) + limit.every;
    const latest = now + limit.burst * limit.every;
    if (whole > latest && !always) return null;
    next[key] = Math.min(whole, latest);
  }
  return next;
}

/**
 * The allowances after one more change to the room, or null when it has to
 * wait. The others can never use up what the leader needs to run the room.
 */
export function allowChange(
  saved: Allowances | null,
  device: string,
  leads: boolean,
  now: number,
): Allowances | null {
  return spend(saved, now, [
    { key: `device:${device}`, limit: CHANGE_LIMITS.device },
    { key: "room", limit: CHANGE_LIMITS.room, always: leads },
  ]);
}

export function allowSoloPause(
  saved: Allowances | null,
  now: number,
): Allowances | null {
  return spend(saved, now, [
    { key: "solo-pause", limit: CHANGE_LIMITS.soloPause },
  ]);
}
