import { ECONOMY } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";

// Board geometry in world units, shared by the scene and its tests.
//
// The board keeps the classic property-game proportions: four large corner
// squares and seven narrower lots on each side. Start is the corner nearest
// the camera and play runs clockwise on screen, so a pawn leaving Start walks
// to the left, exactly like a printed board whose start square is bottom-right.
// Rendering never changes a tile index; it only decides where that index sits.

export type Vec2 = readonly [number, number];
export type Vec3 = readonly [number, number, number];

export const LOT_WIDTH = 1;
export const LOT_DEPTH = 1.55;
export const LOTS_PER_SIDE = 7;
/** Half the side of the whole board square. */
export const BOARD_HALF = LOT_DEPTH + (LOTS_PER_SIDE / 2) * LOT_WIDTH;
/** Half the side of the square enclosed by the lots. */
export const INNER_HALF = BOARD_HALF - LOT_DEPTH;
export const ROAD_WIDTH = 0.62;
export const LAWN_HALF = INNER_HALF - ROAD_WIDTH;
// A lot is printed in two parts, like the reference boards: the city ground
// at the screen-top end, with its buildings and name, and the price strip at
// the screen-bottom end.
/** The plot at the screen-top end of the city ground where buildings stand. */
export const BUILDING_BAND = 0.56;
/** The strip at the screen-bottom end of each lot with its price or rent. */
export const PRICE_BAND = 0.56;
export const LOT_GAP = 0.045;

export const BOARD_BOTTOM = -0.14;
export const BOARD_TOP = 0.24;
export const ROAD_TOP = 0.252;
export const LAWN_TOP = 0.258;
export const LOT_TOP = 0.3;
export const GROUND_Y = -0.3;

/** Direction from the board center to the orthographic camera. */
export const CAMERA_OFFSET: Vec3 = [16, 16, 16];

type SideFrame = {
  /** Direction of play along this side. */
  readonly along: Vec2;
  /** Unit vector from this side toward the board center. */
  readonly inward: Vec2;
  /** Y rotation mapping lot-local +x to `along` and +z to `inward`. */
  readonly rotation: number;
  /** The two sides nearest the camera. Their screen-top end faces the center. */
  readonly front: boolean;
};

// Side 0 runs from Start (front corner) to the island (left corner), side 1 up
// to the championship (back corner), side 2 to the world tour (right corner)
// and side 3 back down to Start.
const SIDES: readonly SideFrame[] = [
  { along: [-1, 0], inward: [0, -1], rotation: Math.PI, front: true },
  { along: [0, -1], inward: [1, 0], rotation: Math.PI / 2, front: false },
  { along: [1, 0], inward: [0, 1], rotation: 0, front: false },
  { along: [0, 1], inward: [-1, 0], rotation: -Math.PI / 2, front: true },
];

export function tileSide(index: number): 0 | 1 | 2 | 3 {
  return (Math.floor(index / 8) % 4) as 0 | 1 | 2 | 3;
}

export function sideFrame(side: number): SideFrame {
  return SIDES[side];
}

export function isCorner(index: number) {
  return index % 8 === 0;
}

/** [extent along play, extent toward the center] of a tile. */
export function tileSize(index: number): Vec2 {
  return isCorner(index) ? [LOT_DEPTH, LOT_DEPTH] : [LOT_WIDTH, LOT_DEPTH];
}

function fromSide(side: number, u: number, v: number): Vec2 {
  // u runs along play from the middle of the side; v is the distance outward
  // from the board center.
  const { along, inward } = SIDES[side];
  return [along[0] * u - inward[0] * v, along[1] * u - inward[1] * v];
}

export function tileCenter(index: number): Vec2 {
  const step = index % 8;
  const outward = BOARD_HALF - LOT_DEPTH / 2;
  return fromSide(
    tileSide(index),
    step === 0 ? -outward : (step - 4) * LOT_WIDTH,
    outward,
  );
}

/**
 * Center of the bank printed on Start, as fractions of its texture (x to the
 * right, y down). Start's printed face is unrotated, so texture right is world
 * +x and texture down is world +z there.
 */
export const START_BANK_PRINT: Vec2 = [0.74, 0.27];

/** World x/z of the bank printed on Start, where bank money flies. */
export function startBankPoint(): Vec2 {
  const [x, z] = tileCenter(0);
  return [
    x + (START_BANK_PRINT[0] - 0.5) * LOT_DEPTH,
    z + (START_BANK_PRINT[1] - 0.5) * LOT_DEPTH,
  ];
}

/** Tile-local coordinates (x along play, z toward the center) to world x/z. */
export function tilePoint(index: number, localX: number, localZ: number): Vec2 {
  const [x, z] = tileCenter(index);
  const { along, inward } = SIDES[tileSide(index)];
  return [
    x + along[0] * localX + inward[0] * localZ,
    z + along[1] * localX + inward[1] * localZ,
  ];
}

