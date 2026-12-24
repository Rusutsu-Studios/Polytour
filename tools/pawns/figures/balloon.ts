import type { Piece } from "../mesh.ts";
import {
  around,
  common,
  cylinder,
  lathe,
  limb,
  melt,
  move,
  type Sdf,
  sphere,
  spline,
  torus,
  union,
  warp,
} from "../sdf.ts";

// A hot-air balloon: twelve swollen gores, one in two in ivory.
const GORES = 12;
const outline = lathe(
  [
    [0, 24.8],
    ...spline(
      [
        [5.6, 24.6],
        [8.6, 28.6],
        [15.6, 36.6],
        [22, 46],
        [24.6, 55.6],
        [22.6, 66],
        [16.2, 74],
        [8, 78.6],
        [0, 80],
      ],
      12,
    ),
  ],
  0.4,
);
/** Each gore bulges between its two seams. */
const swollen: Sdf = warp(
  outline,
  (x, y, z) => {
    const angle = Math.atan2(x, z);
    const bulge = 1 + 0.055 * (1 - Math.abs(Math.cos((angle * GORES) / 2)));
    return [x * bulge, y, z * bulge];
  },
  0.85,
);
const sector = around(
  (x, _y, z) =>
    Math.abs(x) * Math.cos(Math.PI / 12) - z * Math.sin(Math.PI / 12),
  GORES / 2,
);
const others = around(
  (x, _y, z) =>
    Math.abs(x) * Math.cos(Math.PI / 12) - z * Math.sin(Math.PI / 12),
  GORES / 2,
  30,
);
const basket = melt(
  0.6,
  lathe(
    [
      [0, 5],
      [5.4, 5],
      [6.4, 6],
      [7.4, 14.6],
      [0, 14.6],
    ],
    0.5,
  ),
);
export default {
  yaw: 15,
  pieces: [
    { slot: "own", weight: 2, sdf: common(swollen, sector, 0.3) },
    { slot: "ivory", weight: 1.7, sdf: common(swollen, others, 0.3) },
    {
      slot: "gold",
      weight: 1.2,
      sdf: union(
        move(torus(7, 1.3), 0, 26, 0),
        move(cylinder(3.6, 0.9, 0.7), 0, 80, 0),
        move(torus(7.7, 1.15), 0, 14.8, 0),
        around(limb([0, 14.6, 7.6], [0, 26, 7], 0.62), 4, 45),
        around(move(sphere(1.7), 0, 10.4, 8), 4),
      ),
    },
    { slot: "deep", weight: 0.8, sdf: basket },
    // The flame of the burner.
    {
      slot: "gold",
      weight: 0.3,
      sdf: melt(
        1,
        move(sphere(2), 0, 19.6, 0),
        limb([0, 20, 0], [0, 24, 0], 1.7, 0.6),
      ),
    },
  ] as Piece[],
};
