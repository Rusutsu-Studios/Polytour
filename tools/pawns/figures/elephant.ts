import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  common,
  ellipsoid,
  limb,
  melt,
  move,
  sphere,
  stretch,
  tube,
  turn,
  union,
} from "../sdf.ts";

// A lucky elephant: trunk raised, one saddle cloth, short round legs.
const body = move(ellipsoid(14.6, 14.4, 18), 0, 29, -5);
const legs = union(
  both(limb([8.6, 24, 4.6], [9, 7.4, 6], 6.4, 5.2)),
  both(limb([8.6, 24, -14], [9, 7.4, -14.4], 6.6, 5.2)),
);
const head = melt(
  4,
  move(ellipsoid(11.4, 11.6, 10.4), 0, 45, 13),
  tube(
    [
      [0, 42, 20, 6.8],
      [0, 38.6, 26, 5.2],
      [0, 42.6, 30.2, 4.2],
      [0, 51, 30, 3.6],
      [0, 58.6, 27.4, 3.1],
      [0, 64.4, 28.6, 3],
    ],
    6,
  ),
);
const ear = both(
  move(
    turn(
      melt(
        3,
        stretch(sphere(10.6), 0.24, 1.1, 1),
        move(stretch(sphere(7), 0.3, 1, 1), 0, -7, -1.6),
      ),
      0,
      50,
      10,
    ),
    15.4,
    46.4,
    7.6,
  ),
);
const cloth = common(
  (x, y, z) => body(x, y, z) - 0.9,
  move(box(40, 12, 8.6, 1), 0, 39, -5.6),
  0.5,
);
export default {
  yaw: 36,
  pieces: [
    { slot: "own", weight: 2.4, sdf: melt(4, body, legs, head) },
    { slot: "deep", weight: 1.2, sdf: ear },
    {
      slot: "ivory",
      weight: 0.9,
      sdf: union(
        cloth,
        both(
          tube(
            [
              [5.4, 39, 20.4, 1.9],
              [6.8, 35, 25.4, 1.6],
              [6.6, 37.4, 30, 0.6],
            ],
            5,
          ),
        ),
        both(
          common(
            union(
              ...[-3.1, 0, 3.1].map((x) =>
                move(sphere(1.9), 9 + x, 5.8, x === 0 ? 10.4 : 9.6),
              ),
            ),
            move(box(40, 20, 40), 0, 24.6, 0),
            0.3,
          ),
        ),
      ),
    },
    {
      slot: "gold",
      weight: 0.9,
      sdf: union(
        common(
          (x, y, z) => body(x, y, z) - 1.5,
          union(
            move(box(40, 12, 1, 0.4), 0, 39, 3.2),
            move(box(40, 12, 1, 0.4), 0, 39, -14.4),
          ),
          0.4,
        ),
        move(stretch(sphere(3.6), 1, 0.5, 1), 0, 44.6, -5.6),
      ),
    },
    {
      slot: "own",
      weight: 0.3,
      sdf: tube(
        [
          [0, 33, -22, 1.6],
          [0.6, 26, -25.4, 1.2],
          [1, 19, -25.4, 1],
          [1, 17, -25.2, 1.9],
        ],
        5,
      ),
    },
    {
      slot: "dark",
      weight: 0.3,
      sdf: both(move(sphere(1.6), 7.8, 48.6, 20.6)),
    },
  ] as Piece[],
};
