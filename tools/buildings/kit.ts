import * as THREE from "three";
import type { Slot } from "../../src/client/scene/buildings/paint.js";

export type { Slot };

// Building blocks of the town: every shape has softened edges that catch the light,
// like a cast piece. One unit is a hundredth of a unit of the board, the front
// looks toward +z and a building stands on y = 0.

export type P2 = readonly [number, number];
export type P3 = readonly [number, number, number];
export type Raw = {
  slot: Slot;
  /** Lies on a wall or a roof: it casts no shade and stays as it is. */
  flat: boolean;
  position: number[];
  normal: number[];
  index: number[];
};

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Collects triangles; each turns toward the normals of its corners. */
class Shape3 {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly index: number[] = [];
  point(p: P3, n: P3) {
    this.position.push(...p);
    this.normal.push(...n);
    return this.position.length / 3 - 1;
  }
  private get(list: number[], i: number): P3 {
    return [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]];
  }
  tri(a: number, b: number, c: number) {
    const [p, q, r] = [a, b, c].map((i) => this.get(this.position, i));
    const n = cross(sub(q, p), sub(r, p));
    if (Math.hypot(...n) < 1e-7) return;
    const [u, v, w] = [a, b, c].map((i) => this.get(this.normal, i));
    const facing = dot(n, [
      u[0] + v[0] + w[0],
      u[1] + v[1] + w[1],
      u[2] + v[2] + w[2],
    ]);
    if (facing >= 0) this.index.push(a, b, c);
    else this.index.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
}

/** Moves every side of a closed outline inward by `by`, corners mitred. */
function inset(points: readonly P2[], by: number): P2[] {
  const n = points.length;
  return points.map((p, i) => {
    const a = points[(i + n - 1) % n];
    const b = points[(i + 1) % n];
    const [ux, uy] = [p[0] - a[0], p[1] - a[1]];
    const [vx, vy] = [b[0] - p[0], b[1] - p[1]];
    const lu = Math.hypot(ux, uy) || 1;
    const lv = Math.hypot(vx, vy) || 1;
    const n1 = [-uy / lu, ux / lu];
    const n2 = [-vy / lv, vx / lv];
    const mx = n1[0] + n2[0];
    const my = n1[1] + n2[1];
    const k = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (mx * by) / k, p[1] + (my * by) / k];
  });
}

const area = (points: readonly P2[]) =>
  points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return sum + x * v - u * y;
  }, 0) / 2;
const SOFT = Math.cos((42 * Math.PI) / 180);

