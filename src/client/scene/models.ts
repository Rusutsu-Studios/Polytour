import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Seat } from "../../shared/engine/index.js";
import { bake, type Part } from "./bake.js";
import { STAR, type Vec3 } from "./board-layout.js";
import type { Model } from "./model.js";

// The board's toys: buildings, pawns, plants and town rides. Every model stands
// on y = 0 with its front toward local +z, keeps few large parts so a full
// board stays calm, and has a facade on all four sides because the player can
// turn the board. `models.test.ts` checks the room each one may take.

export const IVORY = "#fffaf4";
export const SHADE = "#eadfce";
export const STONE = "#efe6d6";
export const GLASS = "#3d6584";
export const WOOD = "#8b5a3c";
export const PLANK = "#d9ab70";
export const GOLD = "#f4c24f";
export const CORAL = "#ef6a55";
export const SKIN = "#f7c88b";
export const INK = "#173b45";

export const box = (width: number, height: number, depth: number) =>
  new THREE.BoxGeometry(width, height, depth);
export const tube = (
  top: number,
  bottom: number,
  height: number,
  segments = 12,
) => new THREE.CylinderGeometry(top, bottom, height, segments);
export const ball = (radius: number, detail = 14) =>
  new THREE.SphereGeometry(radius, detail, Math.ceil(detail * 0.7));

/** A unit triangular prism, base on y = 0 and centered on z. */
export function prism() {
  const triangle = new THREE.Shape();
  triangle.moveTo(-0.5, 0);
  triangle.lineTo(0.5, 0);
  triangle.lineTo(0, 1);
  triangle.closePath();
  return new THREE.ExtrudeGeometry(triangle, {
    depth: 1,
    bevelEnabled: false,
    steps: 1,
  }).translate(0, 0, -0.5);
}

/** A four-sided roof on y = 0 whose top edges are `top` times its base. */
export function hipRoof(
  width: number,
  height: number,
  depth: number,
  top: number,
) {
  const roof = new THREE.CylinderGeometry(
    top * Math.SQRT1_2,
    Math.SQRT1_2,
    1,
    4,
  )
    .rotateY(Math.PI / 4)
    .translate(0, 0.5, 0)
    .scale(width, height, depth)
    .toNonIndexed();
  // Each slope is one flat face with a crisp hip between them.
  roof.computeVertexNormals();
  return roof;
}

type Wall = {
  readonly x?: number;
  readonly width: number;
  readonly depth: number;
  /** Heights of the middle of each row of panes. */
  readonly rows: readonly number[];
  /** Panes across the front and back, and across each end. */
  readonly front: readonly number[];
  readonly side: readonly number[];
  readonly pane: readonly [number, number];
  /** Rows left blank on the front, where a door stands. */
  readonly door?: boolean;
};

/** Flat panes on all four walls of a block. */
export function panes(wall: Wall): Part[] {
  const { x = 0, width, depth, rows, front, side, pane, door } = wall;
  const parts: Part[] = [];
  const add = (position: Vec3, turn: number) =>
    parts.push({
      geometry: new THREE.PlaneGeometry(...pane),
      color: GLASS,
      position,
      rotation: [0, turn, 0],
    });
  rows.forEach((y, row) => {
    for (const offset of front) {
      if (!(door && row === 0))
        add([x + offset * width, y, depth / 2 + 0.003], 0);
      add([x + offset * width, y, -depth / 2 - 0.003], Math.PI);
    }
    for (const offset of side) {
      add([x + width / 2 + 0.003, y, offset * depth], Math.PI / 2);
      add([x - width / 2 - 0.003, y, offset * depth], -Math.PI / 2);
    }
  });
  return parts;
}

/** A walled block standing on `y`, shaded softly toward the ground. */
export function block(
  width: number,
  height: number,
  depth: number,
  y: number,
  x = 0,
  z = 0,
): Part {
  return {
    geometry: box(width, height, depth),
    color: IVORY,
    fade: SHADE,
    position: [x, y + height / 2, z],
  };
}

type GabledHouse = {
  readonly width: number;
  readonly depth: number;
  readonly wall: number;
  readonly rise: number;
  readonly rows: readonly number[];
};

