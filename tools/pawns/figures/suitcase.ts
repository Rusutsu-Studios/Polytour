import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  carve,
  cylinder,
  ends,
  extrude,
  move,
  type P2,
  type Sdf,
  sphere,
  tube,
  turn,
  union,
} from "../sdf.ts";

// A travelling trunk with straps, a vanity case on top of it.
const star = (r: number): P2[] =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const at = i % 2 ? r * 0.46 : r;
    return [Math.cos(angle) * at, Math.sin(angle) * at] as const;
  });
const trunk = carve(
  move(box(22.5, 15.5, 9.6, 3.2), 0, 21, 0),
  move(carve(box(40, 0.85, 40), box(21.5, 9, 8.6, 3)), 0, 26, 0),
  0.6,
);
const small: (a: Sdf) => Sdf = (a) => move(turn(a, 0, -14, 0), 1.6, 47, 0);
const corners =
  (w: number, h: number, d: number, r: number): Sdf =>
  (x, y, z) =>
    sphere(r)(Math.abs(x) - w, Math.abs(y) - h, Math.abs(z) - d);
export default {
  yaw: 26,
  pieces: [
    { slot: "own", weight: 1.4, sdf: trunk },
    {
      slot: "ivory",
      weight: 1,
      sdf: small(
        carve(
          box(14.6, 9.6, 7.4, 2.8),
          carve(box(40, 0.8, 40), box(13.6, 9, 6.4, 2.6)),
          0.6,
        ),
      ),
    },
    {
      slot: "deep",
      weight: 1,
      sdf: union(
        both(move(box(2, 16.2, 10.3, 2), 12.6, 21, 0)),
        small(both(move(box(1.5, 10.2, 8, 1.6), 8.2, 0, 0))),
      ),
    },
    {
      slot: "gold",
      weight: 1.6,
      sdf: union(
        move(corners(20.6, 13.6, 7.7, 2.7), 0, 21, 0),
        small(corners(13, 8, 5.8, 2.1)),
        both(ends(move(box(2.7, 2.1, 1.5, 0.6), 12.6, 27, 9.6))),
        ends(move(box(2.6, 2.4, 1, 0.7), 0, 26, 9.6)),
        // The handle.
        small(
          tube(
            [
              [-5.6, 9.4, 0, 1.3],
              [-5.2, 13.4, 0, 1.4],
              [0, 15.2, 0, 1.6],
              [5.2, 13.4, 0, 1.4],
              [5.6, 9.4, 0, 1.3],
            ],
            6,
          ),
        ),
        small(move(box(1.7, 1.7, 0.9, 0.6), 0, 1, 7.4)),
      ),
    },
    // Stickers from two journeys.
    {
      slot: "ivory",
      weight: 0.6,
      sdf: union(
        ends(move(extrude(star(5.4), 0.9, 0.5), 0, 15.4, 9.4)),
        ends(move(turn(cylinder(2.6, 0.7, 0.4), 90), 18.4, 21, 9.4)),
        ends(move(turn(box(2.8, 2, 0.7, 0.4), 0, 0, 14), -18.2, 17, 9.4)),
      ),
    },
  ] as Piece[],
};
