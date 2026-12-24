import type { Kit, Slot } from "./kit.ts";

// Turns the parts of a kit into one mesh and works out how much light each of its
// corners gets: soft shadows under eaves, in doorways and where a building meets
// its base. They are part of the model, so the board pays nothing for them.

export type Sculpted = {
  slots: Slot[];
  /** One number per corner: which entry of `slots` it is painted with. */
  slot: number[];
  position: number[];
  normal: number[];
  /** From 0, deep in a hollow, to 1, in the open. */
  open: number[];
  index: number[];
};

const RAYS = 56;
/** How far a neighbour can be and still take light away. */
const REACH = 17;
/** Edges are split where the shadow in their middle differs from their ends by this. */
const UNEVEN = 0.1;
const STOPS = [0.14, 0.32, 0.5, 0.68, 0.86];
const SHORTEST = 2.6;
/** Light of a corner that lies inside another part. */
const HIDDEN = -1;

const directions = Array.from({ length: RAYS }, (_, i) => {
  // Cosine-weighted around +z, on a golden spiral.
  const r = Math.sqrt((i + 0.5) / RAYS);
  const angle = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.cos(angle) * r, Math.sin(angle) * r, Math.sqrt(1 - r * r)];
});

/** Distance to the first triangle in the way of a ray, negative when it is seen from inside. */
function tree(position: readonly number[], index: readonly number[]) {
  const count = index.length / 3;
  const corner = (t: number, k: number, axis: number) =>
    position[index[t * 3 + k] * 3 + axis];
  const middle = new Float64Array(count * 3);
  for (let t = 0; t < count; t++)
    for (let axis = 0; axis < 3; axis++)
      middle[t * 3 + axis] =
        corner(t, 0, axis) + corner(t, 1, axis) + corner(t, 2, axis);
  const order: number[] = [];
  /** Six bounds per node, then where to jump when the node is missed. */
  const bounds: number[] = [];
  const skip: number[] = [];
  /** Triangles of a leaf: first and count, or a count of 0 for a branch. */
  const leaf: number[] = [];
  const build = (triangles: number[]) => {
    const node = skip.length;
    const low = [1e9, 1e9, 1e9];
    const high = [-1e9, -1e9, -1e9];
    for (const t of triangles)
      for (let k = 0; k < 3; k++)
        for (let axis = 0; axis < 3; axis++) {
          const value = corner(t, k, axis);
          if (value < low[axis]) low[axis] = value;
          if (value > high[axis]) high[axis] = value;
        }
    bounds.push(...low, ...high);
    skip.push(0);
    if (triangles.length <= 4) {
      leaf.push(order.length, triangles.length);
      order.push(...triangles);
    } else {
      leaf.push(0, 0);
      const spans = high.map((h, axis) => h - low[axis]);
      const axis = spans.indexOf(Math.max(...spans));
      const sorted = [...triangles].sort(
        (a, b) => middle[a * 3 + axis] - middle[b * 3 + axis],
      );
      const half = sorted.length >> 1;
      build(sorted.slice(0, half));
      build(sorted.slice(half));
    }
    skip[node] = skip.length;
  };
  build(Array.from({ length: count }, (_, t) => t));
  const box = Float64Array.from(bounds);
  const jump = Int32Array.from(skip);
  const leaves = Int32Array.from(leaf);
  // One corner and two edges per triangle, in the order of the leaves.
  const faces = new Float64Array(count * 9);
  order.forEach((t, i) => {
    for (let axis = 0; axis < 3; axis++) {
      const a = corner(t, 0, axis);
      faces[i * 9 + axis] = a;
      faces[i * 9 + 3 + axis] = corner(t, 1, axis) - a;
      faces[i * 9 + 6 + axis] = corner(t, 2, axis) - a;
    }
  });
  const nodes = jump.length;
  return (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    far: number,
  ) => {
    const ix = 1 / (dx || 1e-9);
    const iy = 1 / (dy || 1e-9);
    const iz = 1 / (dz || 1e-9);
    let best = far;
    let inside = false;
    let node = 0;
    while (node < nodes) {
      const at = node * 6;
      const x0 = (box[at] - ox) * ix;
      const x1 = (box[at + 3] - ox) * ix;
      const y0 = (box[at + 1] - oy) * iy;
      const y1 = (box[at + 4] - oy) * iy;
      const z0 = (box[at + 2] - oz) * iz;
      const z1 = (box[at + 5] - oz) * iz;
      const enter = Math.max(
        0,
        x0 < x1 ? x0 : x1,
        y0 < y1 ? y0 : y1,
        z0 < z1 ? z0 : z1,
      );
      const leave = Math.min(
        best,
        x0 > x1 ? x0 : x1,
        y0 > y1 ? y0 : y1,
        z0 > z1 ? z0 : z1,
      );
      if (enter > leave) {
        node = jump[node];
        continue;
      }
      const end = leaves[node * 2] + leaves[node * 2 + 1];
      for (let i = leaves[node * 2]; i < end; i++) {
        const f = i * 9;
        const ex = faces[f + 3];
        const ey = faces[f + 4];
        const ez = faces[f + 5];
        const fx = faces[f + 6];
        const fy = faces[f + 7];
        const fz = faces[f + 8];
        const px = dy * fz - dz * fy;
        const py = dz * fx - dx * fz;
        const pz = dx * fy - dy * fx;
        const determinant = ex * px + ey * py + ez * pz;
        if (determinant < 1e-9 && determinant > -1e-9) continue;
        const sx = ox - faces[f];
        const sy = oy - faces[f + 1];
        const sz = oz - faces[f + 2];
        const u = (sx * px + sy * py + sz * pz) / determinant;
        if (u < 0 || u > 1) continue;
        const qx = sy * ez - sz * ey;
        const qy = sz * ex - sx * ez;
        const qz = sx * ey - sy * ex;
        const v = (dx * qx + dy * qy + dz * qz) / determinant;
        if (v < 0 || u + v > 1) continue;
        const t = (fx * qx + fy * qy + fz * qz) / determinant;
        if (t > 0.02 && t < best) {
          best = t;
          inside = determinant < 0;
        }
      }
      node++;
    }
    return inside ? -best : best;
  };
}

