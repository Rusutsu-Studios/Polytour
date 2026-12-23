import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GOLD, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const LIMESTONE = "#fbeed6";
const LIMESTONE_SHADE = "#d8c3a0";
const WINDOW = "#5d6f80";
const SILVER = "#eef4f8";
const SILVER_SHADE = "#a3b4c1";
const PAVEMENT = "#d3d0c9";
const CAB = "#ffc42e";

const PAVED = PLINTH_TOP + 0.01;
const STREET = "#8f959b";
const TOWER_Z = -0.04;

type Tier = {
  readonly width: number;
  readonly depth: number;
  readonly from: number;
  readonly to: number;
  /** Middles of the window stripes on the long and on the short sides. */
  readonly front: readonly number[];
  readonly side: readonly number[];
};

/** The setbacks, from the street up. */
const TIERS: readonly Tier[] = [
  {
    width: 0.54,
    depth: 0.2,
    from: PAVED,
    to: 0.135,
    front: [-0.224, -0.168, -0.112, -0.056, 0, 0.056, 0.112, 0.168, 0.224],
    side: [-0.06, 0, 0.06],
  },
  {
    width: 0.33,
    depth: 0.17,
    from: 0.135,
    to: 0.225,
    front: [-0.135, -0.09, -0.045, 0, 0.045, 0.09, 0.135],
    side: [-0.05, 0, 0.05],
  },
  {
    width: 0.206,
    depth: 0.142,
    from: 0.225,
    to: 0.505,
    front: [-0.079, 0.079],
    side: [-0.042, 0, 0.042],
  },
  {
    width: 0.144,
    depth: 0.106,
    from: 0.505,
    to: 0.57,
    front: [],
    side: [-0.025, 0.025],
  },
];
/** A raised middle bay runs up the whole front and back. */
const BAY = {
  width: 0.112,
  depth: 0.164,
  from: 0.225,
  to: 0.54,
  stripes: [-0.032, 0, 0.032],
};

/** Dark upright window stripes on all four walls of a tier. */
function stripes({ width, depth, from, to, front, side }: Tier): Part[] {
  const height = to - from - 0.045;
  const y = from + 0.02 + height / 2;
  const pane = (x: number, z: number, turn: number): Part => ({
    geometry: new THREE.PlaneGeometry(0.02, height),
    color: WINDOW,
    position: [x, y, TOWER_Z + z],
    rotation: [0, turn, 0],
  });
  return [-1, 1].flatMap((face) => [
    ...front.map((x) =>
      pane(x, face * (depth / 2 + 0.002), face > 0 ? 0 : Math.PI),
    ),
    ...side.map((z) =>
      pane(face * (width / 2 + 0.002), z, (face * Math.PI) / 2),
    ),
  ]);
}

/** A little yellow cab, driving along x. */
function cab(x: number, z: number): Part[] {
  return [
    {
      geometry: box(0.068, 0.02, 0.032),
      color: CAB,
      position: [x, PAVED + 0.016, z],
    },
    {
      geometry: box(0.036, 0.018, 0.028),
      color: WINDOW,
      position: [x - 0.004, PAVED + 0.034, z],
    },
    {
      geometry: box(0.032, 0.006, 0.026),
      color: CAB,
      position: [x - 0.004, PAVED + 0.045, z],
    },
  ];
}

/** A limestone tower stepping back to a silver crown and a needle. */
export function newYork(): Model {
  const roof = TIERS[TIERS.length - 1].to;
  const crown = [
    { width: 0.112, depth: 0.086, height: 0.036 },
    { width: 0.078, depth: 0.062, height: 0.036 },
    { width: 0.046, depth: 0.04, height: 0.036 },
  ];
  return hotelModel(
    [
      {
        geometry: box(0.73, PAVED - PLINTH_TOP, 0.25),
        color: PAVEMENT,
        position: [0, (PAVED + PLINTH_TOP) / 2, 0],
      },
      ...TIERS.flatMap((tier): Part[] => [
        {
          geometry: box(tier.width, tier.to - tier.from, tier.depth),
          color: LIMESTONE,
          fade: LIMESTONE_SHADE,
          position: [0, (tier.from + tier.to) / 2, TOWER_Z],
        },
        ...stripes(tier),
      ]),
      {
        geometry: box(BAY.width, BAY.to - BAY.from, BAY.depth),
        color: LIMESTONE,
        fade: LIMESTONE_SHADE,
        position: [0, (BAY.to + BAY.from) / 2, TOWER_Z],
      },
      ...stripes({
        ...BAY,
        to: BAY.to + 0.02,
        front: BAY.stripes,
        side: [],
      }),
      ...crown.map(
        ({ width, depth, height }, step): Part => ({
          geometry: box(width, height, depth),
          color: SILVER,
          fade: SILVER_SHADE,
          position: [0, roof + 0.012 + (step + 0.5) * height, TOWER_Z],
        }),
      ),
      {
        geometry: facet(tube(0.009, 0.019, 0.105, 6)),
        color: SILVER,
        fade: SILVER_SHADE,
        position: [0, 0.7375, TOWER_Z],
      },
      {
        geometry: box(0.06, 0.05, 0.008),
        color: GOLD,
        position: [0, PAVED + 0.025, TOWER_Z + 0.102],
      },
      // Two cabs on the street in front.
      {
        geometry: box(0.73, 0.004, 0.05),
        color: STREET,
        position: [0, PAVED + 0.002, 0.1],
      },
      ...cab(-0.2, 0.1),
      ...cab(0.16, 0.1),
    ],
    [
      // A ledge in the owner's colour on every setback.
      ...TIERS.map(
        ({ width, depth, to }): Part => ({
          geometry: box(width + 0.014, 0.018, depth + 0.014),
          color: "#ffffff",
          position: [0, to + 0.002, TOWER_Z],
        }),
      ),
      {
        geometry: box(0.1, 0.018, 0.05),
        color: "#ffffff",
        position: [0, PAVED + 0.06, TOWER_Z + 0.122],
      },
    ],
  );
}