/** A gabled house with a door, a chimney and windows on every wall. */
function gabledHouse({ width, depth, wall, rise, rows }: GabledHouse): Model {
  const eave = 0.02;
  const thickness = 0.022;
  const front = depth / 2;
  const slope = Math.atan2(rise, width / 2);
  const span = width / 2 + eave;
  const ridge = wall + rise + Math.cos(slope) * thickness;
  const chimneyX = width / 4;
  const chimneyBottom = wall + rise - Math.tan(slope) * chimneyX - 0.01;
  const chimneyTop = ridge + 0.03;
  const [ground, ...upper] = rows;
  const pane = [0.05, 0.056] as const;
  const body = bake([
    block(width, wall, depth, 0),
    {
      geometry: prism(),
      color: IVORY,
      position: [0, wall, 0],
      scale: [width, rise, depth],
    },
    ...panes({
      width,
      depth,
      rows: [ground],
      front: [-0.24, 0.24],
      side: [-0.27, 0.27],
      pane,
      door: true,
    }),
    // One window beside the off-centre door.
    {
      geometry: new THREE.PlaneGeometry(...pane),
      color: GLASS,
      position: [-0.24 * width, ground, front + 0.003],
    },
    {
      geometry: box(0.06, 0.1, 0.012),
      color: WOOD,
      position: [0.22 * width, 0.08, front + 0.004],
    },
    ...panes({
      width,
      depth,
      rows: upper,
      front: [-0.24, 0.24],
      side: [-0.27, 0.27],
      pane,
    }),
    // A stone chimney through the right slope.
    {
      geometry: box(0.044, chimneyTop - chimneyBottom, 0.044),
      color: "#cdbca9",
      position: [chimneyX, (chimneyTop + chimneyBottom) / 2, -0.05],
    },
    {
      geometry: box(0.056, 0.018, 0.056),
      color: "#5e5650",
      position: [chimneyX, chimneyTop, -0.05],
    },
  ]);
  const trim = bake([
    {
      geometry: box(width + 0.03, 0.03, depth + 0.03),
      color: "#c8c8c8",
      position: [0, 0.015, 0],
    },
    // Two roof boards resting on the gable, overhanging every wall.
    ...[-1, 1].map(
      (side): Part => ({
        geometry: box(span / Math.cos(slope), thickness, depth + 0.05),
        color: "#ffffff",
        position: [
          side * (span / 2 + (Math.sin(slope) * thickness) / 2),
          wall +
            rise -
            Math.tan(slope) * (span / 2) +
            (Math.cos(slope) * thickness) / 2,
          0,
        ],
        rotation: [0, 0, -side * slope],
      }),
    ),
    // The ridge beam closes the joint between the boards.
    {
      geometry: box(0.04, 0.024, depth + 0.056),
      color: "#b8b8b8",
      position: [0, ridge - 0.006, 0],
    },
  ]);
  return { body, trim };
}

const smallHouse = () =>
  gabledHouse({
    width: 0.23,
    depth: 0.26,
    wall: 0.185,
    rise: 0.12,
    rows: [0.105],
  });

/** A solid flag rippling away from its pole along +x. */
export function flag(width: number, height: number) {
  const cloth = new THREE.BoxGeometry(width, height, 0.012, 8, 1, 1).translate(
    width / 2,
    0,
    0,
  );
  const position = cloth.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++)
    position.setZ(
      vertex,
      position.getZ(vertex) +
        Math.sin((position.getX(vertex) / width) * Math.PI * 1.6) * 0.022,
    );
  cloth.computeVertexNormals();
  return cloth;
}

/** Bare land: its owner's flag on a round stone. */
function claim(scale: number): Model {
  const pole = 0.37 * scale;
  return {
    body: bake([
      {
        geometry: tube(0.1 * scale, 0.12 * scale, 0.04 * scale, 14),
        color: IVORY,
        fade: SHADE,
        position: [0, 0.02 * scale, 0],
      },
      {
        geometry: tube(0.011 * scale, 0.013 * scale, pole, 8),
        color: "#7a624c",
        position: [0, 0.04 * scale + pole / 2, 0],
      },
      {
        geometry: ball(0.021 * scale, 6),
        color: GOLD,
        position: [0, 0.045 * scale + pole, 0],
      },
    ]),
    trim: bake([
      {
        geometry: flag(0.21 * scale, 0.14 * scale),
        color: "#ffffff",
        position: [0.008 * scale, pole - 0.045 * scale, 0],
      },
    ]),
  };
}

/** The grand hotel: a tall main house between two lower wings. */
function hotel(): Model {
  const [width, depth, height] = [0.42, 0.3, 0.42];
  const wing = { width: 0.19, depth: 0.24, height: 0.23, x: 0.295 };
  const base = 0.03;
  const top = base + height;
  return {
    body: bake([
      block(width, height, depth, base),
      ...panes({
        width,
        depth,
        rows: [base + 0.08, base + 0.21, base + 0.34],
        front: [-0.31, 0, 0.31],
        side: [-0.24, 0.24],
        pane: [0.062, 0.07],
        door: true,
      }),
      // A string course above the ground floor.
      {
        geometry: box(width + 0.014, 0.014, depth + 0.014),
        color: "#e2d3ba",
        position: [0, base + 0.145, 0],
      },
      {
        geometry: box(0.1, 0.1, 0.012),
        color: WOOD,
        position: [0, base + 0.05, depth / 2 + 0.004],
      },
      ...[-1, 1].flatMap((side): Part[] => [
        {
          geometry: new THREE.PlaneGeometry(0.062, 0.07),
          color: GLASS,
          position: [side * 0.31 * width, base + 0.08, depth / 2 + 0.003],
        },
        block(wing.width, wing.height, wing.depth, base, side * wing.x),
        ...panes({
          x: side * wing.x,
          width: wing.width,
          depth: wing.depth,
          rows: [base + 0.075, base + 0.175],
          front: [-0.02 + side * 0.03 - 0.22, 0.02 + side * 0.03 + 0.22],
          side: [-0.22, 0.22],
          pane: [0.042, 0.05],
        }),
      ]),
      // The golden finial sets a hotel apart from every house.
      {
        geometry: tube(0.008, 0.01, 0.07, 8),
        color: GOLD,
        position: [0, top + 0.16, 0],
      },
      {
        geometry: ball(0.024, 6),
        color: GOLD,
        position: [0, top + 0.2, 0],
      },
    ]),
    trim: bake([
      {
        geometry: box(0.82, base, 0.34),
        color: "#c8c8c8",
        position: [0, base / 2, 0],
      },
      {
        geometry: box(width + 0.05, 0.02, depth + 0.05),
        color: "#dcdcdc",
        position: [0, top + 0.01, 0],
      },
      {
        geometry: hipRoof(width + 0.04, 0.115, depth + 0.04, 0.42),
        color: "#ffffff",
        position: [0, top + 0.02, 0],
      },
      ...[-1, 1].map(
        (side): Part => ({
          geometry: hipRoof(wing.width + 0.03, 0.075, wing.depth + 0.04, 0.45),
          color: "#ffffff",
          position: [side * (wing.x + 0.004), base + wing.height, 0],
        }),
      ),
      // An awning over the front door.
      {
        geometry: box(0.15, 0.014, 0.07),
        color: "#ffffff",
        position: [0, base + 0.122, depth / 2 + 0.032],
        rotation: [0.35, 0, 0],
      },
    ]),
  };
}

