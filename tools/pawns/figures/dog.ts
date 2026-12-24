import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  carve,
  ellipsoid,
  melt,
  move,
  sphere,
  stretch,
  torus,
  tube,
  turn,
  union,
} from "../sdf.ts";

// A seated hound, chest out and head high, with long soft ears.
const body = melt(
  6,
  move(ellipsoid(12.4, 12, 13), 0, 16, -8),
  tube(
    [
      [0, 18, -8, 11.6],
      [0, 27, -3.4, 10.6],
      [0, 35, 0.6, 9.2],
      [0, 43, 2, 6.8],
      [0, 49, 2.8, 6.4],
    ],
    5,
  ),
  move(ellipsoid(8.4, 9.4, 6.4), 0, 31.6, 4.6),
);
const haunch = both(
  move(turn(ellipsoid(6, 10, 11.4), 0, 0, 6), 10.2, 13.6, -6),
);
const legs = both(
  melt(
    2.6,
    tube(
      [
        [6, 30, 4.4, 5],
        [6.4, 19, 7.4, 3.9],
        [6.2, 8.6, 8.6, 3.4],
      ],
      5,
    ),
    move(ellipsoid(4.2, 2.9, 5.4), 6.4, 6.8, 11.2),
  ),
);
const hind = both(move(turn(ellipsoid(3.8, 2.8, 7), 0, 14), 13, 6.7, 4));
const head = melt(
  4,
  move(ellipsoid(9.6, 8.8, 10), 0, 56, 3),
  tube(
    [
      [0, 54, 8, 6],
      [0, 53, 13.8, 5.2],
      [0, 52.8, 17.6, 4.7],
    ],
    5,
  ),
  both(move(ellipsoid(3, 2, 3), 4.4, 61, 8.6)),
);
const jaw = move(turn(box(9, 0.4, 7.4), 5), 0, 50.6, 17.4);
const ear = both(
  move(
    turn(
      melt(
        2,
        tube(
          [
            [0, 0, 0, 2.6],
            [3.6, -4, 0.4, 4],
            [6.2, -11, 1.4, 5.4],
            [5.4, -17.6, 2.6, 4],
          ],
          6,
        ),
      ),
      0,
      0,
      0,
    ),
    0,
    0,
    0,
  ),
);
const ears = both(
  move(
    stretch((x, y, z) => ear(x, y, z), 0.5, 1, 1.08),
    8.2,
    60.4,
    0.6,
  ),
);
export default {
  yaw: 38,
  pieces: [
    {
      slot: "own",
      weight: 2.4,
      sdf: melt(
        3,
        melt(3.4, body, haunch),
        melt(1.6, legs, hind),
        carve(head, jaw, 0.8),
      ),
    },
    { slot: "deep", weight: 1, sdf: ears },
    {
      slot: "own",
      weight: 0.5,
      sdf: tube(
        [
          [0, 9, -18, 3.4],
          [2, 10, -24, 2.9],
          [4, 16, -28, 2.4],
          [5, 23, -28.6, 1.6],
        ],
        6,
      ),
    },
    {
      slot: "gold",
      weight: 0.8,
      sdf: union(
        move(turn(torus(7.3, 1.5), 14), 0, 45.4, 2.6),
        move(turn(stretch(sphere(2.9), 1, 1, 0.42), 0), 0, 40.4, 10.8),
      ),
    },
    {
      slot: "dark",
      weight: 0.5,
      sdf: union(
        move(stretch(sphere(2.5), 1.15, 0.86, 0.8), 0, 55.6, 21),
        both(move(sphere(1.65), 5, 58.4, 11.4)),
      ),
    },
  ] as Piece[],
};