/** An outline in x and y given a depth along z, with openings cut through it. */
function slab(
  outline: readonly P2[],
  depth: number,
  bevel: number,
  holes: readonly (readonly P2[])[],
  back: boolean,
) {
  const shape = new Shape3();
  // An opening needs a sill: its own soft edge and the one of the wall below it.
  const sill = Math.min(...outline.map(([, y]) => y)) + bevel * 2 + 0.1;
  const cuts = holes.map((hole) =>
    hole.map(([x, y]): P2 => [x, Math.max(y, sill)]),
  );
  const loops = [
    area(outline) > 0 ? [...outline] : [...outline].reverse(),
    ...cuts.map((hole) => (area(hole) < 0 ? [...hole] : [...hole].reverse())),
  ];
  const caps = loops.map((loop) => inset(loop, bevel));
  const flat = caps.flat();
  const faces = THREE.ShapeUtils.triangulateShape(
    caps[0].map(([x, y]) => new THREE.Vector2(x, y)),
    caps.slice(1).map((loop) => loop.map(([x, y]) => new THREE.Vector2(x, y))),
  );
  for (const side of back ? [1, -1] : [1]) {
    const cap = flat.map(([x, y]) =>
      shape.point([x, y, (side * depth) / 2], [0, 0, side]),
    );
    for (const [a, b, c] of faces) shape.tri(cap[a], cap[b], cap[c]);
    let first = 0;
    const z = side * (depth / 2 - bevel);
    for (const loop of loops) {
      const n = loop.length;
      const normals = loop.map((p, i): P2 => {
        const q = loop[(i + 1) % n];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        return [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
      });
      const edges = loop.map((p, i) => {
        const q = loop[(i + 1) % n];
        const own = normals[i];
        const before = normals[(i + n - 1) % n];
        const after = normals[(i + 1) % n];
        const soft = (m: P2) => own[0] * m[0] + own[1] * m[1] > SOFT;
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        const cut = Math.min(bevel, l * 0.4) / l;
        const at = (t: number, m: P2, smooth: boolean) => {
          const [nx, ny] = smooth
            ? [own[0] + m[0], own[1] + m[1]]
            : [own[0], own[1]];
          const k = Math.hypot(nx, ny) || 1;
          const xy = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
          return [z, back ? 0 : -depth / 2].map((level) =>
            shape.point([xy[0], xy[1], level], [nx / k, ny / k, 0]),
          );
        };
        return {
          start: at(soft(before) ? 0 : cut, before, soft(before)),
          end: at(soft(after) ? 1 : 1 - cut, after, soft(after)),
        };
      });
      edges.forEach(({ start, end }, i) => {
        const next = edges[(i + 1) % n].start;
        const [c0, c1] = [cap[first + i], cap[first + ((i + 1) % n)]];
        shape.quad(start[0], end[0], end[1], start[1]);
        shape.quad(c0, c1, end[0], start[0]);
        shape.quad(end[0], next[0], next[1], end[1]);
        shape.tri(c1, end[0], next[0]);
      });
      first += n;
    }
  }
  return shape;
}

/** A solid with flat faces and softened edges, from loops of its corners. */
function solid(
  corners: readonly P3[],
  faces: readonly number[][],
  bevel: number,
) {
  const shape = new Shape3();
  const middle = corners.reduce<P3>(
    (sum, c) => [
      sum[0] + c[0] / corners.length,
      sum[1] + c[1] / corners.length,
      sum[2] + c[2] / corners.length,
    ],
    [0, 0, 0],
  );
  const made = faces.map((loop) => {
    const [a, b, c] = loop.map((i) => corners[i]);
    let n = unit(cross(sub(b, a), sub(c, a)));
    let ring = loop;
    if (dot(n, sub(a, middle)) < 0) {
      n = [-n[0], -n[1], -n[2]];
      ring = [...loop].reverse();
    }
    const points = new Map<number, number>();
    ring.forEach((corner, i) => {
      const p = corners[corner];
      const q = corners[ring[(i + ring.length - 1) % ring.length]];
      const r = corners[ring[(i + 1) % ring.length]];
      const u = unit(sub(p, q));
      const v = unit(sub(r, p));
      const nu = cross(n, u);
      const nv = cross(n, v);
      const k = Math.max(0.3, 1 + dot(nu, nv));
      const cut = Math.min(
        bevel,
        Math.hypot(...sub(p, q)) * 0.3,
        Math.hypot(...sub(r, p)) * 0.3,
      );
      points.set(
        corner,
        shape.point(
          [
            p[0] + ((nu[0] + nv[0]) * cut) / k,
            p[1] + ((nu[1] + nv[1]) * cut) / k,
            p[2] + ((nu[2] + nv[2]) * cut) / k,
          ],
          n,
        ),
      );
    });
    const list = ring.map((corner) => points.get(corner) as number);
    for (let i = 1; i + 1 < list.length; i++)
      shape.tri(list[0], list[i], list[i + 1]);
    return { ring, points };
  });
  const at = (face: number, corner: number) =>
    made[face].points.get(corner) as number;
  made.forEach(({ ring }, f) => {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const g = made.findIndex(
        ({ ring: other }, k) =>
          k > f &&
          other.some((c, j) => c === b && other[(j + 1) % other.length] === a),
      );
      if (g >= 0) shape.quad(at(f, a), at(f, b), at(g, b), at(g, a));
    });
  });
  corners.forEach((_, corner) => {
    const around: number[] = [];
    let f = made.findIndex(({ ring }) => ring.includes(corner));
    const first = f;
    do {
      around.push(at(f, corner));
      const { ring } = made[f];
      const before =
        ring[(ring.indexOf(corner) + ring.length - 1) % ring.length];
      f = made.findIndex(
        ({ ring: other }, k) =>
          k !== f &&
          other.some(
            (c, j) => c === corner && other[(j + 1) % other.length] === before,
          ),
      );
    } while (f >= 0 && f !== first && around.length < 12);
    for (let i = 1; i + 1 < around.length; i++)
      shape.tri(around[0], around[i], around[i + 1]);
  });
  return shape;
}

