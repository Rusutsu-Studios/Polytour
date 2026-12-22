import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GOLD, prism } from "../models.js";
import { archway } from "./faro.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const GRANITE = "#d6d0c2";
const GRANITE_SHADE = "#9d978a";
const GATEWAY = "#3f3a37";
const RED = "#c0452f";
const GREEN = "#2f8272";
const PLASTER = "#fffcf4";

export type SweptRoof = {
  /** Along x and z, at the eaves. */
  readonly size: readonly [number, number];
  /** The same where the slopes end: 0 is a ridge. */
  readonly top: readonly [number, number];
  readonly rise: number;
  /** How far the corners turn up. */
  readonly lift: number;
  /** Depth of the board under the tiles. */
  readonly eave: number;
  /** Where the slopes bend along an eave, from its middle (0) to a corner (1). */
  readonly bends: readonly number[];
  /** Where they bend on the way up, from the eave (0) to the top (1). */
  readonly folds: readonly number[];
};

const UP = new THREE.Vector3(0, 1, 0);

/** A point of a slope: `along` its eave from -1 to 1, `rise` from 0 to 1. */
function onSlope(roof: SweptRoof, side: number, along: number, rise: number) {
  const [across, out] = side % 2 ? [1, 0] : [0, 1];
  const reach = (axis: number) =>
    THREE.MathUtils.lerp(roof.size[axis], roof.top[axis], rise) / 2;
  const sag = rise * (0.55 + 0.45 * rise);
  const turn = roof.lift * Math.abs(along) ** 3 * (1 - rise) ** 2;
  return new THREE.Vector3(
    along * reach(across),
    roof.rise * sag + turn,
    reach(out),
  ).applyAxisAngle(UP, (side * Math.PI) / 2);
}

/**
 * A tiled roof of East Asia with its eaves on y = 0: the slopes sag and the
 * corners turn up. The tiles are trim and the board under them is body. A roof
 * without a ridge is open at its top, for the storey above to fill.
 */
export function sweptRoof(roof: SweptRoof) {
  const tiles: THREE.Vector3[] = [];
  const board: THREE.Vector3[] = [];
  const middle = new THREE.Vector3(0, -roof.eave, 0);
  const lower = (point: THREE.Vector3) =>
    point.clone().setY(point.y - roof.eave);
  const turns = [...roof.bends.map((bend) => -bend).reverse(), ...roof.bends];
  for (let side = 0; side < 4; side++)
    for (let turn = 1; turn < turns.length; turn++) {
      const at = (step: number, rise: number) =>
        onSlope(roof, side, turns[turn - 1 + step], rise);
      for (let fold = 1; fold < roof.folds.length; fold++) {
        const [from, to] = [roof.folds[fold - 1], roof.folds[fold]];
        tiles.push(at(0, from), at(1, from), at(1, to));
        // The ends of a ridge are points.
        if (at(0, to).distanceTo(at(1, to)) > 1e-6)
          tiles.push(at(0, from), at(1, to), at(0, to));
      }
      const [left, right] = [at(0, 0), at(1, 0)];
      board.push(lower(left), lower(right), right);
      board.push(lower(left), right, left);
      board.push(lower(right), lower(left), middle);
    }
  const solid = (points: THREE.Vector3[]) =>
    facet(new THREE.BufferGeometry().setFromPoints(points));
  return { tiles: solid(tiles), board: solid(board) };
}

/** The white plaster ribs on the four hips of a roof standing on `y`. */
function ribs(roof: SweptRoof, y: number): Part[] {
  return [0, 1, 2, 3].flatMap((side) =>
    roof.folds.slice(1).map((to, fold): Part => {
      const [low, high] = [roof.folds[fold], to].map((rise) =>
        onSlope(roof, side, 1, rise).add(new THREE.Vector3(0, y + 0.004, 0)),
      );
      return {
        geometry: box(0.018, 0.02, low.distanceTo(high)),
        color: PLASTER,
        matrix: new THREE.Matrix4()
          .lookAt(high, low, UP)
          .setPosition(low.add(high).multiplyScalar(0.5)),
      };
    }),
  );
}

type Hall = {
  readonly width: number;
  readonly height: number;
  readonly depth: number;
  /** Height of its floor. */
  readonly y: number;
};

