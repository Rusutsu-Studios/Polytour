import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  carve,
  cylinder,
  ellipsoid,
  extrude,
  limb,
  melt,
  move,
  type P2,
  type Sdf,
  scale,
  sphere,
  spline,
  stretch,
  torus,
  tube,
  turn,
  union,
} from "../sdf.ts";

// A city scooter of the fifties, off for a tour. Its front points to +z.
const side = (points: readonly P2[], half: number, round: number) =>
  turn(
    extrude(
      points.map(([z, y]) => [-z, y] as const),
      half,
      round,
    ),
    0,
    90,
  );
/** The leg shield: an arched plate, wrapped back at both sides. */
const plate = extrude(
  spline(
    [
      [-4, -17],
      [-9.6, -11],
      [-11, 0],
      [-9.4, 11],
      [-4.4, 17],
      [4.4, 17],
      [9.4, 11],
      [11, 0],
      [9.6, -11],
      [4, -17],
      [-4, -17],
    ],
    8,
  ),
  1.5,
  1.3,
);
const shield = move(
  turn((x, y, z) => plate(x, y, z + x * x * 0.034) * 0.8, -13),
  0,
  28.6,
  12.6,
);
const floor = side(
  spline(
    [
      [-9, 11.4],
      [2, 10.6],
      [10, 11],
      [13.4, 15],
      [10, 16.4],
      [2, 13.6],
      [-9, 15.4],
      [-9, 11.4],
    ],
    6,
  ),
  8.4,
  1.3,
);
const rear = melt(
  4,
  move(ellipsoid(8.4, 11.8, 14), 0, 23, -14),
  both(move(ellipsoid(5.6, 8.8, 10.8), 7, 19.6, -14.6)),
);
const guard = carve(
  move(turn(cylinder(9.8, 4.3, 3.4), 0, 0, 90), 0, 14.6, 20.2),
  union(
    move(turn(cylinder(8.2, 3.4, 0.4), 0, 0, 90), 0, 12.6, 20.8),
    move(turn(box(20, 12, 24), 20), 0, 3.6, 22),
  ),
  0.8,
);
const wheel = (z: number): Sdf =>
  move(
    turn(melt(1, torus(6, 2.6), cylinder(5, 1.4, 0.5)), 0, 0, 90),
    0,
    12.8,
    z,
  );
const all = (a: Sdf) => move(scale(a, 1.06), 0, -0.4, 0);
export default {
  yaw: 52,
  pieces: [
    {
      slot: "own",
      weight: 2.2,
      sdf: all(
        union(
          melt(2.4, shield, floor),
          rear,
          guard,
          melt(
            3,
            limb([0, 40, 9.4], [0, 50, 7], 4, 4.4),
            move(ellipsoid(7.6, 5, 6.6), 0, 52.6, 7),
          ),
        ),
      ),
    },
    {
      slot: "ivory",
      weight: 1,
      sdf: all(
        side(
          spline(
            [
              [-29, 34.4],
              [-27.4, 38.4],
              [-18, 39],
              [-8, 37],
              [-1.6, 37],
              [-1, 34],
              [-14, 33],
              [-29, 34.4],
            ],
            8,
          ),
          7,
          2.4,
        ),
      ),
    },
    {
      slot: "dark",
      weight: 0.9,
      sdf: all(
        union(
          wheel(20.8),
          wheel(-15.4),
          both(limb([13, 54.6, 3.4], [18, 54.2, 1.4], 2)),
        ),
      ),
    },
    {
      slot: "gold",
      weight: 1.5,
      sdf: all(
        union(
          both(
            tube(
              [
                [4, 53, 6.4, 1.5],
                [9, 54.8, 5.2, 1.4],
                [13.4, 54.6, 3.4, 1.3],
              ],
              4,
            ),
          ),
          both(
            tube(
              [
                [9, 54.8, 5.4, 0.8],
                [11.6, 61, 6.8, 0.8],
                [12.6, 63.4, 7.2, 0.8],
              ],
              3,
            ),
          ),
          both(move(stretch(sphere(3.3), 1, 0.9, 0.45), 13.2, 65.2, 7.6)),
          move(turn(torus(4.2, 1.05), 90), 0, 52.6, 13),
          both(move(turn(cylinder(3, 1, 0.5), 0, 0, 90), 2.6, 12.8, 20.8)),
          both(limb([4.4, 12.8, 20.8], [4.2, 24, 17.4], 1.2)),
          // The rack and the exhaust.
          limb([-5, 31, -29.4], [5, 31, -29.4], 1),
          both(limb([5, 31, -29.4], [5, 29, -22], 1)),
          limb([8.6, 10.4, -11], [8.6, 11.2, -27], 2),
          both(
            move(
              turn(stretch(cylinder(3.4, 0.8, 0.5), 1.6, 1, 0.5), 0, 0, 90),
              12.5,
              21,
              -15,
            ),
          ),
        ),
      ),
    },
    {
      slot: "ivory",
      weight: 0.3,
      sdf: all(move(stretch(sphere(4), 1, 1, 0.6), 0, 52.6, 12.4)),
    },
  ] as Piece[],
};