export function sculpt(kit: Kit): Sculpted {
  const slots = [...new Set(kit.parts.map(({ slot }) => slot))];
  const position: number[] = [];
  const normal: number[] = [];
  const slot: number[] = [];
  const flat: boolean[] = [];
  let index: number[] = [];
  for (const part of kit.parts) {
    const first = slot.length;
    position.push(...part.position);
    normal.push(...part.normal);
    for (let i = 0; i < part.position.length / 3; i++) {
      slot.push(slots.indexOf(part.slot));
      flat.push(part.flat);
    }
    index.push(...part.index.map((i) => i + first));
  }
  // A pane lies on its wall and must not shade it.
  let first = 0;
  const solid = kit.parts.flatMap((part) => {
    const from = first;
    first += part.position.length / 3;
    return part.flat ? [] : part.index.map((i) => i + from);
  });
  const hit = tree(position, solid);
  const shine = (p: number[], n: number[]) => {
    const o = n.map((value, k) => p[k] + value * 0.12);
    const side = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = [
      n[1] * side[2] - n[2] * side[1],
      n[2] * side[0] - n[0] * side[2],
      n[0] * side[1] - n[1] * side[0],
    ];
    const l = Math.hypot(...u);
    const x = u.map((value) => value / l);
    const y = [
      n[1] * x[2] - n[2] * x[1],
      n[2] * x[0] - n[0] * x[2],
      n[0] * x[1] - n[1] * x[0],
    ];
    let light = 0;
    let inside = 0;
    for (const [a, b, c] of directions) {
      const dx = x[0] * a + y[0] * b + n[0] * c;
      const dy = x[1] * a + y[1] * b + n[1] * c;
      const dz = x[2] * a + y[2] * b + n[2] * c;
      let far = REACH;
      // The space itself is a floor.
      if (dy < -0.001) far = Math.min(far, Math.max(0, o[1]) / -dy);
      const free = hit(o[0], o[1], o[2], dx, dy, dz, far);
      if (free < 0) inside++;
      light += (Math.abs(free) / REACH) ** 0.55;
    }
    return inside > RAYS * 0.3 ? HIDDEN : light / RAYS;
  };
  const vector = (list: number[], i: number) => list.slice(i * 3, i * 3 + 3);
  const open = slot.map((_, i) =>
    shine(vector(position, i), vector(normal, i)),
  );
  // Splits an edge where a shadow falls on it, the same on both of its sides.
  const settled = new Set<string>();
  for (let round = 0; round < 4; round++) {
    const middles = new Map<string, number>();
    const middle = (a: number, b: number) => {
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      if (flat[a] || settled.has(key)) return -1;
      const made = middles.get(key);
      if (made !== undefined) return made;
      const [p, q, m, n] = [
        vector(position, a),
        vector(position, b),
        vector(normal, a),
        vector(normal, b),
      ];
      const long = Math.hypot(...p.map((value, k) => value - q[k]));
      const between = (t: number) => {
        const w = m.map((value, k) => value * (1 - t) + n[k] * t);
        const l = Math.hypot(...w) || 1;
        return {
          at: p.map((value, k) => value * (1 - t) + q[k] * t),
          facing: w.map((value) => value / l),
        };
      };
      // Cuts where the shade differs most from what the two ends would give.
      let worst = 0;
      let cut = 0;
      if (long >= SHORTEST)
        for (const t of STOPS) {
          const { at, facing } = between(t);
          const seen = shine(at, facing);
          if (seen === HIDDEN) continue;
          const [from, to] = [open[a], open[b]];
          const guess =
            from === HIDDEN
              ? to
              : to === HIDDEN
                ? from
                : from * (1 - t) + to * t;
          const off = guess === HIDDEN ? 1 : Math.abs(seen - guess);
          if (off > worst) {
            worst = off;
            cut = t;
          }
        }
      if (worst < UNEVEN) {
        settled.add(key);
        return -1;
      }
      const fresh = slot.length;
      const { at, facing } = between(cut);
      position.push(...at);
      normal.push(...facing);
      slot.push(slot[a]);
      open.push(shine(at, facing));
      middles.set(key, fresh);
      return fresh;
    };
    const next: number[] = [];
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = index.slice(t, t + 3);
      const [ab, bc, ca] = [middle(a, b), middle(b, c), middle(c, a)];
      const cut = [ab, bc, ca].filter((m) => m >= 0).length;
      if (cut === 0) next.push(a, b, c);
      else if (cut === 3)
        next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (cut === 1) {
        if (ab >= 0) next.push(a, ab, c, ab, b, c);
        else if (bc >= 0) next.push(b, bc, a, bc, c, a);
        else next.push(c, ca, b, ca, a, b);
      } else if (ab < 0) next.push(c, ca, bc, ca, a, b, ca, b, bc);
      else if (bc < 0) next.push(a, ab, ca, ab, b, c, ab, c, ca);
      else next.push(b, bc, ab, bc, c, a, bc, a, ab);
    }
    if (next.length === index.length) break;
    index = next;
  }
  // Leaves out what nobody can see: inside another part, or under the building.
  const kept: number[] = [];
  for (let t = 0; t < index.length; t += 3) {
    const corners = index.slice(t, t + 3);
    const facing = [0, 1, 2].map((k) =>
      corners.reduce((sum, i) => sum + normal[i * 3 + k] / 3, 0),
    );
    const seen = (...weights: number[]) =>
      shine(
        [0, 1, 2].map((k) =>
          corners.reduce(
            (sum, i, c) => sum + position[i * 3 + k] * weights[c],
            0,
          ),
        ),
        facing,
      ) > 0.02;
    if (
      corners.some((i) => open[i] > 0.02) ||
      seen(0.34, 0.33, 0.33) ||
      seen(0.6, 0.2, 0.2) ||
      seen(0.2, 0.6, 0.2) ||
      seen(0.2, 0.2, 0.6)
    )
      kept.push(...corners);
  }
  index = kept;
  // What dips into another part takes the shade of its surroundings.
  for (let round = 0; round < 6 && open.includes(HIDDEN); round++) {
    const sums = new Map<number, number[]>();
    for (let t = 0; t < index.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [index[t + k], index[t + ((k + 1) % 3)]];
        for (const [i, j] of [
          [a, b],
          [b, a],
        ])
          if (open[i] === HIDDEN && open[j] !== HIDDEN)
            sums.set(i, [...(sums.get(i) ?? []), open[j]]);
      }
    for (const [i, near] of sums)
      open[i] =
        (near.reduce((sum, value) => sum + value, 0) / near.length) * 0.92;
  }
  return {
    slots,
    slot,
    position,
    normal,
    open: open.map((value) => (value === HIDDEN ? 1 : value)),
    index,
  };
}
