// Signed distances: a figurine is sculpted from volumes that melt into each
// other, like a cast piece, then turned into a mesh by mesh.ts. One unit is a
// hundredth of a unit of the board.

export type Sdf = (x: number, y: number, z: number) => number;
export type P2 = readonly [number, number];
export type P3 = readonly [number, number, number];

const RAD = Math.PI / 180;
const clamp = (value: number, low: number, high: number) =>
  value < low ? low : value > high ? high : value;

export const sphere =
  (r: number): Sdf =>
  (x, y, z) =>
    Math.sqrt(x * x + y * y + z * z) - r;

export const ellipsoid =
  (a: number, b: number, c: number): Sdf =>
  (x, y, z) => {
    const k0 = Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2);
    const k1 = Math.sqrt(
      (x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2,
    );
    return k1 < 1e-9 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1;
  };

/** Half sizes, with rounded edges inside them. */
export const box =
  (a: number, b: number, c: number, round = 0): Sdf =>
  (x, y, z) => {
    const qx = Math.abs(x) - a + round;
    const qy = Math.abs(y) - b + round;
    const qz = Math.abs(z) - c + round;
    return (
      Math.sqrt(
        Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2 + Math.max(qz, 0) ** 2,
      ) +
      Math.min(Math.max(qx, qy, qz), 0) -
      round
    );
  };

/** A drum around the y axis, of half height `h`. */
export const cylinder =
  (r: number, h: number, round = 0): Sdf =>
  (x, y, z) => {
    const dx = Math.sqrt(x * x + z * z) - r + round;
    const dy = Math.abs(y) - h + round;
    return (
      Math.min(Math.max(dx, dy), 0) +
      Math.sqrt(Math.max(dx, 0) ** 2 + Math.max(dy, 0) ** 2) -
      round
    );
  };

export const torus =
  (big: number, small: number): Sdf =>
  (x, y, z) =>
    Math.sqrt((Math.sqrt(x * x + z * z) - big) ** 2 + y * y) - small;

/** A limb between two balls of different sizes. */
export function limb(a: P3, b: P3, ra: number, rb = ra): Sdf {
  const [ax, ay, az] = a;
  const [bx, by, bz] = [b[0] - ax, b[1] - ay, b[2] - az];
  const l2 = bx * bx + by * by + bz * bz;
  const rr = ra - rb;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (x, y, z) => {
    const px = x - ax;
    const py = y - ay;
    const pz = z - az;
    const t = px * bx + py * by + pz * bz;
    const s = t - l2;
    const cx = px * l2 - bx * t;
    const cy = py * l2 - by * t;
    const cz = pz * l2 - bz * t;
    const x2 = cx * cx + cy * cy + cz * cz;
    const y2 = t * t * l2;
    const z2 = s * s * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(s) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - rb;
    if (Math.sign(t) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - ra;
    return (Math.sqrt(x2 * a2 * il2) + t * rr) * il2 - ra;
  };
}

function curve<T extends readonly number[]>(
  points: readonly T[],
  steps: number,
) {
  const out: number[][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(i + 2, points.length - 1)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      out.push(
        p1.map(
          (_, k) =>
            0.5 *
            (2 * p1[k] +
              (p2[k] - p0[k]) * t +
              (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t +
              (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t * t * t),
        ),
      );
    }
  }
  out.push([...points[points.length - 1]]);
  return out;
}

/** A smooth tube through [x, y, z, radius] points: a tail, a trunk, a rope. */
export function tube(
  points: readonly (readonly [number, number, number, number])[],
  steps = 6,
): Sdf {
  const at = curve(points, steps);
  return union(
    ...at
      .slice(1)
      .map((p, i) =>
        limb(
          [at[i][0], at[i][1], at[i][2]],
          [p[0], p[1], p[2]],
          at[i][3],
          p[3],
        ),
      ),
  );
}

/** A closed outline from a few points, drawn as a flowing curve. */
export const spline = (points: readonly P2[], steps = 6) =>
  curve(points, steps) as unknown as P2[];

/** Signed distance to a closed outline. */
export function polygon(points: readonly P2[]) {
  const n = points.length;
  const xs = Float64Array.from(points, (p) => p[0]);
  const ys = Float64Array.from(points, (p) => p[1]);
  const [left, right] = [Math.min(...xs), Math.max(...xs)];
  const [bottom, top] = [Math.min(...ys), Math.max(...ys)];
  return (px: number, py: number) => {
    // Far away, the distance to the box around the outline is enough.
    const out = Math.max(left - px, px - right, bottom - py, py - top);
    if (out > 9) return out;
    let d = Number.POSITIVE_INFINITY;
    let inside = false;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const ex = xs[j] - xs[i];
      const ey = ys[j] - ys[i];
      const wx = px - xs[i];
      const wy = py - ys[i];
      const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1), 0, 1);
      const bx = wx - ex * t;
      const by = wy - ey * t;
      d = Math.min(d, bx * bx + by * by);
      if (ys[i] > py !== ys[j] > py && px < (ex * wy) / ey + xs[i])
        inside = !inside;
    }
    return inside ? -Math.sqrt(d) : Math.sqrt(d);
  };
}