export function tileRotation(index: number) {
  return SIDES[tileSide(index)].rotation;
}

/**
 * Y rotation of a tile's printed face. Text reads left to right and stays
 * upright on screen on every side, as on the reference boards.
 */
export function faceRotation(index: number) {
  const { rotation, front } = SIDES[tileSide(index)];
  return front ? rotation + Math.PI : rotation;
}

/**
 * Sign of the tile-local z axis that points up the screen. Buildings stand at
 * that end of a lot, so they never hide its printed name and price.
 */
export function screenTop(index: number): 1 | -1 {
  return SIDES[tileSide(index)].front ? 1 : -1;
}

/**
 * On screen, the two front lots before the left and right corners stand right
 * below another side's rents. Direction along play, away from that corner,
 * where a tall decoration hides none of them; 0 for every other lot.
 */
export function clearSide(index: number): -1 | 0 | 1 {
  if (index === 6 || index === 7) return -1;
  return index === 25 || index === 26 ? 1 : 0;
}

/** The one lot of those two that touches the corner needs low decorations. */
export function touchesSideCorner(index: number) {
  return index === 7 || index === 25;
}

/** Tile-local z of the center of the building plot. */
export function buildingBandZ(index: number) {
  return screenTop(index) * (LOT_DEPTH / 2 - BUILDING_BAND / 2);
}

/** Tile-local z of the center of the price strip. */
export function priceBandZ(index: number) {
  return -screenTop(index) * (LOT_DEPTH / 2 - PRICE_BAND / 2);
}

/**
 * Signs of the tile-local x and z faces turned toward the camera. Windows and
 * doors go on these faces so every building shows its facade.
 */
export function visibleFaces(index: number): Vec2 {
  const { along, inward } = SIDES[tileSide(index)];
  const along2 = CAMERA_OFFSET[0] * along[0] + CAMERA_OFFSET[2] * along[1];
  const inward2 = CAMERA_OFFSET[0] * inward[0] + CAMERA_OFFSET[2] * inward[1];
  return [along2 > 0 ? 1 : -1, inward2 > 0 ? 1 : -1];
}

/**
 * How a table's pawns share a tile. Every seat keeps the same slot on every
 * tile, so a full tile never moves anyone aside.
 */
type PawnLayout = {
  /** Size of the figurines, whose base has a radius of 0.203. */
  readonly scale: number;
  /** Offsets [along play, toward the outer edge] on the road beside a lot. */
  readonly lot: readonly Vec2[];
  /** The same on the inner quarter of a corner square. */
  readonly corner: readonly Vec2[];
  /** How far the pawns of a lot beside a corner step away from it. */
  readonly clearance: number;
};

const slots = (points: readonly Vec2[], along: number, across: number) =>
  points.map(([x, y]): Vec2 => [x * along, y * across]);
