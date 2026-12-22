import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GLASS, GOLD, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const FRAME = "#434954";
const FRAME_SHADE = "#30353d";
const PANE = "#93a2b2";
const PANE_SHADE = "#626f7d";
const GRANITE = "#ebdccb";
const GRANITE_SHADE = "#c4b09a";
const TRACK = "#8a7364";
const RAILS = "#cbb9a4";
const ANTENNA_SHADE = "#c3ccd4";
const SILVER = "#f0f4f6";
const SILVER_SHADE = "#aebac2";
const LEAF = "#5fae5a";
const LEAF_SHADE = "#3b7f49";

/** Side of one of the nine tubes. */
const TUBE = 0.066;
const PLAZA = PLINTH_TOP + 0.016;
const TOWER_Z = -0.042;
/** Tops of the tubes, from the shortest pair to the tallest. */
const [LOW, MIDDLE, HIGH, TOP] = [0.34, 0.44, 0.565, 0.66];
/** The nine tubes from back to front, each row from -x to +x. */
const TOPS = [
  [MIDDLE, TOP, LOW],
  [HIGH, TOP, HIGH],
  [LOW, HIGH, MIDDLE],
];
const topOf = (column: number, row: number) => TOPS[row]?.[column] ?? 0;
/** Where a dark belt of plant floors runs around the tower. */
const BELTS = [0.225, 0.505];

const tubeX = (column: number) => (column - 1) * TUBE;
const tubeZ = (row: number) => TOWER_Z + (row - 1) * TUBE;

/** Tall windows on each open side of a tube, from belt to belt. */
function windows(): Part[] {
  const parts: Part[] = [];
  for (let row = 0; row < 3; row++)
    for (let column = 0; column < 3; column++)
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const roof = topOf(column, row);
        const start = Math.max(PLAZA, topOf(column + dx, row + dz));
        if (start >= roof) continue;
        const stops = [
          start,
          ...BELTS.filter((belt) => belt > start && belt < roof),
          roof,
        ];
        for (let level = 1; level < stops.length; level++) {
          const from = stops[level - 1] + 0.013;
          const to = stops[level] - 0.013;
          parts.push({
            geometry: new THREE.PlaneGeometry(TUBE - 0.024, to - from),
            color: PANE,
            fade: PANE_SHADE,
            position: [
              tubeX(column) + dx * (TUBE / 2 + 0.002),
              (from + to) / 2,
              tubeZ(row) + dz * (TUBE / 2 + 0.002),
            ],
            rotation: [0, Math.atan2(dx, dz), 0],
          });
        }
      }
  return parts;
}

/** A dark tower of nine tubes behind an elevated railway. */
export function chicago(): Model {
  const rail = { z: 0.118, y: 0.122 };
  const cars = [-0.11, 0.11];
  return hotelModel(
    [
      {
        geometry: box(0.73, PLAZA - PLINTH_TOP, 0.25),
        color: GRANITE,
        fade: GRANITE_SHADE,
        position: [0, (PLAZA + PLINTH_TOP) / 2, 0],
      },
      ...TOPS.flatMap((tops, row) =>
        tops.map(
          (top, column): Part => ({
            geometry: box(TUBE, top - PLAZA, TUBE),
            color: FRAME,
            fade: FRAME_SHADE,
            position: [tubeX(column), (top + PLAZA) / 2, tubeZ(row)],
          }),
        ),
      ),
      ...windows(),
      ...[0, 1].flatMap((row): Part[] => [
        {
          geometry: tube(0.014, 0.016, 0.07, 5),
          color: "#ffffff",
          fade: ANTENNA_SHADE,
          position: [0, TOP + 0.035, tubeZ(row)],
        },
        {
          geometry: tube(0.01, 0.01, 0.06, 5),
          color: "#ffffff",
          fade: ANTENNA_SHADE,
          position: [0, TOP + 0.1, tubeZ(row)],
        },
      ]),
      // The elevated railway: posts, track and a silver train.
      ...[-0.34, -0.115, 0.115, 0.34].map(
        (x): Part => ({
          geometry: box(0.024, rail.y - 0.016 - PLAZA, 0.05),
          color: TRACK,
          position: [x, (rail.y - 0.016 + PLAZA) / 2, rail.z],
        }),
      ),
      {
        geometry: box(0.76, 0.02, 0.07),
        color: TRACK,
        position: [0, rail.y - 0.01, rail.z],
      },
      {
        geometry: box(0.75, 0.006, 0.034),
        color: RAILS,
        position: [0, rail.y + 0.001, rail.z],
      },
      ...cars.flatMap((x): Part[] => [
        {
          geometry: box(0.21, 0.05, 0.052),
          color: SILVER,
          fade: SILVER_SHADE,
          position: [x, rail.y + 0.025, rail.z],
        },
        ...[-1, 1].map(
          (side): Part => ({
            geometry: box(0.17, 0.02, 0.004),
            color: GLASS,
            position: [x, rail.y + 0.031, rail.z + side * 0.026],
          }),
        ),
      ]),
      ...[-0.29, -0.2, 0.2, 0.29].map(
        (x, tree): Part => ({
          geometry: facet(new THREE.IcosahedronGeometry(0.042, 0)),
          color: LEAF,
          fade: LEAF_SHADE,
          position: [x, PLAZA + 0.036, tree % 2 ? 0.01 : -0.07],
        }),
      ),
      // Headlights at both ends of the train.
      {
        geometry: box(0.436, 0.018, 0.03),
        color: GOLD,
        position: [0, rail.y + 0.02, rail.z],
      },
    ],
    [
      // Every tube ends in a flat roof of its owner's colour.
      ...TOPS.flatMap((tops, row) =>
        tops.map(
          (top, column): Part => ({
            geometry: box(TUBE + 0.004, 0.018, TUBE + 0.004),
            color: "#ffffff",
            position: [tubeX(column), top + 0.004, tubeZ(row)],
          }),
        ),
      ),
      ...cars.map(
        (x): Part => ({
          geometry: box(0.212, 0.018, 0.06),
          color: "#ffffff",
          position: [x, rail.y + 0.058, rail.z],
        }),
      ),
    ],
  );
}
