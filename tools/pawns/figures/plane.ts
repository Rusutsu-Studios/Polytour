import type { Piece } from "../mesh.ts";
import {
  both,
  box,
  common,
  cylinder,
  ellipsoid,
  extrude,
  limb,
  melt,
  move,
  type Sdf,
  scale,
  sphere,
  spline,
  torus,
  tube,
  turn,
  union,
} from "../sdf.ts";

// A biplane climbing away from its stand on a curved gold stem. Nose to +z.
const wing = (half: number, chord: number, thick: number): Sdf =>
  turn(
    extrude(
      spline(
        [
          [-half, 0],
          [-half + 3.4, chord * 0.42],
          [-half + 9, chord * 0.5],
          [half - 9, chord * 0.5],
          [half - 3.4, chord * 0.42],
          [half, 0],
          [half - 3.4, -chord * 0.42],
          [half - 9, -chord * 0.5],
          [-half + 9, -chord * 0.5],
          [-half + 3.4, -chord * 0.42],
          [-half, 0],
        ],
        5,
      ),
      thick,
      thick * 0.95,
    ),
    90,
  );
const fuselage = melt(
  2.4,
  limb([0, 0, 13], [0, 1.6, -22], 6.7, 2.4),
  move(turn(cylinder(6.9, 5.4, 2.4), 90), 0, 0, 13),
  move(ellipsoid(4.6, 4, 7), 0, 4.4, -2.6),
);
const fin = both(
  union(
    turn(
      extrude(
        spline(
          [
            [15, 1],
            [17, 9.6],
            [22, 12.6],
            [26, 10],
            [25.4, 1],
            [15, 1],
          ],
          5,
        ),
        1.1,
        1,
      ),
      0,
      90,
    ),
  ),
);
const flight = (a: Sdf) => move(scale(turn(a, -20, 0, -11), 1.14), 0, 47, 0);
const LOW = -6.6;
const HIGH = 11.4;
export default {
  yaw: 32,
  pieces: [
    {
      slot: "own",
      weight: 1.6,
      sdf: flight(
        union(fuselage, fin, move(turn(wing(10.4, 8, 1.1), 0), 0, 2.2, -21)),
      ),
    },
    {
      slot: "own",
      weight: 1.4,
      sdf: flight(
        union(
          move(wing(27.5, 13, 1.5), 0, HIGH, 5),
          move(wing(24, 12, 1.4), 0, LOW, 3.4),
        ),
      ),
    },
    {
      slot: "gold",
      weight: 1.2,
      sdf: union(
        flight(
          union(
            both(limb([17.4, LOW, 5.6], [18.4, HIGH, 7.6], 0.85)),
            both(limb([17.4, LOW, 0.6], [18.4, HIGH, 2.4], 0.85)),
            both(limb([3.6, 4, 8], [5.6, HIGH, 7.6], 0.85)),
            // Propeller, its hub and the engine ring.
            move(sphere(2.7), 0, 0, 20.4),
            move(turn(ellipsoid(1.9, 12.6, 0.95), 0, 0, 34), 0, 0, 21),
            move(turn(torus(6.2, 1.1), 90), 0, 0, 18),
            both(limb([2.6, -5, 9], [6.6, -13, 11], 0.9)),
            both(move(turn(cylinder(1.8, 2, 0.6), 0, 0, 90), 7.6, -13.4, 11.2)),
          ),
        ),
        tube(
          [
            [0, 3, -3, 3.2],
            [0, 9, -5, 1.9],
            [0, 22, -5.4, 1.5],
            [0, 34, -2, 1.5],
            [0, 42, 0, 1.6],
          ],
          6,
        ),
      ),
    },
    // Pale wing tips and a band around the tail.
    {
      slot: "ivory",
      weight: 1,
      sdf: flight(
        union(
          common(
            union(
              move(wing(27.7, 13.3, 1.75), 0, HIGH, 5),
              move(wing(24.2, 12.3, 1.65), 0, LOW, 3.4),
            ),
            (x) => 20.4 - Math.abs(x) + 0,
            0.2,
          ),
          common(
            (x, y, z) => fuselage(x, y, z) - 0.3,
            move(box(20, 20, 2.2), 0, 0, -11),
            0.2,
          ),
        ),
      ),
    },
    {
      slot: "dark",
      weight: 0.6,
      sdf: flight(
        both(move(turn(cylinder(4.1, 1.5, 1.2), 0, 0, 90), 7.6, -13.4, 11.2)),
      ),
    },
    {
      slot: "glass",
      weight: 0.3,
      sdf: flight(move(ellipsoid(3, 3.6, 3), 0, 7.4, 0.4)),
    },
  ] as Piece[],
};