/** The landmark of saved rooms: a stepped tower under a golden spire. */
function landmark(): Model {
  const tiers = [
    {
      width: 0.6,
      depth: 0.36,
      height: 0.17,
      columns: [-0.36, -0.12, 0.12, 0.36],
    },
    { width: 0.4, depth: 0.28, height: 0.24, columns: [-0.28, 0, 0.28] },
    { width: 0.24, depth: 0.2, height: 0.14, columns: [-0.22, 0.22] },
  ];
  const body: Part[] = [];
  const trim: Part[] = [
    {
      geometry: box(0.66, 0.03, 0.4),
      color: "#c8c8c8",
      position: [0, 0.015, 0],
    },
  ];
  let y = 0.03;
  for (const { width, depth, height, columns } of tiers) {
    body.push(block(width, height, depth, y));
    const rows = height > 0.2 ? [0.3, 0.72] : [0.5];
    body.push(
      ...panes({
        width,
        depth,
        rows: rows.map((row) => y + row * height),
        front: columns,
        side: [-0.24, 0.24],
        pane: [0.046, 0.06],
      }),
    );
    y += height;
    trim.push({
      geometry: hipRoof(width + 0.05, 0.035, depth + 0.05, 0.84),
      color: "#ffffff",
      position: [0, y, 0],
    });
    y += 0.02;
  }
  body.push(
    {
      geometry: tube(0.002, 0.026, 0.13, 12),
      color: GOLD,
      position: [0, y + 0.075, 0],
    },
    {
      geometry: box(0.1, 0.1, 0.012),
      color: WOOD,
      position: [0, 0.08, 0.184],
    },
  );
  return { body: bake(body), trim: bake(trim) };
}

/** The bungalow of a bought beach: a wooden deck under a wide thatch. */
function beachHut(): Model {
  return {
    body: bake([
      {
        geometry: box(0.4, 0.028, 0.34),
        color: PLANK,
        fade: "#a97a48",
        position: [0, 0.014, 0],
      },
      ...[-1, 1].flatMap((x) =>
        [-1, 1].map(
          (z): Part => ({
            geometry: tube(0.01, 0.012, 0.15, 6),
            color: "#a97a48",
            position: [x * 0.165, 0.1, z * 0.135],
          }),
        ),
      ),
      block(0.26, 0.15, 0.2, 0.028),
      ...panes({
        width: 0.26,
        depth: 0.2,
        rows: [0.112],
        front: [-0.26, 0.26],
        side: [0],
        pane: [0.052, 0.05],
      }),
      {
        geometry: box(0.054, 0.095, 0.012),
        color: WOOD,
        position: [0, 0.075, 0.104],
      },
    ]),
    trim: bake([
      {
        geometry: hipRoof(0.42, 0.085, 0.36, 0.56),
        color: "#ffffff",
        position: [0, 0.17, 0],
      },
      {
        geometry: hipRoof(0.27, 0.085, 0.23, 0.16),
        color: "#ececec",
        position: [0, 0.243, 0],
      },
    ]),
  };
}

export const LOT_MODELS = {
  claim: 32,
  house: 96,
  hotel: 32,
  landmark: 32,
  hut: 32,
} as const;
/** What stands on the lots around the board. */
export function lotModels(): Record<keyof typeof LOT_MODELS, Model> {
  return {
    claim: claim(1),
    house: smallHouse(),
    hotel: hotel(),
    landmark: landmark(),
    hut: beachHut(),
  };
}

// ── The town in the center ────────────────────────────────────────────────

/** The pale slab under every town building; its plot is outlined in print. */
const slab = (color = STONE): Part => ({
  geometry: box(0.32, 0.026, 0.36),
  color,
  position: [0, 0.013, 0],
});

