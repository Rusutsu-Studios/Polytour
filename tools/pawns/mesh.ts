// Turns a sculpted figurine into light meshes, one per colour.
import type { Slot } from "../../src/client/scene/pawns/paint.js";
import type { P3, Sdf } from "./sdf.ts";

export type Piece = {
  readonly slot: Slot;
  readonly sdf: Sdf;
  /** Share of the triangles this piece deserves. */
  readonly weight?: number;
};
export type Mesh = {
  slot: Slot;
  position: number[];
  normal: number[];
  /** How open each point is: 0 deep in a hollow, 1 in the open. */
  open: number[];
  index: number[];
};

const LOW = [-36, -4, -36] as const;
const HIGH = [36, 92, 36] as const;
const BLOCK = 8;

function gradient(sdf: Sdf, x: number, y: number, z: number) {
  const e = 0.05;
  const gx = sdf(x + e, y, z) - sdf(x - e, y, z);
  const gy = sdf(x, y + e, z) - sdf(x, y - e, z);
  const gz = sdf(x, y, z + e) - sdf(x, y, z - e);
  const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [gx / l, gy / l, gz / l, l / (2 * e)] as const;
}

/** Naive surface nets, on the blocks the surface crosses only. */
export function surface(sdf: Sdf, cell: number) {
  const size = LOW.map(
    (low, axis) => Math.ceil((HIGH[axis] - low) / cell / BLOCK) * BLOCK + 1,
  );
  const [nx, ny, nz] = size;
  const field = new Float32Array(nx * ny * nz);
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const reach = ((BLOCK * cell * Math.sqrt(3)) / 2) * 1.6 + cell;
  // Big empty blocks are settled with one measure each.
  const BIG = BLOCK * 4;
  const far = ((BIG * cell * Math.sqrt(3)) / 2) * 1.8 + cell;
  const settled = new Map<number, number>();
  const big = (i: number, j: number, k: number) => {
    const [a, b, c] = [i, j, k].map((n) => Math.floor(n / BIG));
    const key = a + 100 * (b + 100 * c);
    let d = settled.get(key);
    if (d === undefined) {
      d = sdf(
        LOW[0] + (a + 0.5) * BIG * cell,
        LOW[1] + (b + 0.5) * BIG * cell,
        LOW[2] + (c + 0.5) * BIG * cell,
      );
      settled.set(key, d);
    }
    return d;
  };
  field.fill(1);
  const crossed: P3[] = [];
  for (let k = 0; k < nz; k += BLOCK)
    for (let j = 0; j < ny; j += BLOCK)
      for (let i = 0; i < nx; i += BLOCK) {
        if (big(i, j, k) > far) continue;
        const middle = sdf(
          LOW[0] + (i + BLOCK / 2) * cell,
          LOW[1] + (j + BLOCK / 2) * cell,
          LOW[2] + (k + BLOCK / 2) * cell,
        );
        const near = Math.abs(middle) < reach;
        if (near) crossed.push([i, j, k]);
        for (let c = k; c < Math.min(k + BLOCK, nz); c++)
          for (let b = j; b < Math.min(j + BLOCK, ny); b++)
            for (let a = i; a < Math.min(i + BLOCK, nx); a++)
              field[at(a, b, c)] = near
                ? sdf(LOW[0] + a * cell, LOW[1] + b * cell, LOW[2] + c * cell)
                : middle;
      }
  const vertex = new Int32Array(nx * ny * nz).fill(-1);
  const position: number[] = [];
  const corner = new Float32Array(8);
  const corners = Array.from({ length: 8 }, (_, n) =>
    at(n & 1, (n >> 1) & 1, n >> 2),
  );
  const cells = (
    from: number,
    visit: (i: number, j: number, k: number) => void,
  ) => {
    for (const [i0, j0, k0] of crossed)
      for (let k = Math.max(k0, from); k < Math.min(k0 + BLOCK, nz - 1); k++)
        for (let j = Math.max(j0, from); j < Math.min(j0 + BLOCK, ny - 1); j++)
          for (
            let i = Math.max(i0, from);
            i < Math.min(i0 + BLOCK, nx - 1);
            i++
          )
            visit(i, j, k);
  };
  cells(0, (i, j, k) => {
    const here = at(i, j, k);
    let mask = 0;
    for (let n = 0; n < 8; n++) {
      corner[n] = field[here + corners[n]];
      if (corner[n] < 0) mask |= 1 << n;
    }
    if (mask === 0 || mask === 255) return;
    let [sx, sy, sz, count] = [0, 0, 0, 0];
    for (let n = 0; n < 8; n++)
      for (const bit of [1, 2, 4]) {
        const m = n | bit;
        if (m === n || corner[n] < 0 === corner[m] < 0) continue;
        const t = corner[n] / (corner[n] - corner[m]);
        sx += (n & 1) + (bit === 1 ? t : 0);
        sy += ((n >> 1) & 1) + (bit === 2 ? t : 0);
        sz += (n >> 2) + (bit === 4 ? t : 0);
        count++;
      }
    let x = LOW[0] + (i + sx / count) * cell;
    let y = LOW[1] + (j + sy / count) * cell;
    let z = LOW[2] + (k + sz / count) * cell;
    for (let step = 0; step < 2; step++) {
      const d = sdf(x, y, z);
      if (Math.abs(d) < 0.004) break;
      const e = 0.04;
      const gx = (sdf(x + e, y, z) - d) / e;
      const gy = (sdf(x, y + e, z) - d) / e;
      const gz = (sdf(x, y, z + e) - d) / e;
      const slope = Math.max(gx * gx + gy * gy + gz * gz, 0.16);
      const by = Math.max(-cell, Math.min(cell, d / slope));
      x -= gx * by;
      y -= gy * by;
      z -= gz * by;
    }
    vertex[at(i, j, k)] = position.length / 3;
    position.push(x, y, z);
  });
  const index: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) =>
    flip ? index.push(a, c, b, a, d, c) : index.push(a, b, c, a, c, d);
  cells(1, (i, j, k) => {
    const inside = field[at(i, j, k)] < 0;
    const v = (a: number, b: number, c: number) =>
      vertex[at(i - a, j - b, k - c)];
    if (inside !== field[at(i + 1, j, k)] < 0)
      quad(v(0, 1, 1), v(0, 0, 1), v(0, 0, 0), v(0, 1, 0), !inside);
    if (inside !== field[at(i, j + 1, k)] < 0)
      quad(v(1, 0, 1), v(1, 0, 0), v(0, 0, 0), v(0, 0, 1), !inside);
    if (inside !== field[at(i, j, k + 1)] < 0)
      quad(v(1, 1, 0), v(0, 1, 0), v(0, 0, 0), v(1, 0, 0), !inside);
  });
  return {
    position: new Float32Array(position),
    index: new Uint32Array(index),
  };
}

