import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GOLD, hipRoof, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const WHITE = "#fffdf8";
const WHITE_SHADE = "#ddd3c4";
const STONE = "#efe3cf";
const DARK = "#46586a";
const LAWN = "#86bb58";
const LAWN_SHADE = "#5c8f45";
const PATH = "#f4e6cb";
const TRUNK = "#a97e55";
const FROND = "#5da552";
const FROND_SHADE = "#3a7d45";

/** Top of the hill, and of the terrace on it. */
const GROUND = PLINTH_TOP + 0.034;
const TERRACE = GROUND + 0.012;
/** The house stands at the back of its lawn. */
const HOUSE_Z = -0.034;
const ROUND_X = 0.295;

/** A round wall under a dome, which closes it. */
const roundWall = (radius: number, height: number, segments: number) =>
  new THREE.CylinderGeometry(radius, radius, height, segments, 1, true);

/** Half a sphere on y = 0. */
const dome = (radius: number, segments: number, rings: number) =>
  new THREE.SphereGeometry(
    radius,
    segments,
    rings,
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  );

/** The dark opening of a telescope dome, from its top down toward +z. */
const slit = (radius: number, wide: number) =>
  new THREE.SphereGeometry(
    radius,
    1,
    4,
    Math.PI / 2 - wide / 2,
    wide,
    0.65,
    Math.PI / 2 - 0.8,
  );

/** One palm leaf: a drooping solid blade along +x from the top of the trunk. */
function frond(length: number) {
  const blade = new THREE.OctahedronGeometry(1, 0);
  const position = blade.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [x, y, z] = [
      position.getX(vertex),
      position.getY(vertex),
      position.getZ(vertex),
    ];
    const along = (x + 1) / 2;
    position.setXYZ(
      vertex,
      along * length,
      y * 0.012 + length * (0.75 * along - 1.25 * along * along),
      z * 0.024,
    );
  }
  return facet(blade);
}

/** A tall thin palm, as they line the streets. */
function palm(x: number, z: number, height: number, turn: number): Part[] {
  const leaves = 6;
  return [
    {
      geometry: tube(0.009, 0.013, height, 5),
      color: TRUNK,
      position: [x, GROUND + height / 2, z],
    },
    ...Array.from(
      { length: leaves },
      (_, leaf): Part => ({
        geometry: frond(0.085),
        color: FROND,
        fade: FROND_SHADE,
        position: [x, GROUND + height - 0.004, z],
        rotation: [0, turn + (leaf * Math.PI * 2) / leaves, 0],
      }),
    ),
  ];
}

/** Dark upright windows on the front and back of a block at `HOUSE_Z`. */
function windows(
  columns: readonly number[],
  width: number,
  height: number,
  y: number,
  depth: number,
): Part[] {
  return columns.flatMap((x) =>
    [-1, 1].map(
      (face): Part => ({
        geometry: new THREE.PlaneGeometry(width, height),
        color: DARK,
        position: [x, y, HOUSE_Z + face * (depth / 2 + 0.002)],
        rotation: [0, face > 0 ? 0 : Math.PI, 0],
      }),
    ),
  );
}

/** A white observatory with three domes on its lawn, between two palms. */
export function losAngeles(): Model {
  const hall = { width: 0.24, height: 0.12, depth: 0.172 };
  const porch = { width: 0.13, height: 0.14, depth: 0.196 };
  const wing = { height: 0.08, depth: 0.1 };
  const drum = { y: TERRACE + hall.height, radius: 0.103, height: 0.034 };
  const tower = { radius: 0.064, height: 0.11 };
  return hotelModel(
    [
      {
        geometry: hipRoof(0.75, GROUND - PLINTH_TOP, 0.27, 0.93),
        color: LAWN,
        fade: LAWN_SHADE,
        position: [0, PLINTH_TOP, 0],
      },
      {
        geometry: box(0.68, TERRACE - GROUND, 0.15),
        color: PATH,
        position: [0, (TERRACE + GROUND) / 2, HOUSE_Z],
      },
      {
        geometry: box(0.07, 0.006, 0.08),
        color: PATH,
        position: [0, GROUND + 0.002, 0.085],
      },
      // The hall and its stepped front.
      ...[hall, porch].map(
        ({ width, height, depth }): Part => ({
          geometry: box(width, height, depth),
          color: WHITE,
          fade: WHITE_SHADE,
          position: [0, TERRACE + height / 2, HOUSE_Z],
        }),
      ),
      ...windows([-0.038, 0, 0.038], 0.022, 0.1, TERRACE + 0.05, porch.depth),
      ...windows([-0.092, 0.092], 0.026, 0.066, TERRACE + 0.055, hall.depth),
      ...windows([-0.18, 0.18], 0.09, 0.034, TERRACE + 0.045, wing.depth),
      {
        geometry: roundWall(drum.radius, drum.height, 16),
        color: STONE,
        position: [0, drum.y + drum.height / 2, HOUSE_Z],
      },
      ...[-1, 1].flatMap((side): Part[] => [
        {
          geometry: box(ROUND_X - hall.width / 2, wing.height, wing.depth),
          color: WHITE,
          fade: WHITE_SHADE,
          position: [
            side * (ROUND_X + hall.width / 2) * 0.5,
            TERRACE + wing.height / 2,
            HOUSE_Z,
          ],
        },
        {
          geometry: roundWall(tower.radius, tower.height, 12),
          color: WHITE,
          fade: WHITE_SHADE,
          position: [side * ROUND_X, TERRACE + tower.height / 2, HOUSE_Z],
        },
        {
          geometry: slit(tower.radius + 0.002, 0.62),
          color: DARK,
          position: [side * ROUND_X, TERRACE + tower.height, HOUSE_Z],
        },
      ]),
      // The obelisk on the lawn.
      {
        geometry: tube(0.026, 0.03, 0.016, 6),
        color: STONE,
        position: [0, GROUND + 0.012, 0.095],
      },
      {
        geometry: facet(tube(0.009, 0.017, 0.11, 4)),
        color: WHITE,
        position: [0, GROUND + 0.072, 0.095],
      },
      {
        geometry: facet(new THREE.OctahedronGeometry(0.02, 0)),
        color: GOLD,
        position: [0, GROUND + 0.138, 0.095],
      },
      // The great dome is open too, and its telescope looks out.
      {
        geometry: slit(drum.radius + 0.002, 0.42),
        color: DARK,
        position: [0, drum.y + drum.height, HOUSE_Z],
      },
      {
        geometry: tube(0.015, 0.012, 0.07, 6),
        color: WHITE,
        position: [
          0,
          drum.y + drum.height + 0.075,
          HOUSE_Z + drum.radius - 0.015,
        ],
        rotation: [0.85, 0, 0],
      },
      // Tall enough that the near crown clears the small dome from the front.
      ...palm(-0.32, 0.085, 0.4, 0.3),
      ...palm(0.32, 0.085, 0.4, 0.6),
    ],
    [
      {
        geometry: dome(drum.radius, 16, 4),
        color: "#ffffff",
        position: [0, drum.y + drum.height, HOUSE_Z],
      },
      ...[-1, 1].map(
        (side): Part => ({
          geometry: dome(tower.radius, 12, 3),
          color: "#ffffff",
          position: [side * ROUND_X, TERRACE + tower.height, HOUSE_Z],
        }),
      ),
    ],
  );
}