/** A four-storey block of flats with balconies and a roof terrace. */
function apartments(): Model {
  const [width, depth, height, base] = [0.27, 0.29, 0.37, 0.026];
  const floors = [0, 1, 2, 3].map((floor) => base + 0.05 + floor * 0.09);
  return {
    body: bake([
      slab(),
      block(width, height, depth, base),
      ...panes({
        width,
        depth,
        rows: floors,
        front: [-0.24, 0.24],
        side: [-0.26, 0.26],
        pane: [0.056, 0.05],
      }),
      ...floors.slice(1).map(
        (y): Part => ({
          geometry: box(width * 0.86, 0.014, 0.036),
          color: SHADE,
          position: [0, y - 0.032, depth / 2 + 0.016],
        }),
      ),
      {
        geometry: box(0.09, 0.05, 0.09),
        color: IVORY,
        position: [-0.05, base + height + 0.05, -0.05],
      },
    ]),
    trim: bake([
      {
        geometry: box(width + 0.026, 0.036, depth + 0.026),
        color: "#ffffff",
        position: [0, base + height + 0.014, 0],
      },
    ]),
  };
}

/** A hotel tower on its glazed podium, with the lot hotel's golden finial. */
function hotelTower(): Model {
  const base = 0.026;
  const podium = 0.1;
  const [width, depth, height] = [0.22, 0.24, 0.38];
  const top = base + podium + height;
  return {
    body: bake([
      slab(),
      block(0.3, podium, 0.33, base),
      ...panes({
        width: 0.3,
        depth: 0.33,
        rows: [base + 0.05],
        front: [-0.3, 0, 0.3],
        side: [-0.3, 0, 0.3],
        pane: [0.07, 0.056],
      }),
      block(width, height, depth, base + podium),
      ...panes({
        width,
        depth,
        rows: [0, 1, 2, 3].map((row) => base + podium + 0.05 + row * 0.092),
        front: [-0.24, 0.24],
        side: [-0.25, 0.25],
        pane: [0.052, 0.054],
      }),
      {
        geometry: ball(0.02, 6),
        color: GOLD,
        position: [0, top + 0.12, 0],
      },
    ]),
    trim: bake([
      {
        geometry: box(0.314, 0.018, 0.344),
        color: "#ffffff",
        position: [0, base + podium + 0.005, 0],
      },
      {
        geometry: box(width + 0.03, 0.022, depth + 0.03),
        color: "#dcdcdc",
        position: [0, top + 0.01, 0],
      },
      {
        geometry: hipRoof(width + 0.02, 0.085, depth + 0.02, 0.36),
        color: "#ffffff",
        position: [0, top + 0.02, 0],
      },
    ]),
  };
}

/** The landmark tower of saved rooms. */
function townLandmark(): Model {
  const base = 0.026;
  const body: Part[] = [slab()];
  const trim: Part[] = [];
  let y = base;
  for (const [width, depth, height, rows] of [
    [0.3, 0.32, 0.12, 1],
    [0.22, 0.23, 0.24, 3],
    [0.14, 0.15, 0.1, 1],
  ]) {
    body.push(
      block(width, height, depth, y),
      ...panes({
        width,
        depth,
        rows: Array.from(
          { length: rows },
          (_, row) => y + ((row + 0.5) * height) / rows,
        ),
        front: [-0.24, 0.24],
        side: [-0.24, 0.24],
        pane: [0.044, 0.048],
      }),
    );
    y += height;
    trim.push({
      geometry: hipRoof(width + 0.03, 0.026, depth + 0.03, 0.84),
      color: "#ffffff",
      position: [0, y, 0],
    });
    y += 0.016;
  }
  body.push({
    geometry: tube(0.002, 0.022, 0.12, 10),
    color: GOLD,
    position: [0, y + 0.065, 0],
  });
  return { body: bake(body), trim: bake(trim) };
}

/** A resort's plot: a pool in its deck, two loungers and a parasol. */
function pool(): Model {
  return {
    body: bake([
      slab("#efd9ae"),
      {
        geometry: box(0.21, 0.012, 0.25),
        color: IVORY,
        position: [0.035, 0.03, 0.03],
      },
      {
        geometry: box(0.18, 0.006, 0.22),
        color: "#5fc8e0",
        position: [0.035, 0.0345, 0.03],
      },
      ...[-0.02, 0.09].map(
        (z): Part => ({
          geometry: box(0.03, 0.014, 0.08),
          color: "#fffaf0",
          position: [-0.115, 0.036, z],
        }),
      ),
      {
        geometry: tube(0.006, 0.006, 0.2, 6),
        color: "#fffaf0",
        position: [-0.09, 0.12, -0.12],
      },
    ]),
    trim: bake([
      {
        geometry: tube(0.004, 0.085, 0.05, 10),
        color: "#ffffff",
        position: [-0.075, 0.225, -0.095],
      },
    ]),
  };
}

export const TOWN_MODELS = {
  claim: 32,
  house: 32,
  townHouse: 32,
  apartments: 32,
  hotelTower: 32,
  landmark: 32,
  pool: 32,
} as const;
export type TownModel = keyof typeof TOWN_MODELS;
/** The town's answer to each building level, 0 to 5. */
export const TOWN_LEVELS: readonly TownModel[] = [
  "claim",
  "house",
  "townHouse",
  "apartments",
  "hotelTower",
  "landmark",
];
export function townModels(): Record<TownModel, Model> {
  return {
    claim: claim(0.72),
    house: smallHouse(),
    townHouse: gabledHouse({
      width: 0.25,
      depth: 0.27,
      wall: 0.29,
      rise: 0.11,
      rows: [0.1, 0.22],
    }),
    apartments: apartments(),
    hotelTower: hotelTower(),
    landmark: townLandmark(),
    pool: pool(),
  };
}

