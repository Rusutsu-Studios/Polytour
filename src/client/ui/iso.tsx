import type { ReactNode } from "react";

/**
 * Small isometric toys drawn in SVG, all on the same lot: `a` runs to the lower
 * right, `b` to the lower left and `z` up. The lot spans -55 to 55 on both.
 */
export type Spot = readonly [a: number, b: number, z: number];

export const LOT = 55;
const CENTRE_X = 120;
const CENTRE_Y = 140;

export function spot([a, b, z]: Spot): [number, number] {
  return [CENTRE_X + a - b, CENTRE_Y + (a + b) / 2 - z];
}
export function points(...spots: readonly Spot[]): string {
  return spots.map((each) => spot(each).join(",")).join(" ");
}

/** A window or door lying on the lower-left face of a wall standing at `b`. */
export function onLeft(b: number, a: number, z: number, w: number, h: number) {
  return points([a, b, z], [a + w, b, z], [a + w, b, z + h], [a, b, z + h]);
}
/** The same on the lower-right face of a wall standing at `a`. */
export function onRight(a: number, b: number, z: number, w: number, h: number) {
  return points([a, b, z], [a, b - w, z], [a, b - w, z + h], [a, b, z + h]);
}

export function Box({
  a,
  b,
  z = 0,
  w,
  d,
  h,
  tone = "wall",
}: {
  a: number;
  b: number;
  z?: number;
  w: number;
  d: number;
  h: number;
  /** Names the pair of classes that colour its lit and shaded sides. */
  tone?: string;
}) {
  const [a1, b1, z1] = [a + w, b + d, z + h];
  return (
    <>
      <polygon
        className={`iso-${tone}`}
        points={points([a, b1, z], [a1, b1, z], [a1, b1, z1], [a, b1, z1])}
      />
      <polygon
        className={`iso-${tone}-shade`}
        points={points([a1, b1, z], [a1, b, z], [a1, b, z1], [a1, b1, z1])}
      />
      <polygon
        className={`iso-${tone}-top`}
        points={points([a, b, z1], [a1, b, z1], [a1, b1, z1], [a, b1, z1])}
      />
    </>
  );
}

export function Tree({
  a,
  b,
  size = 1,
}: {
  a: number;
  b: number;
  size?: number;
}) {
  const [x, y] = spot([a, b, 0]);
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path className="iso-wood" d="M-3-14h6V0h-6z" />
      <circle className="iso-leaf" cy="-25" r="15" />
      <path className="iso-shine" d="M-8-28a9 9 0 0 1 7-6" />
    </g>
  );
}

export function Palm({
  a,
  b,
  size = 1,
}: {
  a: number;
  b: number;
  size?: number;
}) {
  const [x, y] = spot([a, b, 0]);
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path className="iso-wood" d="M-4 1c0-20 2-34 8-50l7 3C5-32 4-16 5 1z" />
      <path
        className="iso-leaf"
        d="M8-49c-8-12-22-13-32-3 8-2 12 0 14 5-6 3-9 9-8 17 8-10 17-15 26-19z"
      />
      <path
        className="iso-leaf"
        d="M8-49c4-14 17-20 30-14-8 1-11 5-11 9 8 1 12 7 13 15-10-8-20-10-32-10z"
      />
      <path
        className="iso-leaf"
        d="M8-49c-5-11-1-22 10-28-2 7 0 10 4 12-4 5-9 9-14 16z"
      />
    </g>
  );
}

/** The square piece of board every toy stands on. */
export function Lot({
  ground = "grass",
  children,
}: {
  ground?: "grass" | "sand" | "sea" | "paving" | "tarmac";
  children: ReactNode;
}) {
  const depth = -17;
  return (
    <>
      <polygon
        className="iso-edge"
        points={points(
          [-LOT, LOT, 0],
          [LOT, LOT, 0],
          [LOT, LOT, depth],
          [-LOT, LOT, depth],
        )}
      />
      <polygon
        className="iso-edge-shade"
        points={points(
          [LOT, LOT, 0],
          [LOT, -LOT, 0],
          [LOT, -LOT, depth],
          [LOT, LOT, depth],
        )}
      />
      <polygon
        className={`iso-${ground}`}
        points={points(
          [-LOT, -LOT, 0],
          [LOT, -LOT, 0],
          [LOT, LOT, 0],
          [-LOT, LOT, 0],
        )}
      />
      {children}
    </>
  );
}
