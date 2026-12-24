import type { PublicState, Seat } from "../../shared/engine/index.js";
import {
  INNER_HALF,
  isCorner,
  LOT_DEPTH,
  screenTop,
  tileCenter,
  tilePoint,
  tileSide,
  type Vec2,
} from "./board-layout.js";

// Where pawns stand on a space. Whoever is alone stands in the middle of the
// pavement; the others make room for a newcomer and close up behind one that
// leaves, so a space only looks as full as it is.

/** One of the places of a space that `count` pawns share. */
export type PawnPlace = { readonly place: number; readonly count: number };

export const ALONE: PawnPlace = { place: 0, count: 1 };

type Formation = {
  /** Size of the figurines, whose base has a radius of 0.203. */
  readonly scale: number;
  /**
   * Places on a lot: across its print from the middle, then up from the edge
   * nearest the bottom of the screen. On screen a figure rises toward the upper
   * left of the print by about its own height, or toward the upper right on the
   * sides that mirror these places.
   */
  readonly lot: readonly Vec2[];
  /**
   * Places on a corner, from the middle of its free quarter: to the right of
   * the screen, then away from the camera.
   */
  readonly corner: readonly Vec2[];
};

/**
 * From one pawn to eight. Every list runs from left to right on screen, and the
 * pawns take their places in the order of their seats: they keep that order when
 * somebody comes or goes, and never cross. Two neighbours in a list stand far
 * enough apart on screen to be told apart, even one behind the other.
 */
const FORMATIONS: readonly Formation[] = [
  { scale: 0.74, lot: [[0.02, 0.26]], corner: [[0, 0]] },
  {
    scale: 0.74,
    lot: [
      [-0.16, 0.26],
      [0.2, 0.26],
    ],
    corner: [
      [-0.2, 0],
      [0.2, 0],
    ],
  },
  {
    scale: 0.7,
    lot: [
      [-0.24, 0.26],
      [0.05, 0.26],
      [0.34, 0.26],
    ],
    corner: [
      [-0.3, 0],
      [0, 0],
      [0.3, 0],
    ],
  },
  {
    scale: 0.66,
    lot: [
      [-0.12, 0.16],
      [-0.2, 0.41],
      [0.22, 0.16],
      [0.14, 0.41],
    ],
    corner: [
      [-0.33, 0.1],
      [-0.11, -0.13],
      [0.11, 0.13],
      [0.33, -0.1],
    ],
  },
  {
    scale: 0.62,
    lot: [
      [-0.22, 0.15],
      [-0.3, 0.39],
      [0.06, 0.15],
      [-0.02, 0.39],
      [0.34, 0.15],
    ],
    corner: [
      [-0.36, 0],
      [-0.18, -0.18],
      [0, 0.17],
      [0.18, -0.18],
      [0.36, 0],
    ],
  },
  {
    scale: 0.62,
    lot: [
      [-0.22, 0.15],
      [-0.3, 0.39],
      [0.06, 0.15],
      [-0.02, 0.39],
      [0.34, 0.15],
      [0.26, 0.39],
    ],
    corner: [
      [-0.36, 0],
      [-0.21, -0.2],
      [-0.07, 0.2],
      [0.07, -0.2],
      [0.21, 0.2],
      [0.36, 0],
    ],
  },
  {
    scale: 0.58,
    lot: [
      [-0.28, 0.14],
      [-0.06, 0.14],
      [-0.16, 0.38],
      [0.16, 0.14],
      [0.06, 0.38],
      [0.38, 0.14],
      [0.28, 0.38],
    ],
    corner: [
      [-0.354, 0],
      [-0.177, -0.177],
      [-0.177, 0.177],
      [0, 0],
      [0.177, -0.177],
      [0.177, 0.177],
      [0.354, 0],
    ],
  },
  {
    scale: 0.58,
    lot: [
      [-0.28, 0.14],
      [-0.38, 0.38],
      [-0.06, 0.14],
      [-0.16, 0.38],
      [0.16, 0.14],
      [0.06, 0.38],
      [0.38, 0.14],
      [0.28, 0.38],
    ],
    corner: [
      [-0.354, 0],
      [-0.177, -0.177],
      [-0.177, 0.177],
      [0, -0.354],
      [0, 0],
      [0.177, -0.177],
      [0.177, 0.177],
      [0.354, 0],
    ],
  },
];

