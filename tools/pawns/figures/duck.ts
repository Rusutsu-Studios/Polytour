import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  carve,
  common,
  ellipsoid,
  extrude,
  limb,
  melt,
  move,
  type Sdf,
  sphere,
  spline,
  stretch,
  tube,
  turn,
} from "../sdf.ts";

// A bath duck: one full body, a proud chest and a tail that turns up.
const body = melt(
  9,
  move(ellipsoid(18.8, 14, 20.6), 0, 17.6, -2),
  move(sphere(12), 0, 21, 9),
  stretch(
    tube(
      [
        [0, 20, -14, 8],
        [0, 25.5, -21.5, 5],
        [0, 32, -25.4, 1.9],
      ],
      6,
    ),
    1.45,
    1,
    1,
  ),
);
const head = melt(
  7,
  move(sphere(14.4), 0, 45.4, 6),
  limb([0, 28, 7], [0, 40, 6], 10.6, 9.4),
);
const whole = melt(5, body, head);
/** The wing is a raised part of the body itself, with three feathers. */
const feather = extrude(
  spline(
    [
      [-11, 25],
      [-4, 28.4],
      [6, 27],
      [16, 28.6],
      [12.6, 24.6],
      [17, 23],
      [12, 20],
      [14.4, 17],
      [6, 14.6],
      [-5, 15],
      [-11, 19.6],
      [-11, 25],
    ],
    8,
  ),
  60,
  1,
);
const wing: Sdf = common(
  (x, y, z) => whole(x, y, z) - 2,
  turn(feather, 0, 90),
  2.4,
);
const bill = melt(
  2,
  move(stretch(sphere(7.2), 1, 0.4, 1), 0, 43.6, 20.4),
  move(stretch(sphere(6), 1, 0.32, 0.9), 0, 40.4, 19),
  move(stretch(sphere(5), 0.7, 0.55, 1), 0, 45.6, 17.8),
);
export default {
  yaw: 28,
  pieces: [
    { slot: "own", weight: 2, sdf: whole },
    { slot: "deep", weight: 1, sdf: carve(wing, box(12.5, 100, 100), 1) },
    {
      slot: "gold",
      weight: 0.8,
      sdf: carve(bill, move(turn(box(9, 0.4, 9), 3), 0, 42, 22.6), 0.6),
    },
    {
      slot: "dark",
      weight: 0.4,
      sdf: both(move(sphere(1.9), 7.2, 49.4, 17.3)),
    },
  ] as Piece[],
};