/** Normals of the sculpture itself, and how closed in each point is. */
export function finish(
  slot: Slot,
  own: Sdf,
  whole: Sdf,
  position: Float32Array,
  index: Uint32Array,
): Mesh {
  const used = new Map<number, number>();
  const mesh: Mesh = { slot, position: [], normal: [], open: [], index: [] };
  const round = (value: number) => Math.round(value * 1e3) / 1e3;
  for (const old of index) {
    let fresh = used.get(old);
    if (fresh === undefined) {
      fresh = used.size;
      used.set(old, fresh);
      const x = position[old * 3];
      const y = position[old * 3 + 1];
      const z = position[old * 3 + 2];
      const [nx, ny, nz] = gradient(own, x, y, z);
      let hidden = 0;
      let share = 0.55;
      for (const step of [0.7, 1.6, 3.2, 6, 10]) {
        const room = whole(x + nx * step, y + ny * step, z + nz * step);
        hidden += share * Math.max(0, 1 - Math.max(room, 0) / step);
        share *= 0.7;
      }
      mesh.position.push(round(x), round(y), round(z));
      mesh.normal.push(round(nx), round(ny), round(nz));
      mesh.open.push(round(Math.max(0, 1 - hidden * 0.62)));
    }
    mesh.index.push(fresh);
  }
  return mesh;
}
