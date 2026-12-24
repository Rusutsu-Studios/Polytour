import type { Piece } from "../mesh.ts";
import { lathe, move, torus } from "../sdf.ts";

/** Top of the stand, where every figure is set. */
export const FLOOR = 4.2;

/** The same turned stand under every figure: its owner's colour, a gold ring. */
export const base: Piece[] = [
  {
    slot: "own",
    weight: 0.8,
    sdf: lathe(
      [
        [0, -2.2],
        [18.4, -2.2],
        [19.2, -1.2],
        [19.2, 0.2],
        [17.2, 1.4],
        [15.6, 3.4],
        [0, 3.4],
      ],
      0.8,
    ),
  },
  { slot: "gold", weight: 0.5, sdf: move(torus(16.6, 0.95), 0, 2.5, 0) },
];
