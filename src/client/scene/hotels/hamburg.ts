import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { box, GOLD, INK, prism } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const BRICK = "#b9705a";
const BRICK_SHADE = "#8f4f40";
const SAND = "#f6ead3";
const SAND_SHADE = "#d6c5a8";
const COPPER = "#7fbfa6";
const COPPER_SHADE = "#4d8c78";
const GLAZING = "#35505a";
const DIAL = "#fffdf6";

/** A box without the bottom nobody sees. */
function bottomless(width: number, height: number, depth: number) {
  const geometry = box(width, height, depth);
  const index = Array.from(geometry.getIndex()?.array ?? []);
  index.splice(18, 6);
  geometry.setIndex(index);
  return geometry;
}

/** A pipe without lids, for walls whose ends are covered. */
const pipe = (top: number, bottom: number, height: number, segments: number) =>
  new THREE.CylinderGeometry(top, bottom, height, segments, 1, true);

/** A flat round-headed opening standing on y = 0. */
function arch(width: number, height: number) {
  const r = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, height - r);
  shape.absarc(0, height - r, r, 0, Math.PI, false);
  return new THREE.ShapeGeometry(shape, 3);
}

/** A hipped roof on y = 0 along x, up to a ridge of the given length. */
function ridgeRoof(
  width: number,
  height: number,
  depth: number,
  ridge: number,
) {
  const [x, z, end] = [width / 2, depth / 2, ridge / 2];
  const corners: Vec3[] = [
    [-x, 0, z],
    [x, 0, z],
    [x, 0, -z],
    [-x, 0, -z],
    [-end, height, 0],
    [end, height, 0],
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(corners.flat(), 3),
  );
  geometry.setIndex([0, 1, 5, 0, 5, 4, 2, 3, 4, 2, 4, 5, 1, 2, 5, 3, 0, 4]);
  return facet(geometry);
}

/** A flat shape on a wall that faces `turn`, `reach` away from (x, z). */
const onWall = (
  geometry: THREE.BufferGeometry,
  color: string,
  [x, y, z]: Vec3,
  turn: number,
  reach: number,
): Part => ({
  geometry,
  color,
  position: [x + Math.sin(turn) * reach, y, z + Math.cos(turn) * reach],
  rotation: [0, turn, 0],
});

/** A round-headed window in a sandstone frame. */
const framed = (
  width: number,
  height: number,
  [x, y, z]: Vec3,
  turn: number,
  reach: number,
): Part[] => [
  onWall(arch(width, height), SAND, [x, y, z], turn, reach + 0.003),
  onWall(
    arch(width - 0.02, height - 0.02),
    GLAZING,
    [x, y + 0.01, z],
    turn,
    reach + 0.006,
  ),
];

const FOUR = [0, 1, 2, 3].map((side) => (side * Math.PI) / 2);
const [FRONT, , BACK, LEFT] = FOUR;

/** A square brick shaft under a copper clock, a ring of columns and a dome. */
function clockTower(x: number, width: number): Part[] {
  const top = 0.41;
  const half = width / 2;
  const at = (rise: number): Vec3 => [x, top + rise, 0];
  return [
    {
      geometry: bottomless(width, top - PLINTH_TOP, width),
      color: BRICK,
      fade: BRICK_SHADE,
      position: [x, (top + PLINTH_TOP) / 2, 0],
    },
    // Sandstone corners keep the brick apart from a red roof.
    ...FOUR.map(
      (turn): Part => ({
        geometry: bottomless(0.028, top - PLINTH_TOP, 0.028),
        color: SAND,
        fade: SAND_SHADE,
        position: [
          x + Math.sin(turn + Math.PI / 4) * (half - 0.01) * Math.SQRT2,
          (top + PLINTH_TOP) / 2,
          Math.cos(turn + Math.PI / 4) * (half - 0.01) * Math.SQRT2,
        ],
      }),
    ),
    {
      geometry: box(width + 0.032, 0.024, width + 0.032),
      color: SAND,
      position: at(0),
    },
    ...FOUR.map((turn) =>
      onWall(arch(0.05, 0.115), GLAZING, at(-0.15), turn, half + 0.003),
    ),
    ...framed(0.074, 0.12, [x, PLINTH_TOP, 0], LEFT, half),
    {
      geometry: bottomless(0.136, 0.1, 0.136),
      color: COPPER,
      fade: COPPER_SHADE,
      position: at(0.062),
    },
    ...FOUR.flatMap((turn) => [
      onWall(new THREE.CircleGeometry(0.045, 10), DIAL, at(0.06), turn, 0.071),
      // The hands show ten o'clock.
      onWall(
        new THREE.PlaneGeometry(0.01, 0.036).translate(0, 0.014, 0),
        INK,
        at(0.06),
        turn,
        0.074,
      ),
      onWall(
        new THREE.PlaneGeometry(0.01, 0.028)
          .translate(0, 0.01, 0)
          .rotateZ(Math.PI / 3),
        INK,
        at(0.06),
        turn,
        0.074,
      ),
    ]),
    {
      geometry: box(0.16, 0.02, 0.16),
      color: COPPER,
      position: at(0.12),
    },
    {
      geometry: pipe(0.036, 0.036, 0.08, 8),
      color: GLAZING,
      position: at(0.17),
    },
    ...Array.from({ length: 6 }, (_, index): Part => {
      const turn = ((index + 0.5) / 6) * Math.PI * 2;
      const [dx, y, dz] = at(0.17);
      return {
        geometry: pipe(0.011, 0.011, 0.08, 4),
        color: COPPER,
        position: [dx + Math.sin(turn) * 0.05, y, dz + Math.cos(turn) * 0.05],
      };
    }),
    {
      geometry: new THREE.CylinderGeometry(0.068, 0.068, 0.018, 10),
      color: COPPER,
      position: at(0.218),
    },
    {
      geometry: new THREE.SphereGeometry(
        0.06,
        10,
        3,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2,
      ),
      color: COPPER,
      fade: COPPER_SHADE,
      position: at(0.226),
    },
    {
      geometry: pipe(0.014, 0.02, 0.05, 6),
      color: COPPER,
      position: at(0.302),
    },
    {
      geometry: new THREE.OctahedronGeometry(0.022).scale(1, 1.5, 1),
      color: GOLD,
      position: at(0.338),
    },
  ];
}

