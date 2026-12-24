import type { Seat } from "./seats.js";

/** The pieces a player can choose. Purely cosmetic: no rule reads them. */
export const PAWNS = [
  "car",
  "balloon",
  "duck",
  "top-hat",
  "ship",
  "train",
  "cat",
  "scooter",
  "dog",
  "globe",
  "suitcase",
  "dino",
] as const;
export type PawnId = (typeof PAWNS)[number];

/** Until someone chooses, each place has its own piece. */
export const DEFAULT_PAWNS: Readonly<Record<Seat, PawnId>> = {
  0: "car",
  1: "balloon",
  2: "duck",
  3: "top-hat",
  4: "ship",
  5: "train",
  6: "cat",
  7: "scooter",
};

/**
 * What stands in for a figurine that is gone, in rooms saved with one. The six
 * others kept their name. No two share a piece: a saved table stays all different.
 */
const REPLACED: ReadonlyMap<string, PawnId> = new Map([
  ["cap", "scooter"],
  ["beanie", "suitcase"],
  ["wizard", "balloon"],
  ["rocket", "train"],
  ["robot", "globe"],
  ["boat", "ship"],
]);

/** The piece a room saved, whichever version of the game wrote it. */
export function savedPawn(saved: string): PawnId | undefined {
  return PAWNS.find((pawn) => pawn === saved) ?? REPLACED.get(saved);
}

export type PawnHolder = {
  readonly seat: Seat;
  readonly control: "human" | "bot";
  readonly pawn?: PawnId | null;
};

/**
 * One different piece per player. People keep the one they chose, then
 * people who have not chosen get their place's own, and bots take what is
 * left: there are always more pieces than places.
 */
export function assignPawns(
  holders: readonly PawnHolder[],
): ReadonlyMap<Seat, PawnId> {
  const rank = (holder: PawnHolder) =>
    (holder.control === "human" ? 0 : 2) + (holder.pawn ? 0 : 1);
  const assigned = new Map<Seat, PawnId>();
  const taken = new Set<PawnId>();
  for (const holder of [...holders].sort(
    (left, right) => rank(left) - rank(right) || left.seat - right.seat,
  )) {
    const wishes = [holder.pawn, DEFAULT_PAWNS[holder.seat], ...PAWNS];
    const pawn = wishes.find((wish) => wish && !taken.has(wish));
    if (!pawn) throw new RangeError("More players than pieces");
    assigned.set(holder.seat, pawn);
    taken.add(pawn);
  }
  return assigned;
}
