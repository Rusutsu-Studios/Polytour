import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GLASS, GOLD, hipRoof, prism } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const SAND = "#f0e2c4";
const SAND_SHADE = "#d3bf98";
const LEDGE = "#fbf1da";
const HOLLOW = "#5a4c3f";
const PATINA = "#a3c4b4";
const PATINA_SHADE = "#5f8b7d";
const QUARTER = Math.PI / 2;

// The church runs along x: two towers at +x, then the nave and its aisles, and a
// lower choir at -x.
const TOWER = { x: 0.215, z: 0.088, width: 0.108, height: 0.42 };
const NAVE = { x: -0.02, length: 0.44, depth: 0.15, height: 0.2, rise: 0.095 };
const AISLE = { x: -0.045, length: 0.39, depth: 0.062, height: 0.11 };
const CHOIR = { x: -0.29, length: 0.12, depth: 0.12, height: 0.15 };
/** The eight-sided top of a tower nearly fills the square below it. */
const DRUM = { r: 0.055, height: 0.082 };

/** A flat round-headed opening facing +z, standing on y = 0. */
function arch(width: number, height: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.absarc(0, height - width / 2, width / 2, 0, Math.PI);
  return new THREE.ShapeGeometry(shape, 3);
}

/** The same opening on the wall of a tower or a drum, seen from its middle. */
function opening(
  [x, y, z]: readonly [number, number, number],
  side: number,
  reach: number,
  [width, height]: readonly [number, number],
  color = HOLLOW,
): Part {
  const angle = side * QUARTER;
  return {
    geometry: arch(width, height),
    color,
    position: [x + Math.sin(angle) * reach, y, z + Math.cos(angle) * reach],
    rotation: [0, angle, 0],
  };
}