/** A turned piece: [radius, height] points from the bottom axis to the top one. */
export function lathe(points: readonly P2[], round = 0): Sdf {
  const outline = polygon([
    ...points,
    ...[...points].reverse().map(([r, y]): P2 => [-r, y]),
  ]);
  return (x, y, z) => outline(Math.sqrt(x * x + z * z), y) - round;
}

/** A flat outline in x and y given a thickness along z, with rounded edges. */
export function extrude(points: readonly P2[], half: number, round = 0): Sdf {
  const outline = polygon(points);
  return (x, y, z) => {
    const d = outline(x, y) + round;
    const w = Math.abs(z) - half + round;
    return (
      Math.min(Math.max(d, w), 0) +
      Math.sqrt(Math.max(d, 0) ** 2 + Math.max(w, 0) ** 2) -
      round
    );
  };
}

export function union(...parts: Sdf[]): Sdf {
  if (parts.length === 1) return parts[0];
  return (x, y, z) => {
    let d = parts[0](x, y, z);
    for (let i = 1; i < parts.length; i++) d = Math.min(d, parts[i](x, y, z));
    return d;
  };
}

/** Parts that melt together over a seam of width `k`. */
export function melt(k: number, ...parts: Sdf[]): Sdf {
  return (x, y, z) => {
    let d = parts[0](x, y, z);
    for (let i = 1; i < parts.length; i++) {
      const e = parts[i](x, y, z);
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - (h * h * k) / 4;
    }
    return d;
  };
}

/** What is left of `a` once `b` is carved out. */
export const carve =
  (a: Sdf, b: Sdf, k = 0.01): Sdf =>
  (x, y, z) => {
    const d = a(x, y, z);
    const e = -b(x, y, z);
    const h = Math.max(k - Math.abs(d - e), 0) / k;
    return Math.max(d, e) + (h * h * k) / 4;
  };

export const common =
  (a: Sdf, b: Sdf, k = 0.01): Sdf =>
  (x, y, z) => {
    const d = a(x, y, z);
    const e = b(x, y, z);
    const h = Math.max(k - Math.abs(d - e), 0) / k;
    return Math.max(d, e) + (h * h * k) / 4;
  };

/** A skin of the given thickness around a surface. */
export const skin =
  (a: Sdf, thickness: number): Sdf =>
  (x, y, z) =>
    Math.abs(a(x, y, z)) - thickness;

export const grow =
  (a: Sdf, by: number): Sdf =>
  (x, y, z) =>
    a(x, y, z) - by;

export const move =
  (a: Sdf, dx: number, dy: number, dz: number): Sdf =>
  (x, y, z) =>
    a(x - dx, y - dy, z - dz);

/** Turns in degrees around x, then y, then z. */
export function turn(a: Sdf, rx: number, ry = 0, rz = 0): Sdf {
  const [cx, sx] = [Math.cos(rx * RAD), Math.sin(rx * RAD)];
  const [cy, sy] = [Math.cos(ry * RAD), Math.sin(ry * RAD)];
  const [cz, sz] = [Math.cos(rz * RAD), Math.sin(rz * RAD)];
  return (x, y, z) => {
    // The inverse turns, last one first.
    const x1 = cz * x + sz * y;
    const y1 = -sz * x + cz * y;
    const x2 = cy * x1 - sy * z;
    const z2 = sy * x1 + cy * z;
    return a(x2, cx * y1 + sx * z2, -sx * y1 + cx * z2);
  };
}

export const scale =
  (a: Sdf, s: number): Sdf =>
  (x, y, z) =>
    a(x / s, y / s, z / s) * s;

/** Stretches along each axis; distances stay on the safe side. */
export function stretch(a: Sdf, sx: number, sy: number, sz: number): Sdf {
  const s = Math.min(sx, sy, sz);
  return (x, y, z) => a(x / sx, y / sy, z / sz) * s;
}

/** The same on the left and on the right. */
export const both =
  (a: Sdf): Sdf =>
  (x, y, z) =>
    a(Math.abs(x), y, z);

/** The same at the front and at the back. */
export const ends =
  (a: Sdf): Sdf =>
  (x, y, z) =>
    a(x, y, Math.abs(z));

/** `count` copies around the y axis. */
export function around(a: Sdf, count: number, from = 0): Sdf {
  const step = (Math.PI * 2) / count;
  return (x, y, z) => {
    const angle = Math.atan2(x, z) - from * RAD;
    const local = angle - step * Math.round(angle / step);
    const r = Math.sqrt(x * x + z * z);
    return a(r * Math.sin(local), y, r * Math.cos(local));
  };
}

/** Moves space before a shape is measured: bends, curls, flutes. */
export const warp =
  (a: Sdf, to: (x: number, y: number, z: number) => P3, slack = 1): Sdf =>
  (x, y, z) => {
    const p = to(x, y, z);
    return a(p[0], p[1], p[2]) * slack;
  };