// ── Plants and beach ──────────────────────────────────────────────────────

/**
 * A rounded tree crown, one unit in radius and centred on its trunk; the
 * instance colour is its green.
 */
export function crownGeometry() {
  const leaves = (position: Vec3, radius: number): Part => ({
    geometry: new THREE.IcosahedronGeometry(radius, 1),
    color: "#ffffff",
    fade: "#c3d6b2",
    position,
  });
  return bake([
    leaves([0, -0.1, 0], 0.84),
    leaves([0.16, 0.42, -0.1], 0.58),
    leaves([-0.38, -0.24, 0.32], 0.5),
  ]);
}

/** Coral and ivory canvas on a thin pole: it says "beach" on every shore. */
export function parasolGeometry() {
  return bake([
    {
      geometry: tube(0.012, 0.012, 0.42, 6),
      color: "#fffaf0",
      position: [0, 0.21, 0],
    },
    ...Array.from(
      { length: 8 },
      (_, panel): Part => ({
        geometry: new THREE.CylinderGeometry(
          0.012,
          0.24,
          0.1,
          2,
          1,
          false,
          (panel * Math.PI) / 4,
          Math.PI / 4,
        ),
        color: panel % 2 ? "#fff6e6" : CORAL,
        position: [0, 0.41, 0],
      }),
    ),
    {
      geometry: ball(0.018, 6),
      color: "#fffaf0",
      position: [0, 0.465, 0],
    },
  ]);
}

/** An arched palm leaf along +x, wide in the middle, with a raised rib. */
function palmLeaf(length: number, width: number) {
  const leaf = new THREE.PlaneGeometry(1, 1, 7, 2)
    .rotateX(-Math.PI / 2)
    .translate(0.5, 0, 0);
  const position = leaf.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const along = position.getX(vertex);
    const across = position.getZ(vertex);
    const spread = Math.sin(Math.PI * along ** 0.65) * 0.94 + 0.06;
    position.setXYZ(
      vertex,
      along * length * (1 - 0.14 * along * along),
      (0.42 * along - 0.95 * along * along) * length -
        Math.abs(across) * width * 0.5,
      across * width * spread,
    );
  }
  leaf.computeVertexNormals();
  return leaf;
}

/** A leaning palm: a ringed trunk, eight drooping leaves and two coconuts. */
export function palmParts(at: Vec3, scale: number, turn: number): Part[] {
  const root = new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn),
    new THREE.Vector3(scale, scale, scale),
  );
  const local = new THREE.Object3D();
  const place = (position: Vec3, rotation: Vec3 = [0, 0, 0]) => {
    local.position.set(...position);
    local.rotation.set(...rotation, "YXZ");
    local.updateMatrix();
    return root.clone().multiply(local.matrix);
  };
  const rings = 6;
  // The trunk bends as it climbs; each ring sits on the previous one.
  const bend = (ring: number) => 0.12 * (ring / rings) ** 1.8;
  const height = 0.7;
  const parts: Part[] = [];
  for (let ring = 0; ring < rings; ring++) {
    const lean = Math.atan2(bend(ring + 1) - bend(ring), height / rings);
    parts.push({
      geometry: tube(0.05 - ring * 0.003, 0.04 - ring * 0.003, 0.125, 9),
      color: ring % 2 ? "#b9824a" : "#c99457",
      matrix: place(
        [(bend(ring) + bend(ring + 1)) / 2, ((ring + 0.5) * height) / rings, 0],
        [0, 0, -lean],
      ),
    });
  }
  const crown: Vec3 = [bend(rings), height + 0.01, 0];
  for (let leaf = 0; leaf < 8; leaf++)
    parts.push({
      geometry: palmLeaf(leaf % 2 ? 0.33 : 0.38, 0.13),
      color: leaf % 2 ? "#57a34e" : "#7cbd4c",
      fade: "#3f8a45",
      matrix: place(crown, [0, (leaf * Math.PI) / 4 + 0.2, 0]),
    });
  for (const side of [-1, 1])
    parts.push({
      geometry: ball(0.034, 7),
      color: "#7a4d2b",
      matrix: place([crown[0] + side * 0.035, height - 0.03, 0.04]),
    });
  return parts;
}

// ── Pawns ─────────────────────────────────────────────────────────────────

const HEAD = { y: 0.5, radius: 0.155 } as const;

function lathe(points: readonly (readonly [number, number])[], segments = 16) {
  return new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );
}

/** A round dome that covers the head from `y` up. */
function cap(radius: number, y: number, height: number): Part["geometry"] {
  return new THREE.SphereGeometry(radius, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2)
    .scale(1, height / radius, 1)
    .translate(0, y, 0);
}

