import type { Vec3 } from "../board-layout.js";
import { type Building, STEPS } from "./buildings.js";
import { SLOTS } from "./paint.js";
import { buildingView, FRAME, look } from "./picture.js";

// The figures a building is judged by. buildings.test.ts enforces the rules and the
// contact sheets of tools/buildings print them, so both always agree.

/** Top of the base all Hotels share: what stands higher is the building itself. */
export const BASE_TOP = 0.05;

export const HOTEL_LIMITS = {
  /** Half the width of a building. */
  reach: 0.45,
  /** Further back stand the festival garland and the championship pole. */
  back: -0.19,
  front: 0.28,
  /** Lowest and highest top. Above 0.5, keep only thin parts. */
  top: [0.36, 0.79],
  /** The finest ones: battlements, tiles, rows of windows. */
  triangles: 7000,
  /** Smallest part of the visible building in its owner's colour. */
  owner: 0.18,
  /** The same, counting only what stands above the shared base. */
  raisedOwner: 0.06,
  /** Largest silhouette, in square units. */
  area: 0.43,
} as const;

/**
 * The other buildings: how far each may reach from its middle, along the lot and
 * across it, and its highest top.
 */
export const LOT_LIMITS = {
  /** Three of them share a lot. */
  house: { reach: 0.15, depth: 0.2, top: 0.4 },
  claim: { reach: 0.23, depth: 0.2, top: 0.5 },
  /** Leaves the parasol of its beach the other half. */
  hut: { reach: 0.28, depth: 0.27, top: 0.42 },
} as const;

/** The board's camera seen from a building, from each of its four corners. */
export const SIDES = {
  "+x": [1, 1, 1],
  "-x": [-1, 1, 1],
  "back +x": [1, 1, -1],
  "back -x": [-1, 1, -1],
} as const satisfies Record<string, Vec3>;
/** The sides players see until they turn the board. */
export const FRONTS = ["+x", "-x"] as const;
const SCALE = 160;

type Side = {
  /** Silhouette in square units on screen. */
  readonly area: number;
  /** Shares of that silhouette. */
  readonly owner: number;
  readonly raisedOwner: number;
  readonly holes: number;
  /** Whether a picture of the usual size shows the whole building. */
  readonly framed: boolean;
};
export type Measure = {
  readonly triangles: number;
  readonly min: Vec3;
  readonly max: Vec3;
  readonly sides: Readonly<Record<keyof typeof SIDES, Side>>;
};

const OWN: readonly number[] = [SLOTS.indexOf("own"), SLOTS.indexOf("deep")];

function side(building: Building, direction: Vec3): Side {
  const { position, slot, index } = building;
  const view = buildingView(direction, SCALE);
  const { first, second, third, holes } = look(building, view);
  let covered = 0;
  let owner = 0;
  let raisedOwner = 0;
  let framed = true;
  for (let pixel = 0; pixel < first.length; pixel++) {
    const at = first[pixel];
    if (at < 0) continue;
    covered++;
    const [x, y] = [pixel % view.width, Math.floor(pixel / view.width)];
    if (!x || !y || x === view.width - 1 || y === view.height - 1)
      framed = false;
    if (!OWN.includes(slot[index[at]])) continue;
    owner++;
    const [a, b, c] = [0, 1, 2].map(
      (corner) => position[index[at + corner] * 3 + 1],
    );
    const height = a + (b - a) * second[pixel] + (c - a) * third[pixel];
    if (height > BASE_TOP + 0.002) raisedOwner++;
  }
  return {
    area: covered / SCALE ** 2,
    owner: owner / covered,
    raisedOwner: raisedOwner / covered,
    holes: holes / covered,
    framed,
  };
}

export function measure(building: Building): Measure {
  const min: [number, number, number] = [1e9, 1e9, 1e9];
  const max: [number, number, number] = [-1e9, -1e9, -1e9];
  for (const [at, value] of building.position.entries()) {
    min[at % 3] = Math.min(min[at % 3], value);
    max[at % 3] = Math.max(max[at % 3], value);
  }
  return {
    triangles: building.index.length / 3,
    min,
    max,
    sides: {
      "+x": side(building, SIDES["+x"]),
      "-x": side(building, SIDES["-x"]),
      "back +x": side(building, SIDES["back +x"]),
      "back -x": side(building, SIDES["back -x"]),
    },
  };
}

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;
const units = (value: number) => value.toFixed(3);
/** `buildings.bin` rounds every point to its nearest step. */
export const ROUNDING = 0.5 / STEPS + 1e-6;

/** The sides that break a rule, with their figure. */
function failing(
  hotel: Measure,
  names: readonly (keyof typeof SIDES)[],
  figure: "area" | "owner" | "raisedOwner" | "holes",
  breaks: (value: number) => boolean,
  write: (value: number) => string,
) {
  const bad = names.filter((name) => breaks(hotel.sides[name][figure]));
  return bad.length
    ? bad.map((name) => `${write(hotel.sides[name][figure])} on ${name}`)
    : null;
}

/** Every rule of a Hotel: what is wrong with a building, or null. */
export const HOTEL_RULES = {
  "stays on its plot": ({ min, max }) => {
    const { reach, back, front } = HOTEL_LIMITS;
    const inside =
      Math.abs(min[1]) <= ROUNDING &&
      min[0] >= -reach - ROUNDING &&
      max[0] <= reach + ROUNDING &&
      min[2] >= back - ROUNDING &&
      max[2] <= front + ROUNDING;
    return inside
      ? null
      : [
          `x ${units(min[0])} to ${units(max[0])}`,
          `z ${units(min[2])} to ${units(max[2])}`,
          `bottom ${units(min[1])}`,
        ];
  },
  "keeps under the framed height": ({ max: [, top] }) => {
    const [low, high] = HOTEL_LIMITS.top;
    return top >= low - ROUNDING && top <= high + ROUNDING
      ? null
      : [`top ${units(top)}, allowed ${low} to ${high}`];
  },
  "uses few triangles": ({ triangles }) =>
    triangles <= HOTEL_LIMITS.triangles
      ? null
      : [`${triangles} triangles, at most ${HOTEL_LIMITS.triangles}`],
  "shows its owner's colour": (hotel) =>
    failing(
      hotel,
      FRONTS,
      "owner",
      (share) => share < HOTEL_LIMITS.owner,
      percent,
    ),
  "carries its owner's colour above the base": (hotel) =>
    failing(
      hotel,
      FRONTS,
      "raisedOwner",
      (share) => share < HOTEL_LIMITS.raisedOwner,
      percent,
    ),
  "leaves the board behind it in sight": (hotel) =>
    failing(hotel, FRONTS, "area", (area) => area > HOTEL_LIMITS.area, units),
  "is closed on all four sides": (hotel) =>
    failing(
      hotel,
      ["+x", "-x", "back +x", "back -x"],
      "holes",
      (share) => share > 0.01,
      percent,
    ),
  "fits its picture": ({ sides }) =>
    FRONTS.every((name) => sides[name].framed)
      ? null
      : [`cut by a picture of ${FRAME.width} x ${FRAME.height}`],
} as const satisfies Record<
  string,
  (hotel: Measure) => readonly string[] | null
>;
