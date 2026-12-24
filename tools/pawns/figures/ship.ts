import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  common,
  cylinder,
  ellipsoid,
  extrude,
  limb,
  move,
  type Sdf,
  skin,
  sphere,
  spline,
  torus,
  turn,
  union,
} from "../sdf.ts";

// A caravel under full sail. Its bow points to +x, its sails swell the same way.
const profile = extrude(
  spline(
    [
      [-26, 24],
      [-23, 12],
      [-14, 6.6],
      [0, 5.2],
      [13, 7],
      [22, 13.4],
      [27, 21.4],
      [21, 20],
      [8, 17.4],
      [-6, 17.8],
      [-14, 21.6],
      [-26, 24],
    ],
    5,
  ),
  30,
  1,
);
/** Seen from above, the hull is a leaf. */
const plan: Sdf = turn(
  extrude(
    spline(
      [
        [-25, 0],
        [-24, 6.6],
        [-12, 9.6],
        [4, 9.6],
        [18, 6],
        [28, 0],
        [18, -6],
        [4, -9.6],
        [-12, -9.6],
        [-24, -6.6],
        [-25, 0],
      ],
      5,
    ),
    40,
    1,
  ),
  90,
);
const bilge = move(turn(cylinder(17.4, 40, 1), 0, 0, 90), 0, 22, 0);
const hull = common(common(profile, plan, 3), bilge, 2.4);
const star = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const r = i % 2 ? 2.4 : i % 4 ? 4.6 : 7.8;
  return [Math.sin(angle) * r, Math.cos(angle) * r] as const;
});
/** A sail: part of the skin of a big balloon, bulging toward +x. */
const sail = (
  x: number,
  y: number,
  half: number,
  wide: number,
  fullness = 1,
): Sdf =>
  common(
    move(
      skin(ellipsoid(9.5 * fullness, half * 1.5, wide * 1.42), 0.85),
      x,
      y,
      0,
    ),
    move(box(11, half, wide, 1.4), x + 13.6, y, 0),
    0.8,
  );
/** The rail follows the sheer of the hull, a strake runs below it. */
const sheer = (x: number) =>
  17.2 + 0.0105 * x * x + (x < -8 ? (-8 - x) * 0.16 : 0);
const strip = (drop: number, half: number, out: number): Sdf => {
  const shell: Sdf = (x, y, z) => plan(x, y, z) - out;
  return (x, y, z) => {
    const across = Math.abs(shell(x, y, z)) - 1.1;
    const up = Math.abs(y - sheer(x) + drop) - half;
    return (
      (Math.min(Math.max(across, up), 0) +
        Math.hypot(Math.max(across, 0), Math.max(up, 0)) -
        0.5) *
      0.8
    );
  };
};
const rail = common(strip(0, 0.5, 0), move(box(27, 30, 30), 0.6, 20, 0), 0.3);
const main = sail(-6, 43.5, 13, 16);
const top = sail(-5.4, 66, 7.2, 11.4, 0.8);
const fore = sail(9.6, 39, 10, 12.4, 0.85);
export default {
  yaw: -42,
  pieces: [
    { slot: "own", weight: 1.8, sdf: union(main, top, fore) },
    // A compass star on the front sail.
    {
      slot: "ivory",
      weight: 0.7,
      sdf: common(
        grow(fore, 0.5),
        move(turn(extrude(star, 40, 0.2), 0, 90), 6, 38.4, 0),
        0.2,
      ),
    },
    { slot: "deep", weight: 1.3, sdf: hull },
    {
      slot: "gold",
      weight: 1.5,
      sdf: union(
        // Rails along the sheer line, masts and yards.
        rail,
        limb([-6, 14, 0], [-6, 78, 0], 1.25, 0.9),
        limb([9.4, 14, 0], [9.4, 54, 0], 1.15, 0.85),
        limb([20, 18, 0], [32, 27, 0], 1.2, 0.8),
        ...[
          [-5, 56.4, 16],
          [-4.6, 72.8, 11.6],
          [10.4, 48.8, 12.4],
          [-5, 30.8, 14.6],
        ].map(([x, y, w]) => limb([x + 0.6, y, -w], [x + 0.6, y, w], 0.95)),
        move(sphere(1.7), -6, 79, 0),
        both(move(sphere(0), 0, -20, 0)),
      ),
    },
    // Two waves carry the hull above its stand.
    { slot: "ivory", weight: 0.9, sdf: move(warpWaves(), 0, 4.4, 0) },
    {
      slot: "deep",
      weight: 0.3,
      sdf: extrude(
        spline(
          [
            [-6, 82],
            [-12, 84],
            [-19, 81],
            [-14, 79.6],
            [-19, 77],
            [-12, 78],
            [-6, 77.6],
            [-6, 82],
          ],
          4,
        ),
        0.9,
        0.7,
      ),
    },
  ] as Piece[],
};
function grow(a: Sdf, by: number): Sdf {
  return (x, y, z) => a(x, y, z) - by;
}
function warpWaves(): Sdf {
  const ring = torus(14.5, 2.6);
  return (x, y, z) => {
    const angle = Math.atan2(x, z);
    return ring(x * 0.78, y - 1.2 * Math.sin(angle * 9), z) * 0.7;
  };
}