/** Each seat's hat. It always covers the whole top of the head. */
export function hatParts(seat: Seat, color: string): Part[] {
  switch (seat) {
    case 0:
      // A cap whose raised visor leaves the face open to the high camera.
      return [
        { geometry: cap(0.168, 0.54, 0.145), color },
        {
          geometry: tube(0.112, 0.116, 0.018, 16),
          color,
          position: [0, 0.566, 0.092],
          rotation: [-0.16, 0, 0],
        },
        { geometry: ball(0.02, 6), color: IVORY, position: [0, 0.687, 0] },
      ];
    case 1:
      // A woollen hat with a turned-up edge and a pompon.
      return [
        { geometry: cap(0.166, 0.54, 0.15), color },
        {
          geometry: tube(0.172, 0.174, 0.045, 16),
          color: IVORY,
          position: [0, 0.545, 0],
        },
        { geometry: ball(0.042, 8), color: IVORY, position: [0, 0.71, 0] },
      ];
    case 2:
      // A pointed hat with a round brim.
      return [
        {
          geometry: tube(0.215, 0.22, 0.02, 16),
          color,
          position: [0, 0.565, 0],
        },
        {
          geometry: tube(0.012, 0.168, 0.2, 16),
          color,
          position: [0, 0.675, 0],
        },
        {
          geometry: tube(0.147, 0.168, 0.026, 16),
          color: IVORY,
          position: [0, 0.592, 0],
        },
        { geometry: ball(0.032, 8), color: IVORY, position: [0, 0.785, 0] },
      ];
    case 3:
      // A top hat with its ribbon.
      return [
        {
          geometry: tube(0.212, 0.218, 0.02, 16),
          color,
          position: [0, 0.57, 0],
        },
        {
          geometry: tube(0.156, 0.146, 0.12, 16),
          color,
          position: [0, 0.638, 0],
        },
        {
          geometry: tube(0.151, 0.15, 0.036, 16),
          color: IVORY,
          position: [0, 0.6, 0],
        },
      ];
    default: {
      const missing: never = seat;
      throw new Error(`No hat for seat ${missing}`);
    }
  }
}

/**
 * A player's figurine, facing +z: one mesh in its own colours. Its base sits
 * 0.03 below the origin, where the scene's pawn positions expect it.
 */
export function pawnGeometry(seat: Seat, color: string) {
  const shade = `#${new THREE.Color(color).multiplyScalar(0.74).getHexString()}`;
  return bake([
    {
      geometry: lathe([
        [0, -0.03],
        [0.2, -0.03],
        [0.203, 0.012],
        [0.19, 0.036],
        [0, 0.036],
      ]),
      color,
    },
    {
      geometry: tube(0.156, 0.156, 0.02, 16),
      color: IVORY,
      position: [0, 0.042, 0],
    },
    // A bean-shaped coat over two dark shoes.
    ...[-1, 1].map(
      (side): Part => ({
        geometry: ball(0.06, 7),
        color: "#294758",
        position: [side * 0.062, 0.075, 0.05],
        scale: [0.9, 0.62, 1.25],
      }),
    ),
    {
      geometry: lathe([
        [0, 0.08],
        [0.112, 0.08],
        [0.137, 0.105],
        [0.145, 0.16],
        [0.138, 0.235],
        [0.115, 0.315],
        [0.082, 0.375],
        [0, 0.39],
      ]),
      color,
      fade: shade,
    },
    {
      geometry: new THREE.TorusGeometry(0.083, 0.024, 6, 14),
      color: IVORY,
      position: [0, 0.358, 0],
      rotation: [Math.PI / 2, 0, 0],
    },
    ...[-1, 1].flatMap((side): Part[] => [
      {
        geometry: new THREE.CapsuleGeometry(0.043, 0.14, 3, 8),
        color,
        position: [side * 0.155, 0.255, 0.012],
        rotation: [0, 0, side * 0.36],
      },
      {
        geometry: ball(0.046, 7),
        color: SKIN,
        position: [side * 0.19, 0.165, 0.02],
      },
    ]),
    {
      geometry: ball(HEAD.radius, 14),
      color: SKIN,
      position: [0, HEAD.y, 0],
    },
    ...[-1, 1].flatMap((side): Part[] => [
      {
        geometry: ball(0.02, 6),
        color: INK,
        position: [side * 0.055, 0.5, 0.143],
        scale: [1, 1.25, 0.6],
      },
      {
        geometry: ball(0.023, 6),
        color: "#f0a07c",
        position: [side * 0.096, 0.46, 0.113],
        scale: [1, 0.7, 0.5],
      },
    ]),
    {
      geometry: new THREE.TorusGeometry(0.034, 0.007, 5, 10, Math.PI),
      color: "#944f35",
      position: [0, 0.462, 0.148],
      rotation: [0.2, 0, Math.PI],
    },
    ...hatParts(seat, color),
  ]);
}

/** Highest point of the head, which every hat must cover. */
export const HEAD_TOP = HEAD.y + HEAD.radius;

// ── Money ─────────────────────────────────────────────────────────────────

/** Share of the note texture's height taken by the strip of paper edges. */
export const NOTE_EDGE = 0.2;

/** Maps a box's top onto the printed note and its other faces onto paper edges. */
function noteBox(width: number, height: number, depth: number) {
  const geometry = box(width, height, depth);
  const uv = geometry.getAttribute("uv");
  // A box lists its faces as +x, -x, +y, -y, +z, -z, four corners each.
  for (let corner = 0; corner < uv.count; corner++) {
    const top = Math.floor(corner / 4) === 2;
    const v = uv.getY(corner);
    uv.setY(corner, top ? NOTE_EDGE + v * (1 - NOTE_EDGE) : v * NOTE_EDGE);
  }
  return geometry;
}

