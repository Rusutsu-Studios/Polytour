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
export const LOT_DEPTH = 1.82;
export const LOTS_PER_SIDE = 7;
/** Half the side of the whole board square. */
export const BOARD_HALF = LOT_DEPTH + (LOTS_PER_SIDE / 2) * LOT_WIDTH;
/** Half the side of the square enclosed by the lots. */
export const INNER_HALF = BOARD_HALF - LOT_DEPTH;
/** The lawn fills that square, inside a thin ivory curb along the lots. */
export const LAWN_HALF = INNER_HALF - 0.04;
// A lot has four bands from the top of the screen to its bottom: the plot with
// the buildings, the name, the price strip, and the pavement where pawns stand
// in front of it all. Together they fill the whole depth.
/** The plot at the screen-top end of the city ground where buildings stand. */
export const BUILDING_BAND = 0.56;
/** The rest of the city ground, with the printed name. */
export const NAME_BAND = 0.3;
/** The strip with the price or the rent. */
export const PRICE_BAND = 0.42;
/** The pavement at the screen-bottom end of each lot, for the pawns. */
export const PAWN_BAND = 0.54;
export const LOT_GAP = 0.045;

export const BOARD_BOTTOM = -0.14;
/** Where the thick base ends and the thin rim around the lots begins. */
export const BOARD_SEAM = 0.15;
export const BOARD_TOP = 0.24;
/** Half the side of the base, whose four outer faces carry the names. */
export const BASE_HALF = BOARD_HALF + 0.08;
/** Half the side of the rim, set back a little on the base. */
export const RIM_HALF = BOARD_HALF + 0.04;
export const LAWN_TOP = 0.258;
export const LOT_TOP = 0.3;
export const GROUND_Y = -0.3;

/**
 * On the classic center, the two halves of the printed name start this far from
 * the middle, so the resting dice sit inside the word and never on it.
 */
export const NAME_GAP = 1.66;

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
 * Direction along play, away from the nearest corner, where a tall decoration
 * hides nothing; 0 for a lot whose middle is free.
 *
 * On screen, the two front lots before the left and right corners stand right
 * below another side's rents. On the two back sides, the last two lots on
 * either end come close to the match toolbar once their corner is at the top:
 * the back corner is from the start, the others when the board is turned.
 */
export function clearSide(index: number): -1 | 0 | 1 {
  const side = tileSide(index);
  const step = index % 8;
  if (side !== 3 && step >= 6) return -1;
  return side !== 0 && (step === 1 || step === 2) ? 1 : 0;
}

/** The one front lot that touches a side corner needs low decorations. */
export function touchesSideCorner(index: number) {
  return index === 7 || index === 25;
}

/** Tile-local z of the center of the building plot. */
export function buildingBandZ(index: number) {
  return screenTop(index) * (LOT_DEPTH / 2 - BUILDING_BAND / 2);
}

/** Tile-local z of the center of the price strip. */
export function priceBandZ(index: number) {
  return -screenTop(index) * (LOT_DEPTH / 2 - PAWN_BAND - PRICE_BAND / 2);
}

/** Tile-local z of the center of the pavement where the pawns stand. */
export function pawnBandZ(index: number) {
  return -screenTop(index) * (LOT_DEPTH / 2 - PAWN_BAND / 2);
}

/** The quote of a lot for sale, from its middle: astride an end of the lot. */
const SALE_QUOTE_REACH = 1.05;
/** How far the quotes beside the top corner of the screen lean toward it. */
const SALE_QUOTE_LEAN = 0.42;

/** Whether a side's lots rise up the screen toward the board center. */
function facesViewer(side: number, yaw: number) {
  const [x, z] = SIDES[side].inward;
  return (
    x * (Math.cos(yaw) - Math.sin(yaw)) + z * (Math.sin(yaw) + Math.cos(yaw)) <
    0
  );
}