const SIDED = 8;
/** A turned shape; up to eight sides it has flat faces, `r` from its middle to one. */
function turned(
  profile: readonly P2[],
  sides: number,
  bevel: number,
  from: number,
  sweep: number,
) {
  const shape = new Shape3();
  type Ring = readonly [r: number, y: number, nr: number, ny: number];
  const rings: Ring[] = [];
  const normals = profile.slice(1).map(([r, y], i): P2 => {
    const [r0, y0] = profile[i];
    const l = Math.hypot(r - r0, y - y0) || 1;
    return [(y - y0) / l, (r0 - r) / l];
  });
  profile.slice(1).forEach(([r, y], i) => {
    const [r0, y0] = profile[i];
    const own = normals[i];
    const l = Math.hypot(r - r0, y - y0) || 1;
    const cut = Math.min(bevel, l * 0.4) / l;
    const end = (t: number, other: P2 | undefined) => {
      const soft = other && own[0] * other[0] + own[1] * other[1] > SOFT;
      const [a, b] = soft ? [own[0] + other[0], own[1] + other[1]] : own;
      const k = Math.hypot(a, b) || 1;
      const s = soft || !other ? t : t === 0 ? cut : 1 - cut;
      rings.push([r0 + (r - r0) * s, y0 + (y - y0) * s, a / k, b / k]);
    };
    end(0, normals[i - 1]);
    end(1, normals[i + 1]);
  });
  const faceted = sides <= SIDED;
  const step = sweep / sides;
  const stretch = faceted ? 1 / Math.cos(step / 2) : 1;
  const start = from - (faceted ? step / 2 : 0);
  for (let s = 0; s < sides; s++) {
    const a0 = start + s * step;
    const a1 = a0 + step;
    const rows = rings.map(([r, y, nr, ny]) =>
      [a0, a1].map((angle) => {
        const look = faceted ? (a0 + a1) / 2 : angle;
        return shape.point(
          [Math.sin(angle) * r * stretch, y, Math.cos(angle) * r * stretch],
          [Math.sin(look) * nr, ny, Math.cos(look) * nr],
        );
      }),
    );
    for (let i = 0; i + 1 < rows.length; i++)
      shape.quad(rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]);
  }
  return shape;
}

export type RoofOptions = {
  /** Length of the ridge along x and depth of a flat top along z. */
  ridge?: number;
  flat?: number;
  /** How much the corners turn up, and how hollow the slopes are. */
  lift?: number;
  hollow?: number;
  thick?: number;
  /** Raised lines down the four corners, and tiles in relief on the slopes. */
  hips?: Slot;
  tiles?: number;
};

/** A point of a swept roof: `u` along a side from -1 to 1, `v` from eaves to ridge. */
function roofSurface(w: number, h: number, d: number, options: RoofOptions) {
  const { ridge = w * 0.5, flat = 0, lift = 3, hollow = 1.7 } = options;
  return (side: number, u: number, v: number, down: number): P3 => {
    const wide = side % 2 === 0;
    const out = 1 - v;
    const hx = ridge / 2 + ((w - ridge) / 2) * out;
    const hz = flat / 2 + ((d - flat) / 2) * out;
    const y = h * v ** hollow + lift * Math.abs(u) ** 3 * out ** 2 - down;
    const s = side < 2 ? 1 : -1;
    return wide ? [u * hx * s, y, hz * s] : [hx * s, y, -u * hz * s];
  };
}

/** A roof with hollow slopes and corners that turn up. */
function sweptRoof(w: number, h: number, d: number, options: RoofOptions) {
  const { hollow = 1.7, thick = 1.6 } = options;
  const shape = new Shape3();
  const [across, rise] = [6, 4];
  const surface = roofSurface(w, h, d, options);
  for (let side = 0; side < 4; side++) {
    const top: number[][] = [];
    for (let i = 0; i <= rise; i++) {
      top.push([]);
      for (let j = 0; j <= across; j++) {
        const u = (j / across) * 2 - 1;
        const v = i / rise;
        const e = 0.02;
        const du = sub(surface(side, u + e, v, 0), surface(side, u - e, v, 0));
        const dv = sub(
          surface(side, u, Math.min(v + e, 1), 0),
          surface(side, u, Math.max(v - e, 0), 0),
        );
        let n = unit(cross(du, dv));
        if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
        top[i].push(shape.point(surface(side, u, v, 0), n));
      }
    }
    for (let i = 0; i < rise; i++)
      for (let j = 0; j < across; j++)
        shape.quad(top[i][j], top[i][j + 1], top[i + 1][j + 1], top[i + 1][j]);
    const out: P3 = [
      [0, 0, 1],
      [1, 0, 0],
      [0, 0, -1],
      [-1, 0, 0],
    ][side] as unknown as P3;
    const rim = Array.from({ length: across + 1 }, (_, j) => {
      const u = (j / across) * 2 - 1;
      return [
        shape.point(surface(side, u, 0, 0), out),
        shape.point(surface(side, u, 0, thick), out),
        shape.point(surface(side, u, 0, thick), [0, -1, 0]),
        shape.point(
          surface(side, u * 0.7, 0.3, h * 0.3 ** hollow + thick),
          [0, -1, 0],
        ),
      ];
    });
    for (let j = 0; j < across; j++) {
      shape.quad(rim[j][0], rim[j + 1][0], rim[j + 1][1], rim[j][1]);
      shape.quad(rim[j][2], rim[j + 1][2], rim[j + 1][3], rim[j][3]);
    }
  }
  return shape;
}

