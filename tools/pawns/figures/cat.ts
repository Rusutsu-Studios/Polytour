import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  carve,
  common,
  ellipsoid,
  limb,
  melt,
  move,
  sphere,
  stretch,
  torus,
  tube,
  turn,
  union,
} from "../sdf.ts";

// A seated cat, tall and still like a statue, its tail around its feet.
const body = melt(
  7,
  move(ellipsoid(12.6, 13, 14), 0, 16.5, -5.5),
  tube(
    [
      [0, 20, -5, 11.4],
      [0, 30, -1.2, 9.6],
      [0, 38, 1.4, 7.4],
      [0, 45, 2.6, 6.2],
    ],
    5,
  ),
  move(ellipsoid(8.4, 9.5, 7), 0, 31, 3.4),
);
const haunch = both(
  move(turn(ellipsoid(6.4, 10.2, 11), 0, 0, 8), 9.4, 13.6, -3.4),
);
const legs = both(
  melt(
    2.4,
    tube(
      [
        [4.2, 28, 6, 4.8],
        [4.3, 18, 8.4, 3.5],
        [4.2, 8.4, 9.4, 3.1],
      ],
      5,
    ),
    move(ellipsoid(3.7, 2.7, 5), 4.4, 6.6, 11.6),
  ),
);
const hind = both(move(ellipsoid(3.5, 2.6, 6.4), 11, 6.5, 6.6));
const skull = melt(
  3.6,
  move(ellipsoid(10.6, 9.2, 9.6), 0, 53, 3.6),
  move(ellipsoid(5.4, 3.9, 4.6), 0, 49.6, 11),
  both(move(ellipsoid(4, 3.4, 3.6), 5.4, 50, 8)),
);
const ear = both(
  move(
    turn(
      carve(
        common(
          stretch(limb([0, 0, 0], [0, 11.6, 0], 6.3, 1.2), 1, 1, 0.72),
          move(box(12, 20, 12), 0, 18, 0),
          1,
        ),
        move(
          stretch(limb([0, 1.5, 0], [0, 8.6, 0], 4, 0.8), 1, 1, 0.7),
          0,
          0,
          3.2,
        ),
        0.8,
      ),
      -4,
      16,
      -15,
    ),
    6.3,
    57.4,
    2.4,
  ),
);
const tail = tube(
  [
    [-2, 8.4, -16.4, 3.4],
    [-12, 7.6, -12.4, 3.4],
    [-16.4, 7, -1, 3.3],
    [-13.4, 6.8, 9.6, 3.1],
    [-5, 6.6, 15.8, 2.9],
    [4.4, 7.4, 16.4, 2.2],
  ],
  7,
);
export default {
  yaw: 26,
  pieces: [
    {
      slot: "own",
      weight: 2.4,
      sdf: union(
        melt(
          3,
          melt(4, body, haunch),
          melt(1.6, legs, hind),
          melt(3, skull, ear),
        ),
      ),
    },
    { slot: "own", weight: 0.8, sdf: tail },
    {
      slot: "gold",
      weight: 0.7,
      sdf: union(
        move(turn(torus(7, 1.35), 12), 0, 43.2, 2.3),
        move(sphere(2.1), 0, 39.8, 9.8),
      ),
    },
    {
      slot: "dark",
      weight: 0.4,
      sdf: union(
        both(
          move(
            turn(stretch(sphere(1.75), 1.05, 1.15, 0.7), 0, 22),
            4.4,
            54,
            12.1,
          ),
        ),
        move(stretch(sphere(1.3), 1.15, 0.75, 0.8), 0, 51.4, 15.2),
      ),
    },
  ] as Piece[],
};