const SQUARE: readonly Vec2[] = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
const ROOMY: PawnLayout = {
  scale: 0.85,
  lot: slots(SQUARE, 0.17, 0.155),
  corner: slots(SQUARE, 0.19, 0.19),
  clearance: 0.22,
};
/** Up to eight smaller pawns: three staggered rows on the road. */
const CROWDED: PawnLayout = {
  scale: 0.64,
  lot: slots(
    [
      [-2, -1],
      [2, -1],
      [-2, 1],
      [2, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [0, 1],
    ],
    0.125,
    0.185,
  ),
  // Eight of nine places: the one beside the landmark stays empty.
  corner: slots(
    [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
      [0, 0],
    ],
    0.25,
    0.25,
  ),
  clearance: 0.245,
};

const START_ROOM = 1.35;

/** More players than the standard table need smaller pawns, closer together. */
export function isCrowded(players: number) {
  return players > ECONOMY.standardPlayers;
}

export function pawnScale(crowded: boolean) {
  return (crowded ? CROWDED : ROOMY).scale;
}

/**
 * Where a seat's pawn stands for a tile. Pawns walk on the road just inside
 * the lots, side by side, never on a printed amount or inside a building.
 */
export function pawnSpot(seat: Seat, index: number, crowded = false): Vec2 {
  const side = tileSide(index);
  const step = index % 8;
  const layout = crowded ? CROWDED : ROOMY;
  if (isCorner(index)) {
    // The inner quarter of a corner square stays free of its landmark.
    const [along, across] = layout.corner[seat];
    // Start is only printed: everyone waits there before the first roll, so a
    // full table spreads out toward its middle.
    const roam = crowded && index === 0 ? START_ROOM : 1;
    const reach = INNER_HALF + (LOT_DEPTH / 4) * roam;
    return fromSide(side, -reach - along * roam, reach + across * roam);
  }
  // The lots beside a corner share the road's corner square. Their pawns step
  // away from it, and slots mirror around each corner, so the only slots that
  // come close there always belong to the same seat.
  const [along, across] = layout.lot[seat];
  const towardCorner = step < 4 ? -1 : 1;
  const clearance = step === 1 || step === 7 ? layout.clearance : 0;
  return fromSide(
    side,
    (step - 4) * LOT_WIDTH - towardCorner * clearance + towardCorner * along,
    INNER_HALF - ROAD_WIDTH / 2 + across,
  );
}

/**
 * Distance from the board center, on both axes, of the point where a walking
 * pawn turns a corner: on the road's corner square, a pawn's width inside its
 * outer edge, clear of the pawns standing on the lots beside it.
 */
const CORNER_TURN = INNER_HALF - 0.2;

/**
 * Where a walking pawn touches down on a tile it only passes. A corner is
 * counted like any tile, but the pawn keeps to the road and turns on the road's
 * corner square instead of climbing onto the corner and back down.
 */
export function passingSpot(seat: Seat, index: number, crowded = false): Vec2 {
  if (!isCorner(index)) return pawnSpot(seat, index, crowded);
  return fromSide(tileSide(index), -CORNER_TURN, CORNER_TURN);
}

/**
 * The board edge nearest each place's corner of the screen, and which way its
 * reserve moves along that edge once another player shares it.
 */
const RESERVES: Readonly<
  Record<Seat, { side: number; partner: Seat; shift: 1 | -1 }>
> = {
  0: { side: 0, partner: 4, shift: -1 },
  4: { side: 0, partner: 0, shift: 1 },
  6: { side: 1, partner: 1, shift: -1 },
  1: { side: 1, partner: 6, shift: 1 },
  2: { side: 2, partner: 5, shift: -1 },
  5: { side: 2, partner: 2, shift: 1 },
  7: { side: 3, partner: 3, shift: -1 },
  3: { side: 3, partner: 7, shift: 1 },
};
const RESERVE_SHIFT = 1.55;

/** The side of the board a player sits at, where their dice come from. */
export function seatFrame(seat: Seat): SideFrame {
  return SIDES[RESERVES[seat].side];
}

/** Each seat keeps its reserve beside the board edge nearest its corner HUD. */
export function reserveAnchor(
  seat: Seat,
  seats: readonly Seat[] = [],
): {
  position: Vec2;
  rotation: number;
} {
  const { side, partner, shift } = RESERVES[seat];
  return {
    position: fromSide(
      side,
      seats.includes(partner) ? shift * RESERVE_SHIFT : 0,
      BOARD_HALF + 1.2,
    ),
    rotation: SIDES[side].rotation,
  };
}

/** World position of a reserve-local point: x along the edge, z inward. */
export function reserveSpot(
  seat: Seat,
  seats: readonly Seat[],
  localX: number,
  localZ: number,
  y: number,
): Vec3 {
  const { position, rotation } = reserveAnchor(seat, seats);
  return [
    position[0] + localX * Math.cos(rotation) + localZ * Math.sin(rotation),
    y,
    position[1] - localX * Math.sin(rotation) + localZ * Math.cos(rotation),
  ];
}

/** Orthographic screen coordinates (x right, y up) of a world point. */
export function screenPoint(x: number, y: number, z: number): Vec2 {
  const [cx, cy, cz] = CAMERA_OFFSET;
  const length = Math.hypot(cx, cy, cz);
  const forward = [-cx / length, -cy / length, -cz / length];
  // right = forward × up(0, 1, 0)
  const right = [-forward[2], 0, forward[0]];
  const rightLength = Math.hypot(right[0], right[2]);
  const rx = right[0] / rightLength;
  const rz = right[2] / rightLength;
  // up = right × forward
  const ux = -rz * forward[1];
  const uy = rz * forward[0] - rx * forward[2];
  const uz = rx * forward[1];
  return [x * rx + z * rz, x * ux + y * uy + z * uz];
}

/** A five-pointed star of radius 1, pointing up: the stamp of notes and coins. */
export const STAR: readonly Vec2[] = Array.from({ length: 10 }, (_, point) => {
  const radius = point % 2 ? 0.46 : 1;
  const angle = (point * Math.PI) / 5;
  return [Math.sin(angle) * radius, Math.cos(angle) * radius];
});

/**
 * A point of the board as the player sees it at the default yaw, on the board as
 * it is turned now. The dice rest at such points: beside the clock tower from
 * every side, never behind it.
 */
export function facingPlayer(
  [x, y, z]: readonly [number, number, number],
  yaw: number,
): [number, number, number] {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return [x * cos - z * sin, y, x * sin + z * cos];
}