export const round = (w: number, h: number, steps = 6): P2[] => {
  // A doorway or window with a round top, its foot at y = 0.
  const r = w / 2;
  const points: P2[] = [
    [-r, 0],
    [r, 0],
  ];
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * Math.PI;
    points.push([Math.cos(angle) * r, h - r + Math.sin(angle) * r]);
  }
  return points;
};
/** The frame around a round opening, its two feet on the ground. */
export const arch = (w: number, h: number, band: number, steps = 8): P2[] => {
  const curve = (r: number, top: number): P2[] => [
    [r, 0],
    ...Array.from({ length: steps + 1 }, (_, i): P2 => {
      const angle = (i / steps) * Math.PI;
      return [Math.cos(angle) * r, top - r + Math.sin(angle) * r];
    }),
    [-r, 0],
  ];
  return [...curve(w / 2 + band, h + band), ...curve(w / 2, h).reverse()];
};
export const pointed = (w: number, h: number): P2[] => {
  const r = w / 2;
  const s = h - w * 0.95;
  return [
    [-r, 0],
    [r, 0],
    [r, s],
    [r * 0.72, s + w * 0.42],
    [0, h],
    [-r * 0.72, s + w * 0.42],
    [-r, s],
  ];
};
export const square = (w: number, h: number): P2[] => [
  [-w / 2, 0],
  [w / 2, 0],
  [w / 2, h],
  [-w / 2, h],
];
export const disc = (r: number, sides = 14): P2[] =>
  Array.from({ length: sides }, (_, i): P2 => {
    const angle = (i / sides) * Math.PI * 2;
    return [Math.cos(angle) * r, Math.sin(angle) * r];
  });
export const shift = (points: readonly P2[], x: number, y: number): P2[] =>
  points.map(([a, b]) => [a + x, b + y]);

export class Kit {
  readonly parts: Raw[] = [];
  private frame = new THREE.Matrix4();

  private add(slot: Slot, { position, normal, index }: Shape3, flat = false) {
    const p = new THREE.Vector3();
    const turn = new THREE.Matrix3().getNormalMatrix(this.frame);
    const raw: Raw = {
      slot,
      flat,
      position: [],
      normal: [],
      index: [...index],
    };
    for (let i = 0; i < position.length; i += 3) {
      p.fromArray(position, i).applyMatrix4(this.frame);
      raw.position.push(p.x, p.y, p.z);
      p.fromArray(normal, i).applyMatrix3(turn).normalize();
      raw.normal.push(p.x, p.y, p.z);
    }
    if (this.frame.determinant() < 0)
      for (let i = 0; i < raw.index.length; i += 3)
        [raw.index[i], raw.index[i + 1]] = [raw.index[i + 1], raw.index[i]];
    this.parts.push(raw);
  }

