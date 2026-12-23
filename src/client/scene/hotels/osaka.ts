import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GOLD, hipRoof, prism } from "../models.js";
import { cutout } from "./berlin.js";
import { hotelModel, PLINTH_TOP } from "./plinth.js";
import { type SweptRoof, sweptRoof } from "./seoul.js";

const PLASTER = "#fffdf7";
const PLASTER_SHADE = "#e6e0d4";
const STONE = "#b9b5aa";
const STONE_SHADE = "#7b7972";
const LACQUER = "#2b3038";
const WINDOW = "#4a4f57";

type Storey = {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
};

/** The white storeys, from the stone base up. */
const STOREYS: readonly Storey[] = [
  { width: 0.34, height: 0.1, depth: 0.25 },
  { width: 0.27, height: 0.09, depth: 0.195 },
  { width: 0.2, height: 0.08, depth: 0.145 },
];
/** The black and gold storey at the top. */
const LOOKOUT: Storey = { width: 0.14, height: 0.075, depth: 0.1 };
/** How far the eaves stand out, and how high a roof climbs to the next wall. */
const EAVES = 0.03;
const CLIMB = 0.036;
const CORNERS = { lift: 0.018, eave: 0.012, bends: [0.5, 1] } as const;

/** A golden fish from the side: it bites the ridge, its tail is in the air. */
const FISH = [
  [-0.02, 0],
  [0.018, 0],
  [0.026, 0.022],
  [0.015, 0.043],
  [0.036, 0.066],
  [0.014, 0.062],
  [-0.006, 0.07],
  [0.002, 0.042],
  [-0.016, 0.024],
] as const;

/** Flat panels on all four walls of a storey, their middle at height `y`. */
function panels(
  { width, depth }: Storey,
  y: number,
  size: readonly [number, number],
  color: string,
  front: readonly number[],
  side: readonly number[],
): Part[] {
  return [-1, 1].flatMap((face): Part[] => [
    ...front.map(
      (x): Part => ({
        geometry: new THREE.PlaneGeometry(...size),
        color,
        position: [x * width, y, face * (depth / 2 + 0.003)],
        rotation: [0, face < 0 ? Math.PI : 0, 0],
      }),
    ),
    ...side.map(
      (z): Part => ({
        geometry: new THREE.PlaneGeometry(...size),
        color,
        position: [face * (width / 2 + 0.003), y, z * depth],
        rotation: [0, (face * Math.PI) / 2, 0],
      }),
    ),
  ]);
}

/** A castle keep: white storeys and swept roofs on a curved stone base. */
export function osaka(): Model {
  const body: Part[] = [];
  const trim: Part[] = [];
  const roof = (spec: SweptRoof, y: number) => {
    const { tiles, board } = sweptRoof(spec);
    trim.push({ geometry: tiles, color: "#ffffff", position: [0, y, 0] });
    body.push({ geometry: board, color: PLASTER, position: [0, y, 0] });
  };
  /** White gables with a tiled roof, on two opposite sides of a storey. */
  const gables = (
    [width, rise, depth]: readonly [number, number, number],
    y: number,
    turn: number,
  ) => {
    const at = { position: [0, y, 0], rotation: [0, turn, 0] } as const;
    trim.push({
      ...at,
      geometry: prism(),
      color: "#ffffff",
      scale: [width, rise, depth],
    });
    body.push({
      ...at,
      geometry: prism(),
      color: PLASTER,
      scale: [width - 0.05, rise - 0.024, depth + 0.006],
    });
  };

  let y = PLINTH_TOP;
  // The stone base bends inward on its way up.
  for (const [width, height, depth, top] of [
    [0.52, 0.055, 0.34, 0.85],
    [0.442, 0.08, 0.289, 0.91],
  ] as const) {
    body.push({
      geometry: hipRoof(width, height, depth, top),
      color: STONE,
      fade: STONE_SHADE,
      position: [0, y, 0],
    });
    y += height;
  }
  STOREYS.forEach((storey, index) => {
    const { width, height, depth } = storey;
    const next = STOREYS[index + 1] ?? LOOKOUT;
    body.push(
      {
        geometry: box(width, height + 0.01, depth),
        color: PLASTER,
        fade: PLASTER_SHADE,
        position: [0, y + height / 2, 0],
      },
      ...panels(
        storey,
        y + height * 0.38,
        [0.03, 0.03],
        WINDOW,
        // The gables stand in front of the middle of the upper walls.
        index ? [-0.34, 0.34] : [-0.32, 0, 0.32],
        index < 2 ? [-0.27, 0.27] : [],
      ),
    );
    y += height;
    roof(
      {
        ...CORNERS,
        size: [width + EAVES * 2, depth + EAVES * 2],
        top: [next.width - 0.01, next.depth - 0.01],
        rise: CLIMB,
        folds: [0, 1],
      },
      y,
    );
    if (index === 0) gables([0.17, 0.085, depth + EAVES * 2 - 0.012], y, 0);
    if (index === 1)
      gables([0.125, 0.065, width + EAVES * 2 - 0.012], y, Math.PI / 2);
    y += CLIMB - 0.004;
  });
  body.push(
    {
      geometry: box(LOOKOUT.width, LOOKOUT.height, LOOKOUT.depth),
      color: LACQUER,
      position: [0, y + LOOKOUT.height / 2, 0],
    },
    {
      geometry: box(LOOKOUT.width + 0.024, 0.018, LOOKOUT.depth + 0.024),
      color: GOLD,
      position: [0, y + 0.006, 0],
    },
    ...panels(LOOKOUT, y + 0.036, [0.034, 0.026], GOLD, [-0.25, 0.25], [0]),
  );
  y += LOOKOUT.height;
  roof(
    {
      ...CORNERS,
      size: [LOOKOUT.width + 0.06, LOOKOUT.depth + 0.06],
      top: [0.12, 0],
      rise: 0.065,
      folds: [0, 0.45, 1],
    },
    y,
  );
  y += 0.065;
  for (const side of [-1, 1])
    body.push({
      geometry: cutout(FISH, 0.022),
      color: GOLD,
      position: [side * 0.056, y - 0.008, 0],
      rotation: [0, side < 0 ? Math.PI : 0, 0],
    });
  // Two corner turrets guard the foot of the keep.
  for (const side of [-1, 1]) {
    body.push(
      {
        geometry: hipRoof(0.15, 0.03, 0.2, 0.9),
        color: STONE,
        fade: STONE_SHADE,
        position: [side * 0.305, PLINTH_TOP, 0],
      },
      {
        geometry: box(0.095, 0.05, 0.13),
        color: PLASTER,
        fade: PLASTER_SHADE,
        position: [side * 0.31, PLINTH_TOP + 0.055, 0],
      },
    );
    trim.push({
      geometry: hipRoof(0.135, 0.04, 0.17, 0.4),
      color: "#ffffff",
      position: [side * 0.31, PLINTH_TOP + 0.08, 0],
    });
  }
  return hotelModel(body, trim);
}