/** A bundle of notes that were not quite squared up; its texture is the note. */
export function notesGeometry() {
  return bake(
    [
      { y: -0.04, turn: 0.014, x: 0.004 },
      { y: 0, turn: -0.02, x: -0.006 },
      { y: 0.04, turn: 0.008, x: 0.003 },
    ].map(
      ({ y, turn, x }): Part => ({
        geometry: noteBox(0.94, 0.038, 0.48),
        position: [x, y, 0],
        rotation: [0, turn, 0],
      }),
    ),
    ["uv"],
  );
}

/** The paper strap around a bundle, tinted with its owner's colour. */
export function strapGeometry() {
  return bake([
    { geometry: box(0.17, 0.132, 0.505), color: "#ffffff" },
    ...[-1, 1].map(
      (side): Part => ({
        geometry: box(0.018, 0.138, 0.511),
        color: "#c4c4c4",
        position: [side * 0.066, 0, 0],
      }),
    ),
  ]);
}

/** A thick coin with a raised rim, stamped with a star. */
export function coinGeometry() {
  const star = new THREE.Shape(
    STAR.map(([x, y]) => new THREE.Vector2(x * 0.066, y * 0.066)),
  );
  return bake([
    {
      geometry: lathe(
        [
          [0.112, -0.022],
          [0.118, 0.014],
          [0.108, 0.022],
          [0.09, 0.022],
        ],
        14,
      ),
      color: GOLD,
      fade: "#d8982c",
    },
    // The stamp is flat: it is a few pixels wide, so it needs no depth.
    {
      geometry: new THREE.CircleGeometry(0.092, 14).rotateX(-Math.PI / 2),
      color: "#e9ab38",
      position: [0, 0.018, 0],
    },
    {
      geometry: new THREE.ShapeGeometry(star).rotateX(-Math.PI / 2),
      color: "#ffe39a",
      position: [0, 0.021, 0],
    },
  ]);
}

// ── Town life ─────────────────────────────────────────────────────────────

/** A little car along +x: the trim takes its paint, the body stays as is. */
export function carModel(): Model {
  return {
    trim: bake([
      {
        geometry: new RoundedBoxGeometry(0.172, 0.042, 0.088, 1, 0.012),
        color: "#ffffff",
        position: [0, 0.037, 0],
      },
      {
        geometry: box(0.084, 0.014, 0.074),
        color: "#ffffff",
        position: [-0.012, 0.09, 0],
      },
    ]),
    body: bake([
      {
        geometry: box(0.09, 0.032, 0.07),
        color: "#35546a",
        position: [-0.012, 0.07, 0],
      },
      ...[-1, 1].flatMap((x) =>
        [-1, 1].map(
          (z): Part => ({
            geometry: tube(0.02, 0.02, 0.016, 8).rotateX(Math.PI / 2),
            color: "#2d3438",
            position: [x * 0.052, 0.02, z * 0.038],
          }),
        ),
      ),
      ...[-1, 1].flatMap((z): Part[] => [
        {
          geometry: box(0.006, 0.012, 0.018),
          color: "#fff4c2",
          position: [0.085, 0.04, z * 0.027],
        },
        {
          geometry: box(0.006, 0.012, 0.018),
          color: "#e2574a",
          position: [-0.085, 0.04, z * 0.027],
        },
      ]),
    ]),
  };
}

/** The turning part of the big wheel, square to z. */
export function wheelGeometry(radius: number) {
  return bake([
    {
      geometry: new THREE.TorusGeometry(radius, 0.013, 5, 32),
      color: "#e2574a",
    },
    {
      geometry: new THREE.TorusGeometry(radius * 0.55, 0.008, 4, 20),
      color: IVORY,
    },
    ...Array.from(
      { length: 4 },
      (_, spoke): Part => ({
        geometry: box(radius * 2, 0.012, 0.012),
        color: IVORY,
        rotation: [0, 0, (spoke * Math.PI) / 4],
      }),
    ),
    {
      geometry: tube(0.035, 0.035, 0.11, 12),
      color: GOLD,
      rotation: [Math.PI / 2, 0, 0],
    },
  ]);
}

/** The four legs holding the big wheel's hub. */
export function wheelLegsGeometry(hub: number) {
  const spread = 0.17;
  return bake(
    [-1, 1].flatMap((front) =>
      [-1, 1].map(
        (side): Part => ({
          geometry: box(0.022, Math.hypot(spread, hub), 0.022),
          color: IVORY,
          position: [(side * spread) / 2, hub / 2, front * 0.045],
          rotation: [0, 0, side * Math.atan2(spread, hub)],
        }),
      ),
    ),
  );
}

/** A gondola hanging from the wheel's rim; the instance colour paints it. */
export function gondolaGeometry() {
  return bake([
    {
      geometry: box(0.072, 0.03, 0.062),
      color: "#ffffff",
      position: [0, -0.02, 0],
    },
    {
      geometry: box(0.058, 0.024, 0.05),
      color: "#6f7f86",
      position: [0, 0.006, 0],
    },
    {
      geometry: hipRoof(0.082, 0.022, 0.072, 0.4),
      color: "#f4f4f4",
      position: [0, 0.016, 0],
    },
  ]);
}