  private within(matrix: THREE.Matrix4, build: () => void) {
    const keep = this.frame;
    this.frame = keep.clone().multiply(matrix);
    build();
    this.frame = keep;
  }
  /** Builds at a place, turned in degrees around y (then x and z). */
  at(
    x: number,
    y: number,
    z: number,
    build: () => void,
    turn: number | P3 = 0,
    scale = 1,
  ) {
    const [rx, ry, rz] = typeof turn === "number" ? [0, turn, 0] : turn;
    const rad = Math.PI / 180;
    this.within(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x, y, z),
        new THREE.Quaternion().setFromEuler(
          new THREE.Euler(rx * rad, ry * rad, rz * rad, "YXZ"),
        ),
        new THREE.Vector3(scale, scale, scale),
      ),
      build,
    );
  }
  /** Builds the same on the left and on the right. */
  mirror(build: () => void) {
    build();
    this.within(new THREE.Matrix4().makeScale(-1, 1, 1), build);
  }
  /** Builds `count` times around the y axis. */
  around(count: number, build: (n: number) => void, from = 0) {
    for (let n = 0; n < count; n++)
      this.at(0, 0, 0, () => build(n), from + (360 / count) * n);
  }

  /** A block standing on `y`, its middle at x and z. */
  box(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    bevel = 0.7,
  ) {
    this.taper(slot, x, y, z, w, d, w, d, h, bevel);
  }
  /** A block whose top has another size: a plinth, a hipped roof, a pyramid. */
  taper(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    topW: number,
    topD: number,
    h: number,
    bevel = 0.7,
  ) {
    const [a, b, c, e] = [w / 2, d / 2, topW / 2, topD / 2];
    const low: P3[] = [
      [x - a, y, z - b],
      [x + a, y, z - b],
      [x + a, y, z + b],
      [x - a, y, z + b],
    ];
    const fine = Math.min(w, d, h) < 1.7 && Math.max(w, d, h) < 14;
    const cut = fine ? 0 : Math.min(bevel, h * 0.35, w * 0.3, d * 0.3);
    if (c < 0.02 && e < 0.02) {
      const faces = [
        [0, 1, 2, 3],
        ...[0, 1, 2, 3].map((i) => [i, (i + 1) % 4, 4]),
      ];
      this.add(slot, solid([...low, [x, y + h, z]], faces, cut));
      return;
    }
    if (c < 0.02 || e < 0.02) {
      const top: P3[] =
        c < 0.02
          ? [
              [x, y + h, z - e],
              [x, y + h, z + e],
            ]
          : [
              [x - c, y + h, z],
              [x + c, y + h, z],
            ];
      const faces =
        c < 0.02
          ? [
              [0, 1, 2, 3],
              [0, 1, 4],
              [1, 2, 5, 4],
              [2, 3, 5],
              [3, 0, 4, 5],
            ]
          : [
              [0, 1, 2, 3],
              [0, 1, 5, 4],
              [1, 2, 5],
              [2, 3, 4, 5],
              [3, 0, 4],
            ];
      this.add(slot, solid([...low, ...top], faces, cut));
      return;
    }
    const top: P3[] = [
      [x - c, y + h, z - e],
      [x + c, y + h, z - e],
      [x + c, y + h, z + e],
      [x - c, y + h, z + e],
    ];
    this.add(
      slot,
      solid(
        [...low, ...top],
        [
          [0, 1, 2, 3],
          [4, 5, 6, 7],
          ...[0, 1, 2, 3].map((i) => [
            i,
            (i + 1) % 4,
            ((i + 1) % 4) + 4,
            i + 4,
          ]),
        ],
        cut,
      ),
    );
  }
  /** A gabled roof with its ridge along z. */
  gable(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    bevel = 0.7,
  ) {
    this.taper(slot, x, y, z, w, d, 0, d, h, bevel);
  }
  /** A turned shape from [radius, height] points, bottom first. */
  turn(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    profile: readonly P2[],
    sides = 14,
    { bevel = 0.5, from = 0, sweep = 360 } = {},
  ) {
    const rad = Math.PI / 180;
    this.at(x, y, z, () =>
      this.add(slot, turned(profile, sides, bevel, from * rad, sweep * rad)),
    );
  }
  /** A drum, or a cone. */
  drum(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    low: number,
    high: number,
    h: number,
    sides = 14,
    bevel = 0.5,
  ) {
    this.turn(
      slot,
      x,
      y,
      z,
      high < 0.05
        ? [
            [low, 0],
            [0, h],
          ]
        : [
            [low, 0],
            [high, h],
            [0, h],
          ],
      sides,
      { bevel },
    );
  }
  dome(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    sides = 14,
    rows = 5,
  ) {
    const profile = Array.from({ length: rows + 1 }, (_, i): P2 => {
      const angle = ((i / rows) * Math.PI) / 2;
      return [i === rows ? 0 : Math.cos(angle) * r, Math.sin(angle) * h];
    });
    this.turn(slot, x, y, z, profile, sides, { bevel: 0 });
  }
  ball(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    r: number,
    sides = 10,
    rows = 6,
    h = r,
  ) {
    const profile = Array.from({ length: rows + 1 }, (_, i): P2 => {
      const angle = (i / rows - 0.5) * Math.PI;
      return [
        i === 0 || i === rows ? 0 : Math.cos(angle) * r,
        Math.sin(angle) * h,
      ];
    });
    this.turn(slot, x, y, z, profile, sides, { bevel: 0 });
  }
  /** An outline standing upright, facing +z, with openings. */
  slab(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    outline: readonly P2[],
    depth: number,
    { holes = [] as readonly (readonly P2[])[], bevel = 0.5, back = true } = {},
  ) {
    this.at(x, y, z, () =>
      this.add(
        slot,
        slab(outline, depth, Math.min(bevel, depth * 0.4), holes, back),
      ),
    );
  }
  /** A thin opening laid on a wall that faces `turn`: 0 is +z, 90 is +x. */
  pane(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    outline: readonly P2[],
    turn = 0,
    out = 0.35,
  ) {
    this.at(
      x,
      y,
      z,
      () => {
        const shape = new Shape3();
        const loop = area(outline) > 0 ? outline : [...outline].reverse();
        const points = loop.map(([a, b]) =>
          shape.point([a, b, out], [0, 0, 1]),
        );
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(
          loop.map(([a, b]) => new THREE.Vector2(a, b)),
          [],
        ))
          shape.tri(points[a], points[b], points[c]);
        this.add(slot, shape, true);
      },
      turn,
    );
  }
  roof(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    options: RoofOptions = {},
  ) {
    this.at(x, y, z, () => {
      this.add(slot, sweptRoof(w, h, d, options));
      const surface = roofSurface(w, h, d, options);
      const line = (paint: Slot, side: number, u: number, r: number) => {
        const stops = [0, 0.34, 0.68, 1].map((v) => surface(side, u, v, 0));
        for (let i = 0; i < 3; i++)
          if (paint === slot) this.ridge(paint, stops[i], stops[i + 1], r);
          else this.rod(paint, stops[i], stops[i + 1], r, 5);
      };
      const { hips, tiles = 0 } = options;
      if (hips) for (let side = 0; side < 4; side++) line(hips, side, 1, 0.68);
      for (let side = 0; tiles && side < 4; side++) {
        const count = side % 2 ? Math.round((tiles * d) / w) : tiles;
        for (let i = 0; i < count; i++)
          line(slot, side, ((i + 0.5) / count) * 2 - 1, 0.62);
      }
    });
  }
  /** A low rounded line on a slope, seen from above only. */
  private ridge(slot: Slot, a: P3, b: P3, r: number) {
    const shape = new Shape3();
    const way = unit(sub(b, a));
    const side = unit(cross(way, [0, 1, 0]));
    const up = unit(cross(side, way));
    const at = (p: P3, s: number, h: number): P3 => [
      p[0] + side[0] * s + up[0] * h,
      p[1] + side[1] * s + up[1] * h,
      p[2] + side[2] * s + up[2] * h,
    ];
    const rows = [a, b].map((p) => [
      shape.point(at(p, -r, -0.1), side.map((v) => -v) as unknown as P3),
      shape.point(at(p, 0, r), up),
      shape.point(at(p, r, -0.1), side),
    ]);
    for (const i of [0, 1])
      shape.quad(rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]);
    this.add(slot, shape, true);
  }
  /** A round beam between two points. */
  rod(slot: Slot, a: P3, b: P3, r: number, sides = 6, end = r) {
    const way = new THREE.Vector3(...sub(b, a));
    const length = way.length();
    this.within(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...a),
        new THREE.Quaternion().setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          way.normalize(),
        ),
        new THREE.Vector3(1, 1, 1),
      ),
      () =>
        this.add(
          slot,
          turned(
            [
              [0, 0],
              [r, 0],
              [end, length],
              [0, length],
            ],
            sides,
            0.1,
            0,
            Math.PI * 2,
          ),
        ),
    );
  }

  /** Builds stretched along the three axes, for ovals. */
  stretch(x: number, y: number, z: number, build: () => void) {
    this.within(new THREE.Matrix4().makeScale(x, y, z), build);
  }
  /**
   * A surface through columns of points: columns go counterclockwise seen from
   * above, points go up on the outside. Edges between two rows stay sharp unless
   * it is `smooth`; `caps` closes both ends.
   */
  skin(
    slot: Slot,
    columns: readonly (readonly P3[])[],
    { closed = false, smooth = false, caps = false } = {},
  ) {
    const shape = new Shape3();
    const count = columns.length;
    const rows = columns[0].length;
    const column = (i: number) =>
      columns[
        closed ? (i + count) % count : THREE.MathUtils.clamp(i, 0, count - 1)
      ];
    const normal = (i: number, low: number, high: number): P3 => {
      const row = low === high ? low : (low + high) / 2;
      const mid = (list: readonly P3[]): P3 => {
        const [a, b] = [list[Math.floor(row)], list[Math.ceil(row)]];
        return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      };
      const along = sub(mid(column(i + 1)), mid(column(i - 1)));
      const list = column(i);
      const [from, to] =
        low === high
          ? [list[Math.max(0, low - 1)], list[Math.min(rows - 1, low + 1)]]
          : [list[low], list[high]];
      return unit(cross(along, sub(to, from)));
    };
    const last = closed ? count : count - 1;
    for (let row = 0; row + 1 < rows; row++) {
      const points = columns.map((list, i) =>
        [row, row + 1].map((r) =>
          shape.point(
            list[r],
            smooth ? normal(i, r, r) : normal(i, row, row + 1),
          ),
        ),
      );
      for (let i = 0; i < last; i++) {
        const [a, b] = [points[i], points[(i + 1) % count]];
        shape.quad(a[0], b[0], b[1], a[1]);
      }
    }
    if (caps)
      for (const [end, next] of [
        [columns[0], columns[1]],
        [columns[count - 1], columns[count - 2]],
      ]) {
        const facing = unit(sub(end[0], next[0]));
        const points = end.map((p) => shape.point(p, facing));
        for (let i = 1; i + 1 < rows; i++)
          shape.tri(points[0], points[i], points[i + 1]);
      }
    this.add(slot, shape);
  }
  /**
   * A square post with cut edges through stations of [x, y, z, half width], open
   * at both ends.
   */
  post(
    slot: Slot,
    stations: readonly (readonly [number, number, number, number])[],
    cut = 0.22,
  ) {
    const corners: P2[] = [];
    for (const [x, z] of [
      [1, 1],
      [1, -1],
      [-1, -1],
      [-1, 1],
    ])
      corners.push(
        ...(x * z > 0
          ? ([
              [x * (1 - cut), z],
              [x, z * (1 - cut)],
            ] as P2[])
          : ([
              [x, z * (1 - cut)],
              [x * (1 - cut), z],
            ] as P2[])),
      );
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % corners.length];
      this.skin(
        slot,
        [a, b].map(([cx, cz]) =>
          stations.map(
            ([x, y, z, half]): P3 => [x + cx * half, y, z + cz * half],
          ),
        ),
        { smooth: true },
      );
    });
  }
  /** Four legs that lean together: stations of [height, distance, half width]. */
  legs(slot: Slot, x: number, y: number, z: number, stations: readonly P3[]) {
    this.at(x, y, z, () => {
      for (const [sx, sz] of [
        [1, 1],
        [1, -1],
        [-1, -1],
        [-1, 1],
      ])
        stations.slice(1).forEach(([h, d, r], i) => {
          const [h0, d0, r0] = stations[i];
          this.rod(slot, [sx * d0, h0, sz * d0], [sx * d, h, sz * d], r0, 4, r);
        });
    });
  }
  /** Crossed braces on the four faces between two stations of the legs. */
  braces(
    slot: Slot,
    x: number,
    y: number,
    z: number,
    low: P3,
    high: P3,
    r = 0.5,
  ) {
    this.at(x, y, z, () =>
      this.around(4, () => {
        for (const s of [-1, 1])
          this.rod(
            slot,
            [s * low[1], low[0], low[1]],
            [-s * high[1], high[0], high[1]],
            r,
            4,
          );
      }),
    );
  }
  palm(x: number, z: number, y = 0, h = 24, size = 1) {
    this.rod(
      "wood",
      [x, y, z],
      [x + 1.2, y + h, z],
      1.25 * size,
      7,
      0.8 * size,
    );
    this.at(x + 1.2, y + h, z, () =>
      this.around(7, (n) => {
        const reach = (n % 2 ? 9.5 : 8.5) * size;
        this.slab(
          "leaf",
          0,
          0,
          0,
          [
            [0, -0.4],
            [reach * 0.45, 1.6 * size],
            [reach * 0.8, 0],
            [reach, -3.6 * size],
            [reach * 0.74, -2.4 * size],
            [reach * 0.4, -0.8 * size],
          ],
          2.5 * size,
          { bevel: 0.5 },
        );
      }),
    );
    this.ball("wood", x + 1.2, y + h - 0.6, z, 1.5 * size, 7, 4);
  }
  blossom(x: number, z: number, y = 0, size = 1) {
    this.rod(
      "wood",
      [x, y, z],
      [x + 0.6, y + 5 * size, z],
      1 * size,
      6,
      0.7 * size,
    );
    this.ball("bloom", x, y + 7.6 * size, z, 4.3 * size, 9, 5);
    this.ball(
      "bloom",
      x + 2.8 * size,
      y + 6 * size,
      z + 1.4 * size,
      3.1 * size,
      8,
      4,
    );
    this.ball(
      "bloom",
      x - 2.6 * size,
      y + 6 * size,
      z - 0.8 * size,
      2.9 * size,
      8,
      4,
    );
  }
  pine(x: number, z: number, y = 0, h = 12) {
    this.drum("wood", x, y, z, h * 0.07, h * 0.06, h * 0.2, 6, 0);
    for (const [at, r, tall] of [
      [0.14, 0.3, 0.42],
      [0.38, 0.24, 0.36],
      [0.62, 0.17, 0.38],
    ])
      this.turn(
        "pine",
        x,
        y + h * at,
        z,
        [
          [0, 0],
          [h * r, h * 0.03],
          [0, h * tall],
        ],
        8,
        { bevel: 0 },
      );
  }
  /** A small round tree under a flat crown, as they grow in Rome. */
  parasol(x: number, z: number, y = 0, h = 13) {
    this.rod("wood", [x, y, z], [x, y + h * 0.75, z], h * 0.07, 6, h * 0.05);
    this.ball("pine", x, y + h * 0.84, z, h * 0.42, 10, 5, h * 0.2);
  }
  tree(x: number, z: number, y = 0, size = 1) {
    this.drum("wood", x, y, z, 0.9 * size, 0.7 * size, 4 * size, 6, 0);
    this.ball("leaf", x, y + 6.4 * size, z, 4 * size, 9, 5);
    this.ball(
      "leaf",
      x + 1.9 * size,
      y + 5 * size,
      z + 1.4 * size,
      2.7 * size,
      8,
      4,
    );
  }
  cypress(x: number, z: number, y = 0, h = 14) {
    this.turn(
      "pine",
      x,
      y,
      z,
      [
        [0, 0],
        [h * 0.15, h * 0.12],
        [h * 0.17, h * 0.35],
        [h * 0.09, h * 0.75],
        [0, h],
      ],
      8,
      { bevel: 0 },
    );
  }
  bush(x: number, z: number, y = 0, r = 2.6) {
    this.ball("leaf", x, y + r * 0.55, z, r, 8, 4, r * 0.85);
  }
  /** A flag on a pole. */
  flag(x: number, y: number, z: number, h = 12, w = 7) {
    this.rod("gold", [x, y, z], [x, y + h, z], 0.45, 6);
    this.slab(
      "own",
      x + w / 2,
      y + h - w * 0.68,
      z,
      [
        [-w / 2, 0.4],
        [-w / 6, -0.3],
        [w / 6, 0.5],
        [w / 2, -0.2],
        [w / 2, w * 0.56],
        [w / 6, w * 0.66],
        [-w / 6, w * 0.56],
        [-w / 2, w * 0.66],
      ],
      0.9,
      { bevel: 0.2 },
    );
  }
}

