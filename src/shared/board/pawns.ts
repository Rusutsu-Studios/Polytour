import type { Seat } from "./seats.js";

/** The figurines a player can choose. Purely cosmetic: no rule reads them. */
export const PAWNS = [
  "cap",
  "beanie",
  "wizard",
  "top-hat",
  "dog",
  "car",
  "cat",
  "rocket",
  "duck",
  "robot",
  "boat",
  "dino",
] as const;
export type PawnId = (typeof PAWNS)[number];

/** Until someone chooses, each place has its own figurine. */
export const DEFAULT_PAWNS: Readonly<Record<Seat, PawnId>> = {
  0: "cap",
  1: "beanie",
  2: "wizard",
  3: "top-hat",
  4: "dog",
  5: "car",
  6: "cat",
  7: "rocket",
};

export type PawnHolder = {
  readonly seat: Seat;
  readonly control: "human" | "bot";
  readonly pawn?: PawnId | null;
};

/**
 * One different figurine per player. People keep the one they chose, then
 * people who have not chosen get their place's own, and bots take what is
 * left: there are always more figurines than places.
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
    if (!pawn) throw new RangeError("More players than figurines");
    assigned.set(holder.seat, pawn);
    taken.add(pawn);
  }
  return assigned;
}
