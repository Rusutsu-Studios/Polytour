import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  carve,
  cylinder,
  lathe,
  limb,
  melt,
  move,
  type P2,
  type Sdf,
  sphere,
  torus,
  turn,
  union,
} from "../sdf.ts";

// A small steam engine with a tall funnel. Its nose points to +z.
const along = (a: Sdf) => turn(a, 90);
const boiler = move(along(cylinder(9, 17, 1.6)), 0, 25, 7);
const cab = carve(
  move(box(11, 13.4, 9, 1.6), 0, 29.6, -15.4),
  union(
    move(box(30, 4.6, 4.8, 1.2), 0, 34.4, -15),
    move(box(7, 4.4, 30, 1.2), 0, 34.8, -20),
  ),
  0.6,
);
const roof = (() => {
  const vault = move(along(cylinder(19, 12.4, 1.3)), 0, 27.6, -15.4);
  return carve(
    carve(vault, move(box(40, 21, 40), 0, 21.6, -15.4), 0.8),
    (x) => 14 - Math.abs(x),
    0.8,
  );
})();
const WHEELS: readonly P2[] = [
  [-14.6, 7.6],
  [0.6, 7.6],
  [15, 5.6],
];
const wheel = (r: number): Sdf =>
  union(
    turn(torus(r - 1, 1.15), 0, 0, 90),
    turn(cylinder(1.9, 1.6, 0.6), 0, 0, 90),
    ...[0, 60, 120].map((a) =>
      turn(limb([0, -r + 1.6, 0], [0, r - 1.6, 0], 0.72), a),
    ),
  );
export default {
  yaw: 40,
  pieces: [
    { slot: "own", weight: 1.7, sdf: union(boiler, cab) },
    {
      slot: "deep",
      weight: 1,
      sdf: union(roof, move(box(9.6, 2.4, 25, 1), 0, 14.4, 0)),
    },
    {
      slot: "dark",
      weight: 1,
      sdf: union(
        ...WHEELS.map(([z, r]) =>
          both(
            move(turn(cylinder(r - 0.7, 0.9, 0.4), 0, 0, 90), 9.8, r + 4.2, z),
          ),
        ),
        move(along(cylinder(8.2, 1, 0.6)), 0, 25, 24.2),
        move(cylinder(5.2, 0.8, 0.4), 0, 54.9, 14.4),
        move(box(6, 3, 22, 1), 0, 10, 0),
      ),
    },
    {
      slot: "gold",
      weight: 2,
      sdf: union(
        ...WHEELS.map(([z, r]) => both(move(wheel(r), 10.8, r + 4.2, z))),
        both(limb([13, 11.8, -14.6], [13, 11.8, 0.6], 1)),
        ...[-4, 9, 22.6].map((z) => move(along(torus(9.05, 0.95)), 0, 25, z)),
        // Bell, dome and lamp.
        move(
          melt(1, sphere(4), move(cylinder(4.2, 2.6, 0.6), 0, -2.4, 0)),
          0,
          36,
          2.4,
        ),
        move(along(cylinder(3.4, 2.4, 0.8)), 0, 37, 21),
        move(cylinder(1.4, 2, 0.4), 0, 34, 21),
        move(along(torus(3.4, 0.7)), 0, 25, 25),
      ),
    },
    {
      slot: "own",
      weight: 0.8,
      sdf: move(
        lathe(
          [
            [0, 32],
            [3.7, 32],
            [3.7, 42],
            [7.6, 50.6],
            [7.6, 53.6],
            [6.4, 55],
            [5.4, 54.4],
            [0, 54.2],
          ],
          0.6,
        ),
        0,
        0,
        14.4,
      ),
    },
    // Pale window frames set the cab off.
    {
      slot: "ivory",
      weight: 0.7,
      sdf: union(
        both(
          move(
            turn(carve(box(6, 5.8, 0.8, 0.6), box(4.6, 4.4, 5, 1), 0.4), 0, 90),
            11,
            34.4,
            -15,
          ),
        ),
        move(box(11.6, 1, 9.6, 0.8), 0, 19.6, -15.4),
      ),
    },
    {
      slot: "ivory",
      weight: 0.3,
      sdf: move(along(cylinder(2.5, 0.9, 0.5)), 0, 37, 23),
    },
    // The cowcatcher.
    {
      slot: "gold",
      weight: 0.8,
      sdf: union(
        ...[-8, -4.8, -1.6, 1.6, 4.8, 8].map((x) =>
          limb(
            [x * 0.9, 14, 24],
            [x * 1.12, 5.6, 30 - Math.abs(x) * 0.42],
            0.95,
          ),
        ),
        limb([-9.2, 14, 24], [9.2, 14, 24], 1.2),
        limb([-9, 5.8, 26.4], [0, 5.8, 30.4], 1.05),
        limb([9, 5.8, 26.4], [0, 5.8, 30.4], 1.05),
      ),
    },
  ] as Piece[],
};
