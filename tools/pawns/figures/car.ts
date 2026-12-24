import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  carve,
  common,
  cylinder,
  ellipsoid,
  ends,
  extrude,
  limb,
  melt,
  move,
  type Sdf,
  scale,
  sphere,
  spline,
  stretch,
  torus,
  turn,
  union,
} from "../sdf.ts";

// A thirties saloon: long bonnet, upright grille, wings that flow into the
// running boards. Its nose points to +z.
/** An outline drawn in (z, y), given a width along x. */
const side = (
  points: readonly (readonly [number, number])[],
  half: number,
  round: number,
) =>
  turn(
    extrude(
      points.map(([z, y]) => [-z, y] as const),
      half,
      round,
    ),
    0,
    90,
  );
const tub = side(
  spline(
    [
      [-22, 11],
      [-24, 17],
      [-21, 23.5],
      [-14, 25],
      [-3, 24.4],
      [4, 24.6],
      [20, 22.6],
      [22, 20],
      [22, 11],
      [-22, 11],
    ],
    9,
  ),
  9.6,
  3,
);
// The bonnet narrows toward the grille.
const pinch: Sdf = (x, y, z) =>
  tub(x * (1 + Math.max(0, z + 2) * 0.017), y, z) * 0.8;
const roof = side(
  spline(
    [
      [-20, 23],
      [-18.5, 33],
      [-13.4, 37.8],
      [-4, 38.6],
      [1.5, 36.4],
      [4.6, 24],
      [-20, 23],
    ],
    10,
  ),
  8.9,
  3.4,
);
const windows = union(
  side(
    [
      [-14.8, 26.6],
      [-13.4, 33.6],
      [-7.8, 34],
      [-7.8, 26.6],
    ],
    14,
    1,
  ),
  side(
    [
      [-5.6, 26.6],
      [-5.6, 34],
      [-0.6, 33.6],
      [1.4, 26.6],
    ],
    14,
    1,
  ),
  move(box(6.4, 3.8, 30, 1.4), 0, 30.4, 4),
);
const arch = (z: number, r: number, wide: number) =>
  common(
    carve(
      move(turn(cylinder(r, wide, 2.2), 0, 0, 90), 12.6, 9.8, z),
      move(turn(cylinder(r - 2.6, 30, 0), 0, 0, 90), 12.6, 9.2, z),
      1,
    ),
    move(box(40, 20, 40), 0, 27, z),
    2,
  );
const WHEELS = [-15.5, 15.5] as const;
const wheels = (a: Sdf) =>
  union(...WHEELS.map((z) => both(move(turn(a, 0, 0, 90), 13.4, 11.2, z))));
const all = (a: Sdf) => move(scale(a, 1.12), 0, -0.4, 0);
export default {
  yaw: 40,
  pieces: [
    {
      slot: "own",
      weight: 2,
      sdf: all(melt(1.4, pinch, carve(roof, windows, 0.6))),
    },
    {
      slot: "deep",
      weight: 1.6,
      sdf: all(
        both(
          melt(
            2.6,
            arch(15.5, 10.8, 4.2),
            arch(-15.5, 10.8, 4.2),
            move(box(3.8, 1, 12, 0.9), 12.8, 8.6, 0),
          ),
        ),
      ),
    },
    {
      slot: "glass",
      weight: 0.5,
      sdf: all(
        side(
          [
            [-17, 25],
            [-16, 35],
            [-4, 35.6],
            [0.2, 34.8],
            [2.8, 25],
          ],
          7.9,
          1.6,
        ),
      ),
    },
    {
      slot: "dark",
      weight: 1,
      sdf: all(
        union(
          wheels(cylinder(7, 2.3, 1.5)),
          move(box(3.6, 5, 2.4, 1), 0, 16.8, 22.4),
          move(box(9, 1.6, 21, 1), 0, 8.6, 0),
        ),
      ),
    },
    {
      slot: "gold",
      weight: 1.7,
      sdf: all(
        union(
          wheels(melt(0.8, cylinder(4.3, 2.4, 0.6), ellipsoid(2.2, 3.5, 2.2))),
          // A grille with four bars.
          carve(
            move(box(5.5, 7.4, 2.2, 1.7), 0, 17.2, 22.4),
            move(box(3.8, 5.4, 9, 1.1), 0, 16.8, 22.4),
            0.5,
          ),
          both(limb([0.8, 11.6, 24.2], [0.8, 22.4, 24.2], 0.55)),
          both(limb([2.5, 11.6, 24.2], [2.5, 22.4, 24.2], 0.55)),
          both(move(stretch(sphere(3.5), 1, 1, 0.9), 9.2, 19.8, 20.8)),
          ends(move(box(12.8, 1.3, 1.2, 1.1), 0, 9.4, 26.6)),
          move(turn(torus(5.4, 1.5), 90), 0, 18.6, -25.2),
          limb([0, 25, 22], [0, 27, 20.6], 1),
        ),
      ),
    },
    {
      slot: "ivory",
      weight: 0.4,
      sdf: all(both(move(sphere(2.7), 9.4, 19.9, 22.5))),
    },
  ] as Piece[],
};