/** A timber hall: green shutters between red columns, on all four sides. */
function hall({ width, height, depth, y }: Hall): Part[] {
  const shutter = (wall: number, bays: number) =>
    new THREE.PlaneGeometry(wall / bays - 0.026, height - 0.026);
  const middle = y + height / 2 + 0.008;
  const parts: Part[] = [
    {
      geometry: box(width, height, depth),
      color: RED,
      position: [0, y + height / 2, 0],
    },
  ];
  for (const face of [-1, 1]) {
    for (const bay of [-2, -1, 0, 1, 2])
      parts.push({
        geometry: shutter(width, 5),
        color: GREEN,
        position: [(bay * width) / 5, middle, face * (depth / 2 + 0.003)],
        rotation: [0, face < 0 ? Math.PI : 0, 0],
      });
    for (const bay of [-0.5, 0.5])
      parts.push({
        geometry: shutter(depth, 2),
        color: GREEN,
        position: [face * (width / 2 + 0.003), middle, (bay * depth) / 2],
        rotation: [0, (face * Math.PI) / 2, 0],
      });
  }
  return parts;
}

/** A royal gate: a granite base under a timber hall with two swept roofs. */
export function seoul(): Model {
  const wall = { width: 0.6, height: 0.125, depth: 0.28 };
  const terrace = PLINTH_TOP + wall.height;
  const lower: SweptRoof = {
    size: [0.58, 0.32],
    top: [0.37, 0.13],
    rise: 0.055,
    lift: 0.03,
    eave: 0.014,
    bends: [0.3, 0.7, 1],
    folds: [0, 1],
  };
  const upper: SweptRoof = {
    size: [0.51, 0.28],
    top: [0.25, 0],
    rise: 0.1,
    lift: 0.036,
    eave: 0.014,
    bends: [0.3, 0.7, 1],
    folds: [0, 0.45, 1],
  };
  const ground = { width: 0.47, height: 0.105, depth: 0.21, y: terrace };
  const lowerEave = ground.y + ground.height;
  const storey = {
    width: 0.4,
    height: 0.096,
    depth: 0.16,
    y: lowerEave + 0.04,
  };
  const upperEave = storey.y + storey.height;
  const ridge = upperEave + upper.rise;
  const stub = { x: 0.35, width: 0.11, height: 0.08, depth: 0.06 };
  const roofs = [
    { ...sweptRoof(lower), y: lowerEave },
    { ...sweptRoof(upper), y: upperEave },
  ];
  return hotelModel(
    [
      {
        geometry: archway(wall, { width: 0.13, height: 0.105 }),
        color: GRANITE,
        fade: GRANITE_SHADE,
        position: [0, PLINTH_TOP, 0],
      },
      {
        geometry: box(0.14, 0.106, wall.depth - 0.05),
        color: GATEWAY,
        position: [0, PLINTH_TOP + 0.053, 0],
      },
      ...[-1, 1].flatMap((side): Part[] => [
        // A parapet runs around the terrace.
        {
          geometry: box(wall.width + 0.012, 0.028, 0.02),
          color: PLASTER,
          position: [0, terrace + 0.012, side * (wall.depth / 2 - 0.006)],
        },
        {
          geometry: box(0.02, 0.028, wall.depth - 0.02),
          color: PLASTER,
          position: [side * (wall.width / 2 - 0.004), terrace + 0.012, 0],
        },
        // The city wall runs on to both sides.
        {
          geometry: box(stub.width, stub.height, stub.depth),
          color: GRANITE,
          fade: GRANITE_SHADE,
          position: [side * stub.x, PLINTH_TOP + stub.height / 2, 0],
        },
      ]),
      ...hall(ground),
      ...hall(storey),
      ...roofs.map(
        ({ board, y }): Part => ({
          geometry: board,
          color: GREEN,
          position: [0, y, 0],
        }),
      ),
      ...ribs(lower, lowerEave),
      ...ribs(upper, upperEave),
      {
        geometry: box(upper.top[0] + 0.03, 0.026, 0.024),
        color: PLASTER,
        position: [0, ridge + 0.008, 0],
      },
      ...[-1, 1].map(
        (side): Part => ({
          geometry: box(0.026, 0.028, 0.026),
          color: PLASTER,
          position: [side * (upper.top[0] / 2 + 0.012), ridge + 0.026, 0],
        }),
      ),
      // The golden board between the roofs, left blank.
      {
        geometry: box(0.08, 0.05, 0.018),
        color: GOLD,
        position: [0, storey.y + 0.018, storey.depth / 2 + 0.03],
        rotation: [0.25, 0, 0],
      },
    ],
    [
      ...roofs.map(
        ({ tiles, y }): Part => ({
          geometry: tiles,
          color: "#ffffff",
          position: [0, y, 0],
        }),
      ),
      ...[-1, 1].map(
        (side): Part => ({
          geometry: prism(),
          color: "#ffffff",
          position: [side * stub.x, PLINTH_TOP + stub.height, 0],
          rotation: [0, Math.PI / 2, 0],
          scale: [stub.depth + 0.044, 0.034, stub.width + 0.012],
        }),
      ),
    ],
  );
}