/**
 * World point of the quote on a city for sale. It hangs at the foot of its lot
 * as the turned board shows it, below the name and the rent, so the three are
 * read together and no money beside the board is covered. The feet of the two
 * lots beside the top corner of the screen nearly touch: their quotes stand at
 * the other end, toward that corner.
 */
export function saleQuotePoint(index: number, yaw = 0): Vec3 {
  const side = tileSide(index);
  const step = index % 8;
  // Along play, toward the corner this lot touches.
  const corner = step === 7 ? 1 : step === 1 ? -1 : 0;
  const front = facesViewer(side, yaw);
  const top =
    corner !== 0 && !front && !facesViewer((side + corner + 4) % 4, yaw);
  const [x, z] = tilePoint(
    index,
    top ? corner * SALE_QUOTE_LEAN : 0,
    front || top ? -SALE_QUOTE_REACH : SALE_QUOTE_REACH,
  );
  return [x, LOT_TOP + 0.02, z];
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
 * How a table's pawns share a space. Every seat keeps the same place on every
 * space, so a full one never moves anyone aside.
 */
type PawnLayout = {
  /** Size of the figurines, whose base has a radius of 0.203. */
  readonly scale: number;
  /**
   * Places on a lot: across it from its middle, then up from the edge nearest
   * the bottom of the screen. On screen a figure rises toward the upper left of
   * its lot's print, by about its own height, so the places lie to the right:
   * the base stays inside the lines and most of the figure is drawn over its own
   * space. The front row comes first: a pawn there overlaps about a third of one
   * character of a price, up to 60% under the widest hats. One in the back row
   * stands before two characters of its own price, seen through the figure while
   * it waits. The sides where a pawn rises toward the upper right mirror these
   * places.
   */
  readonly lot: readonly Vec2[];
  /** Offsets [along play, toward the outer edge] on a corner's inner quarter. */
  readonly corner: readonly Vec2[];
};

const ROOMY: PawnLayout = {
  scale: 0.74,
  lot: [
    [0.085, 0.15],
    [0.342, 0.15],
    [-0.172, 0.15],
    [0.335, 0.41],
  ],
  corner: [
    [-0.19, -0.19],
    [0.19, -0.19],
    [-0.19, 0.19],
    [0.19, 0.19],
  ],
};
/** Up to eight smaller pawns: two rows of four on a lot. */
const CROWDED: PawnLayout = {
  scale: 0.64,
  lot: [
    [0.148, 0.125],
    [0.37, 0.125],
    [-0.074, 0.125],
    [0.37, 0.35],
    [0.148, 0.35],
    [-0.074, 0.35],
    [-0.296, 0.125],
    [-0.296, 0.35],
  ],
  // Eight of nine places: the one beside the landmark stays empty. Their order
  // gives every seat a clear step on and off a corner.
  corner: [
    [0, -0.25],
    [0.25, -0.25],
    [-0.25, 0],
    [0, 0.25],
    [-0.25, 0.25],
    [-0.25, -0.25],
    [0.25, 0],
    [0, 0],
  ],
};

/** Middle of a corner's pawns, in from its two inner edges. */
const CORNER_INSET = 0.4;
/** Start is only printed, so a crowded table spreads out over it a little more. */
const START_ROOM = 1.35;

/** More players than the standard table need smaller pawns, closer together. */
export function isCrowded(players: number) {
  return players > ECONOMY.standardPlayers;
}

export function pawnScale(crowded: boolean) {
  return (crowded ? CROWDED : ROOMY).scale;
}

/**
 * Where a seat's pawn stands on a space: on a lot, the pavement nearest the
 * bottom of the screen, in front of the price; on a corner, the inner quarter,
 * which stays free of the landmark.
 */
export function pawnSpot(seat: Seat, index: number, crowded = false): Vec2 {
  const side = tileSide(index);
  const layout = crowded ? CROWDED : ROOMY;
  if (isCorner(index)) {
    const [along, across] = layout.corner[seat];
    const room = crowded && index === 0 ? START_ROOM : 1;
    const reach = INNER_HALF + CORNER_INSET * room;
    return fromSide(side, -reach - along * room, reach + across * room);
  }
  const { front } = SIDES[side];
  const [across, up] = layout.lot[seat];
  // The print runs against the play on the two front sides.
  const printed = side % 2 ? -across : across;
  return fromSide(
    side,
    ((index % 8) - 4) * LOT_WIDTH + (front ? -printed : printed),
    front ? BOARD_HALF - up : INNER_HALF + up,
  );
}

/**
 * Whether the word "You" stands over the head of a pawn instead of before its
 * feet: on Start, where no price stands behind it, once somebody waits in front.
 */
export function namedAbove(
  seat: Seat,
  index: number,
  neighbours: readonly Seat[],
  crowded = false,
): boolean {
  if (index !== 0) return false;
  const [x, z] = pawnSpot(seat, index, crowded);
  return neighbours.some((other) => {
    const [ox, oz] = pawnSpot(other, index, crowded);
    // Towards the camera, and close enough to its middle to be covered.
    return ox + oz - (x + z) > 0.2 && Math.abs(ox - oz - (x - z)) < 0.6;
  });
}

/** Room on a lot taken by its amount, or by the name of a Surprise space. */
const AMOUNT: Vec2 = [0.42, 0.15];
/** Room taken by the name of a city, and its middle, up from the lot's own. */
const NAME: Vec2 = [0.4, 0.05];
const NAME_Z = 0.253;
/** Heights and half width of the body of a figurine, before scaling. */
const BODY = { from: 0.1, to: 0.8, half: 0.13, steps: 8 } as const;
/** The edge of a hat over one digit does not count: this share of the body does. */
const HIDING = 0.2;

/**
 * Whether a pawn stands before a printed name or amount, as the camera sees it once
 * the board is turned by `yaw`. The camera looks down the diagonal, so a point
 * of the pawn covers the ground as far behind it as it stands high.
 */
export function hidesPrint(
  seat: Seat,
  index: number,
  crowded = false,
  yaw = 0,
): boolean {
  const [x, z] = pawnSpot(seat, index, crowded);
  const scale = pawnScale(crowded);
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const onBoard = (right: number, down: number): Vec2 => [
    x + right * cos - down * sin,
    z + right * sin + down * cos,
  ];
  const lots = [index - 1, index, index + 1]
    .map((near) => (near + 32) % 32)
    .filter((near) => !isCorner(near));
  let hidden = 0;
  for (let step = 0; step <= BODY.steps; step++) {
    const high = BODY.from + ((BODY.to - BODY.from) * step) / BODY.steps;
    for (const across of [-1, 0, 1]) {
      const aside = (across * BODY.half) / Math.SQRT2;
      const point = onBoard((aside - high) * scale, (-aside - high) * scale);
      hidden += Number(lots.some((lot) => isPrinted(lot, point)));
    }
  }
  return hidden / (3 * (BODY.steps + 1)) > HIDING;
}

/** Whether a point of the board lies on the name or the amount of a lot. */
function isPrinted(lot: number, [x, z]: Vec2) {
  const [middleX, middleZ] = tileCenter(lot);
  const { along, inward } = SIDES[tileSide(lot)];
  const across = Math.abs((x - middleX) * along[0] + (z - middleZ) * along[1]);
  const deep = (x - middleX) * inward[0] + (z - middleZ) * inward[1];
  const on = ([width, height]: Vec2, middle: number) =>
    across < width && Math.abs(deep - middle) < height;
  return on(AMOUNT, priceBandZ(lot)) || on(NAME, screenTop(lot) * NAME_Z);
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
 * it is turned now. The dice rest at such points, side by side from every side.
 */
export function facingPlayer(
  [x, y, z]: readonly [number, number, number],
  yaw: number,
): [number, number, number] {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  return [x * cos - z * sin, y, x * sin + z * cos];
}