/** Middle of a corner's pawns, in from its two inner edges. */
const CORNER_INSET = 0.4;
/** Start is only printed, so many pawns spread out over it a little more. */
const START_ROOM = { from: 5, scale: 1.25 } as const;
/**
 * Where a walking pawn goes round the others: over the price of a lot, or in
 * front of them on a corner.
 */
const DETOUR = { lot: 0.69, corner: -0.4 } as const;

const formation = (count: number) =>
  FORMATIONS[Math.min(Math.max(count, 1), FORMATIONS.length) - 1];

/** The more pawns share a space, the smaller they are. */
export function pawnScale(count: number) {
  return formation(count).scale;
}

function lotPoint(index: number, across: number, up: number): Vec2 {
  // Two neighbouring sides mirror each other, as their prints do on screen.
  const along = tileSide(index) < 2 ? -across : across;
  return tilePoint(index, along, screenTop(index) * (up - LOT_DEPTH / 2));
}

function cornerPoint(
  index: number,
  inset: number,
  right: number,
  away: number,
): Vec2 {
  const [x, z] = tileCenter(index);
  const middle = INNER_HALF + inset;
  return [
    Math.sign(x) * middle + (right - away) / Math.SQRT2,
    Math.sign(z) * middle - (right + away) / Math.SQRT2,
  ];
}

/**
 * World x/z of a place: on a lot, the pavement nearest the bottom of the screen,
 * in front of the price; on a corner, the inner quarter, free of the landmark.
 */
export function pawnSpot(index: number, { place, count }: PawnPlace): Vec2 {
  const { lot, corner } = formation(count);
  if (!isCorner(index)) return lotPoint(index, ...lot[place]);
  const room = index === 0 && count >= START_ROOM.from ? START_ROOM.scale : 1;
  const [right, away] = corner[place];
  return cornerPoint(index, CORNER_INSET * room, right * room, away * room);
}

/**
 * Where a walking pawn touches a space it does not stop on: in the middle, or
 * round those who stand there.
 */
export function passingSpot(index: number, occupied: boolean): Vec2 {
  if (!occupied) return pawnSpot(index, ALONE);
  return isCorner(index)
    ? cornerPoint(index, CORNER_INSET, 0, DETOUR.corner)
    : lotPoint(index, FORMATIONS[0].lot[0][0], DETOUR.lot);
}

type Standing = Pick<
  PublicState["players"][number],
  "seat" | "position" | "bankrupt"
>;

/** The place of every pawn still in the match, on the space it stands on. */
export function pawnPlaces(
  players: readonly Standing[],
): ReadonlyMap<Seat, PawnPlace> {
  const spaces = new Map<number, Seat[]>();
  for (const { seat, position, bankrupt } of players) {
    if (bankrupt) continue;
    const seats = spaces.get(position);
    if (seats) seats.push(seat);
    else spaces.set(position, [seat]);
  }
  const places = new Map<Seat, PawnPlace>();
  for (const seats of spaces.values()) {
    seats.sort((a, b) => a - b);
    for (const [place, seat] of seats.entries())
      places.set(seat, { place, count: seats.length });
  }
  return places;
}

/**
 * Whether the word "You" stands over the head of a pawn instead of before its
 * feet: on Start, where no price stands behind it, once somebody waits in front.
 */
export function namedAbove(index: number, { place, count }: PawnPlace) {
  if (index !== 0) return false;
  const [x, z] = pawnSpot(index, { place, count });
  return Array.from({ length: count }, (_, other) =>
    pawnSpot(index, { place: other, count }),
  ).some(
    ([ox, oz]) =>
      // Towards the camera, and close enough to its middle to be covered.
      ox + oz - (x + z) > 0.2 && Math.abs(ox - oz - (x - z)) < 0.6,
  );
}