/** A brick church under a wide roof, with a tall copper clock tower. */
export function hamburg(): Model {
  const [x, width, height, depth] = [0.045, 0.46, 0.19, 0.24];
  const eave = PLINTH_TOP + height;
  const middle = PLINTH_TOP + height / 2;
  const half = depth / 2;
  const arm = { width: 0.16, reach: 0.148, rise: 0.11 };
  const apse = { x: x + width / 2, r: 0.072, height: 0.115 };
  const sides = 5;
  return hotelModel(
    [
      {
        geometry: bottomless(width, height, depth),
        color: BRICK,
        fade: BRICK_SHADE,
        position: [x, middle, 0],
      },
      {
        geometry: box(width + 0.026, 0.024, depth + 0.026),
        color: SAND,
        position: [x, eave - 0.006, 0],
      },
      // The arms of the cross, each under a gable of its own.
      {
        geometry: bottomless(arm.width, height, arm.reach * 2),
        color: BRICK,
        fade: BRICK_SHADE,
        position: [x, middle, 0],
      },
      {
        geometry: box(arm.width + 0.026, 0.024, arm.reach * 2 + 0.026),
        color: SAND,
        position: [x, eave - 0.006, 0],
      },
      {
        geometry: prism(),
        color: SAND,
        position: [x, eave, 0],
        scale: [arm.width - 0.01, arm.rise - 0.018, arm.reach * 2 + 0.012],
      },
      ...[FRONT, BACK].flatMap((turn) => [
        ...framed(0.084, 0.145, [x, PLINTH_TOP + 0.02, 0], turn, arm.reach),
        ...[-0.155, 0.155].flatMap((dx) =>
          framed(0.064, 0.12, [x + dx, PLINTH_TOP + 0.035, 0], turn, half),
        ),
      ]),
      // A round choir at the far end, all of it under the cornice.
      {
        geometry: facet(
          new THREE.CylinderGeometry(
            apse.r,
            apse.r,
            apse.height,
            sides,
            1,
            true,
            0,
            Math.PI,
          ),
        ),
        color: BRICK,
        fade: BRICK_SHADE,
        position: [apse.x, PLINTH_TOP + apse.height / 2, 0],
      },
      ...[1, 2, 3].map((side) =>
        onWall(
          arch(0.028, 0.066),
          GLAZING,
          [apse.x, PLINTH_TOP + 0.03, 0],
          ((side + 0.5) / sides) * Math.PI,
          apse.r * Math.cos(Math.PI / sides / 2) + 0.003,
        ),
      ),
      ...clockTower(x - width / 2 - 0.08, 0.16),
    ],
    [
      {
        geometry: ridgeRoof(width + 0.05, 0.165, depth + 0.06, 0.27),
        color: "#ffffff",
        position: [x, eave + 0.006, 0],
      },
      {
        geometry: prism(),
        color: "#ffffff",
        position: [x, eave + 0.006, 0],
        scale: [arm.width + 0.04, arm.rise, arm.reach * 2],
      },
      {
        geometry: facet(
          new THREE.CylinderGeometry(
            0.012,
            apse.r + 0.014,
            0.056,
            sides,
            1,
            true,
            0,
            Math.PI,
          ),
        ),
        color: "#dadada",
        position: [apse.x, PLINTH_TOP + apse.height + 0.028, 0],
      },
    ],
  );
}