/** A pepper pot: an eight-sided dome under a slender point. */
function dome() {
  const outline = [
    [0.061, 0],
    [0.057, 0.034],
    [0.04, 0.068],
    [0.012, 0.096],
    [0.004, 0.15],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  return facet(new THREE.LatheGeometry(outline, 8, Math.PI / 8));
}

function tower(z: number): Part[] {
  const { x, width, height } = TOWER;
  const top = PLINTH_TOP + height;
  const wall = width / 2 + 0.003;
  const face = DRUM.r * Math.cos(Math.PI / 8) + 0.002;
  const sides = [0, 1, 2, 3];
  return [
    {
      geometry: box(width, height, width),
      color: SAND,
      fade: SAND_SHADE,
      position: [x, PLINTH_TOP + height / 2, z],
    },
    ...[0.13, 0.27, height - 0.004].map(
      (y): Part => ({
        geometry: box(width + 0.014, 0.018, width + 0.014),
        color: LEDGE,
        position: [x, PLINTH_TOP + y, z],
      }),
    ),
    ...sides.flatMap((side) => [
      opening([x, PLINTH_TOP + 0.297, z], side, wall, [0.052, 0.092]),
      opening([x, top + 0.014, z], side, face, [0.026, 0.058]),
    ]),
    // Below the bells, windows only where neither nave nor twin is in the way.
    ...[1, z > 0 ? 0 : 2].map((side) =>
      opening([x, PLINTH_TOP + 0.158, z], side, wall, [0.03, 0.078], GLASS),
    ),
    {
      geometry: facet(
        new THREE.CylinderGeometry(DRUM.r, DRUM.r, DRUM.height, 8, 1, true),
      ),
      color: LEDGE,
      fade: SAND,
      position: [x, top + DRUM.height / 2, z],
      rotation: [0, Math.PI / 8, 0],
    },
    {
      geometry: dome(),
      color: PATINA,
      fade: PATINA_SHADE,
      position: [x, top + DRUM.height, z],
    },
    {
      geometry: facet(new THREE.IcosahedronGeometry(0.015, 0)),
      color: GOLD,
      position: [x, top + DRUM.height + 0.15, z],
    },
  ];
}

/** A sandstone church with a pair of domed towers. */
export function zurich(): Model {
  const eaves = PLINTH_TOP + NAVE.height;
  const back = NAVE.x - NAVE.length / 2;
  const front = NAVE.x + NAVE.length / 2;
  const aisle = NAVE.depth / 2 + AISLE.depth / 2;
  const choirEnd = CHOIR.x - CHOIR.length / 2;
  const along = [0, QUARTER, 0] as const;
  const wall = (
    [x, z]: readonly [number, number],
    length: number,
    height: number,
    depth: number,
  ): Part => ({
    geometry: box(length, height, depth),
    color: SAND,
    fade: SAND_SHADE,
    position: [x, PLINTH_TOP + height / 2, z],
  });
  return hotelModel(
    [
      wall([NAVE.x, 0], NAVE.length, NAVE.height, NAVE.depth),
      wall([CHOIR.x, 0], CHOIR.length, CHOIR.height, CHOIR.depth),
      // The west front between the towers, with its door and window.
      wall([front, 0], 0.09, NAVE.height, 0.08),
      ...[
        { y: 0, width: 0.044, height: 0.085, color: HOLLOW },
        { y: 0.108, width: 0.036, height: 0.075, color: GLASS },
      ].map(
        ({ y, width, height, color }): Part => ({
          geometry: arch(width, height),
          color,
          position: [front + 0.048, PLINTH_TOP + y, 0],
          rotation: along,
        }),
      ),
      {
        geometry: prism(),
        color: LEDGE,
        position: [back, eaves, 0],
        rotation: along,
        scale: [NAVE.depth, NAVE.rise + 0.014, 0.024],
      },
      {
        geometry: arch(0.042, 0.09),
        color: GLASS,
        position: [choirEnd - 0.003, PLINTH_TOP + 0.035, 0],
        rotation: [0, -QUARTER, 0],
      },
      ...[-1, 1].flatMap((side): Part[] => {
        const facing = [0, side < 0 ? Math.PI : 0, 0] as const;
        const outside = side * (aisle + AISLE.depth / 2 + 0.003);
        return [
          ...tower(side * TOWER.z),
          wall(
            [AISLE.x, side * aisle],
            AISLE.length,
            AISLE.height,
            AISLE.depth,
          ),
          ...[-0.14, -0.05, 0.04, 0.13].map(
            (offset): Part => ({
              geometry: arch(0.036, 0.07),
              color: GLASS,
              position: [AISLE.x + offset, PLINTH_TOP + 0.022, outside],
              rotation: facing,
            }),
          ),
          {
            geometry: arch(0.034, 0.085),
            color: GLASS,
            position: [
              CHOIR.x - 0.012,
              PLINTH_TOP + 0.035,
              side * (CHOIR.depth / 2 + 0.003),
            ],
            rotation: facing,
          },
        ];
      }),
    ],
    [
      {
        geometry: prism(),
        color: "#ffffff",
        position: [NAVE.x + 0.02, eaves, 0],
        rotation: along,
        scale: [NAVE.depth + 0.03, NAVE.rise, NAVE.length + 0.03],
      },
      // The inner half of each aisle roof is inside the nave.
      ...[-1, 1].map(
        (side): Part => ({
          geometry: prism(),
          color: "#ffffff",
          position: [
            AISLE.x,
            PLINTH_TOP + AISLE.height,
            (side * NAVE.depth) / 2,
          ],
          rotation: along,
          scale: [AISLE.depth * 2 + 0.024, 0.056, AISLE.length + 0.016],
        }),
      ),
      {
        geometry: hipRoof(
          CHOIR.length + 0.024,
          0.065,
          CHOIR.depth + 0.024,
          0.2,
        ),
        color: "#ffffff",
        position: [CHOIR.x, PLINTH_TOP + CHOIR.height, 0],
      },
    ],
  );
}