/** The carousel without its horses: a striped canopy over a round stage. */
export function carouselGeometry() {
  return bake([
    {
      geometry: tube(0.2, 0.21, 0.04, 24),
      color: IVORY,
      position: [0, 0.02, 0],
    },
    {
      geometry: tube(0.025, 0.025, 0.32, 10),
      color: GOLD,
      position: [0, 0.18, 0],
    },
    ...Array.from(
      { length: 12 },
      (_, panel): Part => ({
        geometry: new THREE.CylinderGeometry(
          0.008,
          0.22,
          0.1,
          2,
          1,
          true,
          (panel * Math.PI) / 6,
          Math.PI / 6,
        ),
        color: panel % 2 ? IVORY : "#e2574a",
        position: [0, 0.36, 0],
      }),
    ),
    {
      geometry: tube(0.218, 0.218, 0.024, 24),
      color: "#f6e3b4",
      position: [0, 0.3, 0],
    },
  ]);
}

/** A wooden horse on its golden pole, facing +z. */
export function horseGeometry() {
  return bake([
    { geometry: box(0.026, 0.03, 0.074), color: "#fff2d6" },
    {
      geometry: box(0.018, 0.04, 0.02),
      color: "#fff2d6",
      position: [0, 0.026, 0.034],
      rotation: [0.4, 0, 0],
    },
    {
      geometry: box(0.03, 0.01, 0.026),
      color: "#e2574a",
      position: [0, 0.018, -0.004],
    },
    {
      geometry: tube(0.004, 0.004, 0.2, 5),
      color: GOLD,
      position: [0, 0.03, 0],
    },
  ]);
}

/** A sailing boat with its bow toward +z. */
export function boatGeometry() {
  const sail = new THREE.Shape();
  sail.moveTo(0, 0);
  sail.lineTo(0.075, 0);
  sail.lineTo(0, 0.13);
  sail.closePath();
  const cloth = new THREE.ExtrudeGeometry(sail, {
    depth: 0.006,
    bevelEnabled: false,
  }).rotateY(Math.PI / 2);
  return bake([
    {
      geometry: ball(0.5, 9),
      color: "#fffaf0",
      fade: "#d9694f",
      scale: [0.056, 0.05, 0.13],
      position: [0, 0.014, 0],
    },
    {
      geometry: tube(0.004, 0.004, 0.16, 5),
      color: WOOD,
      position: [0, 0.1, 0.012],
    },
    { geometry: cloth, color: "#ffcb55", position: [-0.003, 0.045, 0.006] },
  ]);
}

/** The helicopter without its rotor, nose along +x. */
export function helicopterGeometry() {
  return bake([
    {
      geometry: ball(1, 10),
      color: "#ffcb55",
      position: [0, 0.07, 0],
      scale: [0.09, 0.056, 0.058],
    },
    {
      geometry: ball(1, 10),
      color: "#3d6277",
      position: [0.042, 0.078, 0],
      scale: [0.054, 0.042, 0.05],
    },
    {
      geometry: tube(0.008, 0.018, 0.14, 8).rotateZ(Math.PI / 2),
      color: "#ffcb55",
      position: [-0.13, 0.08, 0],
    },
    {
      geometry: box(0.026, 0.052, 0.008),
      color: "#e2574a",
      position: [-0.198, 0.098, 0],
    },
    {
      geometry: tube(0.006, 0.006, 0.03, 6),
      color: "#5c6b74",
      position: [0, 0.133, 0],
    },
    ...[-1, 1].map(
      (side): Part => ({
        geometry: box(0.16, 0.008, 0.01),
        color: "#5c6b74",
        position: [0, 0.006, side * 0.045],
      }),
    ),
  ]);
}

export function rotorGeometry() {
  return bake(
    [0, Math.PI / 2].map(
      (turn): Part => ({
        geometry: box(0.3, 0.005, 0.018),
        color: "#3f4b52",
        rotation: [0, turn, 0],
      }),
    ),
  );
}

/** A round basin with its water, around a small pedestal. */
export function basinGeometry() {
  return bake([
    {
      geometry: lathe(
        [
          [0, 0],
          [0.082, 0],
          [0.082, 0.032],
          [0.068, 0.032],
          [0.066, 0.02],
          [0, 0.02],
        ],
        16,
      ),
      color: "#efe7d6",
    },
    {
      geometry: tube(0.066, 0.066, 0.004, 14),
      color: "#6fcfe6",
      position: [0, 0.022, 0],
    },
    {
      geometry: tube(0.012, 0.02, 0.05, 10),
      color: "#e2d7c2",
      position: [0, 0.03, 0],
    },
  ]);
}

/** Water rising from y = 0 and falling back as a small umbrella. */
export function jetGeometry() {
  return lathe(
    [
      [0.007, 0],
      [0.006, 0.07],
      [0.016, 0.1],
      [0.034, 0.098],
      [0.046, 0.07],
      [0.05, 0.034],
    ],
    14,
  );
}
