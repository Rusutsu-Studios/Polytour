import type { Piece } from "../mesh.ts";
import {
  around,
  box,
  lathe,
  melt,
  move,
  type Sdf,
  sphere,
  stretch,
  torus,
  union,
} from "../sdf.ts";

// A crown on its cushion.
const cushion = (() => {
  const square: Sdf = (x, y, z) => {
    const k = Math.max(Math.abs(x), Math.abs(z)) / 22;
    return (
      stretch(
        box(20.5, 7.6, 20.5, 6.8),
        1,
        1,
        1,
      )(
        x * (1 + 0.1 * (1 - Math.abs(Math.abs(x) - Math.abs(z)) / 22)),
        y * (1 + 0.55 * k * k),
        z,
      ) * 0.62
    );
  };
  return move(square, 0, 11.4, 0);
})();
/** Eight points on a ring that opens upward. */
const points: Sdf = (x, y, z) => {
  const angle = Math.atan2(x, z);
  const wave = Math.abs(Math.sin(angle * 4));
  const top = 47 - 13.5 * wave ** 0.75;
  const r = Math.sqrt(x * x + z * z);
  const wall = Math.abs(r - (14.8 + (y - 20) * 0.13)) - 1.5;
  return Math.max(wall, (y - top) * 0.55, 19 - y) * 0.85 - 0.3;
};
export default {
  yaw: 22,
  pieces: [
    { slot: "own", weight: 1.3, sdf: cushion },
    {
      slot: "gold",
      weight: 2.2,
      sdf: union(
        points,
        move(torus(15.4, 1.7), 0, 21, 0),
        move(torus(16, 1), 0, 27.6, 0),
        around(move(sphere(2.5), 0, 49, 18.4), 8),
      ),
    },
    // Velvet inside, stones outside.
    {
      slot: "deep",
      weight: 0.8,
      sdf: melt(
        3,
        lathe(
          [
            [0, 19],
            [13, 19],
            [14.4, 30],
            [12, 37.6],
            [6, 41.4],
            [0, 40.6],
          ],
          0.6,
        ),
      ),
    },
    {
      slot: "ivory",
      weight: 0.6,
      sdf: around(move(stretch(sphere(1.8), 1, 1, 0.8), 0, 24.2, 16.7), 16),
    },
    {
      slot: "own",
      weight: 0.6,
      sdf: around(move(stretch(sphere(2.9), 0.8, 1.15, 0.6), 0, 34.4, 18.2), 8),
    },
    {
      slot: "gold",
      weight: 0.6,
      sdf: union((x, y, z) => {
        const p = sphere(2.5)(Math.abs(x) - 19.6, y - 9.6, Math.abs(z) - 19.6);
        return p;
      }),
    },
  ] as Piece[],
};
