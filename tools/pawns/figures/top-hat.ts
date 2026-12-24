import type { Piece } from "../mesh.ts";
import {
  box,
  cylinder,
  lathe,
  melt,
  move,
  type Sdf,
  sphere,
  spline,
  stretch,
  torus,
  turn,
  warp,
} from "../sdf.ts";

// A silk top hat: waisted crown, brim lifted a little at the sides, satin band.
const crown = lathe(
  [
    [0, 0],
    ...spline(
      [
        [15.4, 0],
        [14.9, 9],
        [15.3, 22],
        [16.8, 35],
        [18.6, 44],
        [18.7, 46.6],
        [17, 47.6],
        [14, 46.9],
        [8, 45.8],
        [0, 45.4],
      ],
      9,
    ),
  ],
  0.5,
);
const lift = (a: Sdf): Sdf =>
  warp(
    a,
    (x, y, z) => {
      const r2 = x * x + z * z || 1;
      const out = Math.max(0, Math.sqrt(r2) - 14) / 11.6;
      return [x, y - out * out * ((4.4 * x * x + 0.4 * z * z) / r2), z];
    },
    0.88,
  );
const hat = (a: Sdf) => turn(move(a, 0, 7, 0), -4, 0, 5);
const band = (from: number, to: number, out: number) =>
  lathe(
    [
      [13, from],
      [15.1 + out, from],
      [14.9 + out, (from + to) / 2],
      [15 + out, to],
      [13, to],
    ],
    0.4,
  );
/** A flat bow tied on the side the player sees. */
const bow = turn(
  move(
    melt(
      0.7,
      move(turn(stretch(sphere(4.6), 0.34, 0.86, 1), 14), 0, 0.4, 4),
      move(turn(stretch(sphere(4.6), 0.34, 0.86, 1), -14), 0, 0.4, -4),
      box(1.9, 2.5, 1.7, 0.9),
    ),
    16,
    6.8,
    0,
  ),
  0,
  -52,
);
export default {
  yaw: -14,
  pieces: [
    {
      slot: "own",
      weight: 2,
      sdf: hat(melt(4, crown, lift(cylinder(24.8, 1.1, 1)))),
    },
    { slot: "deep", weight: 0.8, sdf: hat(lift(torus(24.8, 1.35))) },
    { slot: "gold", weight: 0.8, sdf: hat(band(2.6, 11, 0.9)) },
    { slot: "gold", weight: 0.7, sdf: hat(bow) },
  ] as Piece[],
};
