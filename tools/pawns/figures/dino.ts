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
  type Sdf,
  sphere,
  stretch,
  tube,
  turn,
  union,
} from "../sdf.ts";

// A tyrannosaur standing tall over two strong legs, head up, mouth ajar.
const body = melt(
  6,
  move(turn(ellipsoid(12, 12.4, 15.4), -36), 0, 29.6, -1),
  tube(
    [
      [0, 35, 2.6, 10],
      [0, 44, 5.6, 8.4],
      [0, 52, 5, 7.8],
    ],
    6,
  ),
  tube(
    [
      [0, 25, -8, 9.6],
      [0.4, 18, -17, 6.8],
      [2, 12.4, -23.6, 4.8],
      [6, 9, -27.6, 3.2],
      [12.4, 8, -28, 1.4],
    ],
    8,
  ),
);
const leg = both(
  melt(
    2.4,
    move(turn(ellipsoid(6.2, 10.4, 8.6), 14, 0, 8), 9.8, 22.4, -0.6),
    tube(
      [
        [10.8, 18, 1, 5.2],
        [11, 13, -3, 4],
        [11, 8, -2, 3.7],
      ],
      5,
    ),
    move(ellipsoid(5, 3, 7.6), 11.2, 6.9, 2.4),
  ),
);
const head = melt(
  3.6,
  move(ellipsoid(8.8, 8, 9.4), 0, 60.4, 5.4),
  move(turn(box(6.6, 5.6, 10, 4.4), 6), 0, 58, 14.4),
  both(move(ellipsoid(2.4, 2, 4), 5.2, 66, 8.6)),
  both(move(sphere(1.6), 3, 62.2, 22.4)),
);
/** The mouth is one clean cut, a little open. */
const mouth: Sdf = move(turn(box(20, 1.15, 11, 0.6), 12), 0, 55.8, 20.4);
const arm = both(
  tube(
    [
      [8.4, 38, 8.4, 3],
      [11, 34, 11.8, 2.4],
      [10, 34.4, 16, 1.8],
    ],
    6,
  ),
);
const whole = melt(3.4, melt(3, body, leg), carve(head, mouth, 0.9), arm);
export default {
  yaw: 42,
  pieces: [
    { slot: "own", weight: 2.6, sdf: whole },
    {
      slot: "ivory",
      weight: 1,
      // A pale belly, three toes and a few small teeth.
      sdf: union(
        common(
          (x, y, z) => body(x, y, z) - 0.7,
          move(turn(ellipsoid(7.4, 17, 12), -14), 0, 31.6, 13.4),
          1,
        ),
        both(
          union(
            ...[-3.2, 0, 3.2].map((x) =>
              limb([11.2 + x, 6, 8.4], [11.2 + x * 1.15, 5.4, 11.4], 1.6, 0.8),
            ),
          ),
        ),
        both(
          union(
            limb([5.7, 56.8, 12.6], [5.7, 54.4, 12.6], 1, 0.3),
            limb([5.7, 56.2, 16.4], [5.7, 53.8, 16.4], 1, 0.3),
            limb([4.6, 55.6, 20.6], [4.6, 53.2, 20.6], 1, 0.3),
          ),
        ),
      ),
    },
    {
      slot: "gold",
      weight: 0.9,
      // The crest from the skull to the tail.
      sdf: union(
        ...(
          [
            [68, 1.6, 2.8],
            [62, -3.4, 3.3],
            [54.4, -3.6, 3.5],
            [46.4, -4.6, 3.8],
            [39, -8.6, 4],
            [31.6, -14.4, 3.7],
            [24.4, -19.6, 3.2],
            [18, -24, 2.5],
          ] as const
        ).map(([y, z, r]) => move(stretch(sphere(r), 0.42, 1, 1), 0, y, z)),
      ),
    },
    {
      slot: "dark",
      weight: 0.3,
      sdf: both(move(sphere(1.7), 7.7, 62.4, 10.6)),
    },
  ] as Piece[],
};
