import type { Piece } from "../mesh.ts";
import {
  common,
  lathe,
  limb,
  move,
  type Sdf,
  sphere,
  torus,
  turn,
  union,
} from "../sdf.ts";

// A desk globe on a turned foot, held by a brass meridian.
const R = 22;
const DEG = Math.PI / 180;
/** Rough land masses: [latitude, longitude, reach in degrees, stretch]. */
const LAND = [
  // Europe and Africa face the player.
  [50, 12, 15, 1.5],
  [58, 26, 14, 1.8],
  [40, -4, 7, 1.2],
  [18, 4, 21, 1.5],
  [4, 20, 19, 1],
  [-16, 24, 14, 0.9],
  [-27, 23, 9, 1],
  // Asia.
  [52, 60, 22, 2],
  [55, 95, 24, 2.2],
  [36, 78, 17, 1.8],
  [32, 105, 18, 1.4],
  [20, 77, 10, 0.8],
  [14, 101, 9, 0.8],
  [62, 130, 18, 2],
  [25, 46, 11, 1],
  // Oceania, the Americas and Greenland.
  [-25, 134, 16, 1.5],
  [52, -100, 24, 1.9],
  [40, -98, 18, 1.7],
  [62, -150, 12, 1.8],
  [22, -102, 9, 0.9],
  [-6, -60, 18, 1.1],
  [-22, -58, 13, 0.9],
  [-40, -68, 8, 0.6],
  [73, -40, 12, 1.4],
] as const;
const land: Sdf = (x, y, z) => {
  const r = Math.sqrt(x * x + y * y + z * z) || 1;
  const lat = Math.asin(y / r) / DEG;
  const lon = Math.atan2(x, z) / DEG;
  let d = 99;
  for (const [a, o, reach, wide] of LAND) {
    const along =
      (((lon - o + 540) % 360) - 180) * Math.cos((a * Math.PI) / 180);
    const e = Math.sqrt((lat - a) ** 2 + (along / wide) ** 2) - reach * 0.8;
    const k = 7;
    const h = Math.max(k - Math.abs(d - e), 0) / k;
    d = Math.min(d, e) - (h * h * k) / 4;
  }
  return (d * DEG * r) / 1.6;
};
const tilt = (a: Sdf) => move(turn(a, 0, 0, -23), 0, 48, 0);
export default {
  yaw: 8,
  pieces: [
    { slot: "own", weight: 1.4, sdf: tilt(sphere(R)) },
    {
      slot: "ivory",
      weight: 2.6,
      sdf: tilt(
        common(
          sphere(R + 1),
          common(land, (x, y, z) => R - 2 - Math.hypot(x, y, z)),
          0.5,
        ),
      ),
    },
    {
      slot: "gold",
      weight: 1.5,
      sdf: union(
        // Half a ring from pole to pole, and the axis.
        tilt(common(turn(torus(R + 4, 1.35), 90), (x) => x - 1.5, 0.3)),
        tilt(limb([0, -R - 5.4, 0], [0, -R + 1, 0], 1.3)),
        tilt(limb([0, R + 5.4, 0], [0, R - 1, 0], 1.3)),
        tilt(move(sphere(2.3), 0, R + 6, 0)),
        tilt(move(sphere(2.3), 0, -R - 6, 0)),
        lathe(
          [
            [0, 3],
            [10.4, 3],
            [10, 5.4],
            [4.6, 8],
            [2.6, 12],
            [3.6, 15.4],
            [2.2, 18],
            [0, 24],
          ],
          0.5,
        ),
      ),
    },
  ] as Piece[],
};
