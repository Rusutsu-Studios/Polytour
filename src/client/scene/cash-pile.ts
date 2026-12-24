// The money on the table beside a player, as one fixed ladder of pieces. A pile
// is the longest start of the ladder its player can pay for, so it never shows
// more than they have, pieces never move, and money coming or going only adds
// or removes the last ones. It illustrates; the HUD shows the exact amount.

export type MoneyKind = "coin" | "notes" | "silver" | "gold";

/** What one piece stands for. A bundle is ten notes of 5 000. */
export const MONEY_VALUE: Readonly<Record<MoneyKind, number>> = {
  coin: 1_000,
  notes: 50_000,
  silver: 100_000,
  gold: 500_000,
};

/** Pocket money comes first, so nobody ever swaps it for a bar. */
const POCKET: readonly MoneyKind[] = [
  "coin",
  "coin",
  "coin",
  "notes",
  "coin",
  "coin",
  "notes",
  "silver",
  "coin",
  "notes",
  "silver",
  "notes",
  "silver",
];
const SAVINGS: readonly MoneyKind[] = [
  "gold",
  "silver",
  "notes",
  "gold",
  "silver",
  "notes",
  "gold",
  "silver",
  "gold",
  "gold",
  "gold",
  "gold",
  "gold",
  "gold",
];

type Place = {
  /** Reserve-local: x along the board edge, z away from the default camera. */
  readonly x: number;
  readonly z: number;
  /** Height above the table of the model's origin. */
  readonly y: number;
  readonly turn: number;
};
export type PilePiece = Place & {
  readonly kind: MoneyKind;
  /** The cash that pays for this piece and all those before it. */
  readonly reach: number;
};

/** Bars stand in blocks of this many side by side. */
const BAR_COLUMNS = 3;
export const BAR_COLUMN_PITCH = 0.215;
export const BAR_LAYER_PITCH = 0.106;

/**
 * Where the piece number `index` of its kind lies: coins in front, then silver,
 * then gold, whose block stacks highest.
 */
function place(kind: MoneyKind, index: number): Place {
  switch (kind) {
    case "notes": {
      const layer = Math.floor(index / 2);
      return {
        x: 0,
        z: ((index % 2) - 0.5) * 0.56,
        y: 0.065 + layer * 0.135,
        turn: layer % 2 ? 0.05 : -0.02,
      };
    }
    case "coin": {
      const stack = Math.floor(index / 3);
      // Coins in a stack never line up exactly.
      const slip = ((index * 5) % 3) - 1;
      return {
        x: 0.64 + stack * 0.28 + slip * 0.012,
        z: -0.46 - stack * 0.08 - slip * 0.01,
        y: 0.03 + (index % 3) * 0.045,
        turn: slip * 0.25,
      };
    }
    case "silver":
    case "gold": {
      const layer = Math.floor(index / BAR_COLUMNS);
      return {
        x: 0.96 + (index % BAR_COLUMNS) * BAR_COLUMN_PITCH,
        z: kind === "gold" ? 0.38 : -0.14,
        y: 0.005 + layer * BAR_LAYER_PITCH,
        turn: layer % 2 ? 0.03 : -0.03,
      };
    }
    default: {
      const missing: never = kind;
      throw new Error(`Unknown money ${missing}`);
    }
  }
}

function buildPile() {
  const counts = noMoney();
  let reach = 0;
  return [...POCKET, ...SAVINGS].map((kind): PilePiece => {
    reach += MONEY_VALUE[kind];
    return { kind, reach, ...place(kind, counts[kind]++) };
  });
}

function noMoney(): Record<MoneyKind, number> {
  return { coin: 0, notes: 0, silver: 0, gold: 0 };
}

export const PILE: readonly PilePiece[] = buildPile();

/** How many pieces of the ladder this much cash puts on the table. */
export function pileSize(cash: number) {
  if (cash <= 0) return 0;
  let size = 0;
  while (size < PILE.length && PILE[size].reach <= cash) size++;
  // Whoever still has something never looks broke.
  return Math.max(1, size);
}

function countKinds(size: number): Readonly<Record<MoneyKind, number>> {
  const counts = noMoney();
  for (let index = 0; index < size; index++) counts[PILE[index].kind]++;
  return counts;
}

export function pileCounts(cash: number) {
  return countKinds(pileSize(cash));
}

/** Pieces of each kind in a full pile. */
export const PILE_CAPACITY = countKinds(PILE.length);

/**
 * How much of a piece shows, from 0 to 1, while a pile of `before` pieces turns
 * into one of `after`. Spent pieces leave as the money flight starts, the last
 * of the ladder first; earned ones land in ladder order as it arrives.
 */
export function pieceShown(
  index: number,
  before: number,
  after: number,
  progress: number,
) {
  const kept = Math.min(before, after);
  const moving = Math.abs(after - before);
  if (index < kept) return 1;
  if (index >= kept + moving) return 0;
  // Each piece takes a fifth of the flight, and the last one starts a fifth
  // after the first.
  const order = after > before ? index - kept : kept + moving - 1 - index;
  const step = progress * 5 - (moving > 1 ? order / (moving - 1) : 0);
  return after > before ? unit(step - 3) : 1 - unit(step);
}

function unit(value: number) {
  return Math.min(1, Math.max(0, value));
}
