import type { Piece } from "../mesh.ts";
import {
  around,
  box,
  common,
  cylinder,
  extrude,
  lathe,
  limb,
  move,
  sphere,
  spline,
  torus,
  turn,
  union,
} from "../sdf.ts";

// A rocket from an old adventure novel, on three curved fins.
const hull = lathe(
  [
    [0, 15],
    ...spline(
      [
        [7.4, 15],
        [11.6, 23],
        [14, 34],
        [13.6, 47],
        [10.6, 60],
        [5.8, 71],
        [0, 78.6],
      ],
      12,
    ),
  ],
  0.3,
);
const above = (y: number) => move(box(40, 40, 40), 0, y + 40, 0);
const fin = around(
  turn(
    extrude(
      spline(
        [
          [-10, 34],
          [-17.4, 27],
          [-22.6, 16],
          [-23.4, 5.4],
          [-20, 5.2],
          [-16.4, 12],
          [-8, 16.6],
          [-7, 26],
          [-10, 34],
        ],
        6,
      ),
      1.9,
      1.7,
    ),
    0,
    90,
  ),
  3,
  60,
);
export default {
  yaw: 0,
  pieces: [
    { slot: "own", weight: 1.8, sdf: hull },
    {
      slot: "ivory",
      weight: 0.7,
      sdf: common((x, y, z) => hull(x, y, z) - 0.35, above(60), 0.4),
    },
    { slot: "deep", weight: 1.3, sdf: fin },
    {
      slot: "gold",
      weight: 1.6,
      sdf: union(
        move(sphere(1.7), 0, 80, 0),
        limb([0, 76, 0], [0, 80, 0], 1),
        common(
          (x, y, z) => hull(x, y, z) - 0.9,
          move(box(40, 1.1, 40), 0, 59.4, 0),
          0.3,
        ),
        common(
          (x, y, z) => hull(x, y, z) - 0.9,
          move(box(40, 1.1, 40), 0, 25, 0),
          0.3,
        ),
        move(turn(torus(6, 1.5), 90 - 5), 0, 45, 13.4),
        // The engine bell.
        lathe(
          [
            [0, 8],
            [7.6, 8],
            [6, 12],
            [5.6, 15.6],
            [0, 15.6],
          ],
          0.5,
        ),
        around(move(sphere(2.5), 0, 6.3, 21.8), 3, 60),
      ),
    },
    {
      slot: "glass",
      weight: 0.4,
      sdf: union(move(turn(cylinder(5.4, 1.2, 0.9), 90 - 5), 0, 45, 13.2)),
    },
  ] as Piece[],
};