/** Top of the base every Hotel shares, in hundredths. */
export const TOP = 5;
/** What covers the base: the building's own square. */
export type Ground = "own" | "stone" | "sand" | "leaf" | "water" | "road";

/** The base of a Hotel: the players' lacquer under a gold line, like their pieces. */
export function base(kit: Kit, ground: Ground, w = 84, d = 40, z = 4) {
  const corner = 3.2;
  const outline = (inset: number): P2[] => {
    const [a, b, c] = [w / 2 - inset, d / 2 - inset, corner - inset * 0.5];
    return [
      [-a + c, -b],
      [a - c, -b],
      [a - c * 0.3, -b + c * 0.3],
      [a, -b + c],
      [a, b - c],
      [a - c * 0.3, b - c * 0.3],
      [a - c, b],
      [-a + c, b],
      [-a + c * 0.3, b - c * 0.3],
      [-a, b - c],
      [-a, -b + c],
      [-a + c * 0.3, -b + c * 0.3],
    ];
  };
  const layer = (
    slot: Slot,
    inset: number,
    from: number,
    to: number,
    bevel: number,
  ) =>
    kit.at(
      0,
      (from + to) / 2,
      z,
      () =>
        kit.slab(slot, 0, 0, 0, outline(inset), to - from, {
          bevel,
          back: false,
        }),
      [-90, 0, 0],
    );
  layer("own", 0, 0, 3.1, 1.2);
  layer("gold", 1.4, 3, 3.9, 0.4);
  layer(ground, 3, 3.4, TOP - 0.1, 0.4);
  // Small squares on top: a shadow fades across them without a crease.
  const [a, b] = [w / 2 - 4, d / 2 - 4];
  const [across, deep] = [14, 6];
  for (let row = 0; row < deep; row++)
    kit.skin(
      ground,
      Array.from({ length: across + 1 }, (_, i) => {
        const x = a * ((i / across) * 2 - 1);
        return [row, row + 1].map(
          (r): P3 => [x, TOP, z + b * (1 - (r / deep) * 2)],
        );
      }),
      { smooth: true },
    );
}
