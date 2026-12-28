import {
  type Cover,
  lay,
  lookFrom,
  paintersOrder,
  type Shape,
} from "./painters-order.js";

// The order of the triangles of a pawn that waits, for `painter-worker.ts`.

/**
 * How far behind the nearest surface another one still shows, in cells for a slope of one.
 * The shape of a waiting pawn is painted a little behind its colours (`polygonOffset`).
 */
const STEP_BACK = 3;
/** The same for a surface without a slope. */
const LEAST_STEP = 1e-4;
/** A triangle that is no wider than this, in cells, is seen from its edge. */
const EDGE = 0.05;

type Point = readonly [x: number, y: number];

/** A triangle as it is seen: its corners, its area, and the slope of its depth. */
type Face = {
  readonly corners: readonly [Point, Point, Point];
  /** Twice its area, less than nothing when it turns its back. */
  readonly area: number;
  readonly width: number;
  readonly slope: number;
  readonly nearest: number;
  readonly depthAt: (x: number, y: number) => number;
};

function facesOf({ corners }: Shape, spots: Float64Array) {
  return Array.from({ length: corners.length / 3 }, (_, triangle): Face => {
    const [a, b, c] = [0, 1, 2].map((corner) => {
      const at = corners[triangle * 3 + corner] * 3;
      return [spots[at], spots[at + 1], spots[at + 2]] as const;
    });
    const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [cx, cy, cz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const area = bx * cy - cx * by;
    const across = (cy * bz - by * cz) / area;
    const rise = (bx * cz - cx * bz) / area;
    const longest = Math.max(
      Math.hypot(bx, by),
      Math.hypot(cx, cy),
      Math.hypot(cx - bx, cy - by),
    );
    return {
      corners: [
        [a[0], a[1]],
        [b[0], b[1]],
        [c[0], c[1]],
      ],
      area,
      width: longest === 0 ? 0 : Math.abs(area) / longest,
      slope: Math.abs(across) + Math.abs(rise),
      nearest: Math.max(a[2], b[2], c[2]),
      depthAt: (x, y) => a[2] + (x - a[0]) * across + (y - a[1]) * rise,
    };
  });
}

/** What two faces cover together: its corners, or none. `more` widens the second one. */
function common(
  one: { readonly corners: readonly Point[] },
  other: Face,
  more: number,
) {
  let left: readonly Point[] = one.corners;
  const [a, b, c] = other.corners;
  const edges = other.area > 0 ? [a, b, c] : [a, c, b];
  for (const [at, [x, y]] of edges.entries()) {
    const [toX, toY] = edges[(at + 1) % 3];
    const length = Math.hypot(toX - x, toY - y) || 1;
    const inside = ([u, v]: Point) =>
      ((toX - x) * (v - y) - (toY - y) * (u - x)) / length + more;
    left = left.flatMap((corner, turn) => {
      const next = left[(turn + 1) % left.length];
      const [here, there] = [inside(corner), inside(next)];
      const kept = here >= 0 ? [corner] : [];
      if (here >= 0 === there >= 0) return kept;
      const part = here / (here - there);
      const cut: Point = [
        corner[0] + (next[0] - corner[0]) * part,
        corner[1] + (next[1] - corner[1]) * part,
      ];
      return [...kept, cut];
    });
  }
  return left;
}

/** Whether both faces show at some place, one mixed with the other. */
function touch(one: Face, other: Face) {
  let before = 0;
  for (const [x, y] of common(one, other, EDGE)) {
    const gap = one.depthAt(x, y) - other.depthAt(x, y);
    const { slope } = gap > 0 ? one : other;
    if (Math.abs(gap) < STEP_BACK * slope + LEAST_STEP) return true;
    if (before * gap < 0) return true;
    before = gap;
  }
  return false;
}

/** What has to be painted before what, by the number of the triangles. */
class Rules {
  readonly waits: Int32Array;
  private readonly count: number;
  private readonly after: number[][];
  private readonly known = new Set<number>();

  constructor(count: number) {
    this.count = count;
    this.waits = new Int32Array(count);
    this.after = Array.from({ length: count }, () => []);
  }
  has(first: number, then: number) {
    return this.known.has(first * this.count + then);
  }
  add(first: number, then: number) {
    if (this.has(first, then)) return;
    this.known.add(first * this.count + then);
    this.after[first].push(then);
    this.waits[then]++;
  }
  painted(triangle: number) {
    for (const then of this.after[triangle]) this.waits[then]--;
  }
}

/**
 * The order of a see-through shape that is looked at from one side. Whatever is painted
 * there mixes with what is behind it, so the triangles that never show come first,
 * `hidden` of them, to be left out. The others come from the back to the front, except
 * those that touch: both show there, and another order would be another picture.
 */
export function seeThroughOrder(shape: Shape): {
  order: Uint32Array;
  hidden: number;
} {
  const { spots, columns, rows } = lookFrom(shape, shape.eyes[0]);
  const faces = facesOf(shape, spots);
  const cover: Cover = { cell: [], triangle: [], depth: [] };
  lay(shape, { spots, columns, rows }, cover, 0);

  const nearest = new Int32Array(columns * rows).fill(-1);
  const depths = new Float64Array(columns * rows).fill(-Infinity);
  for (const [entry, cell] of cover.cell.entries())
    if (cover.depth[entry] >= depths[cell]) {
      depths[cell] = cover.depth[entry];
      nearest[cell] = cover.triangle[entry];
    }
  /** How far back something still shows in each cell. */
  const furthest = depths.map((depth, cell) =>
    nearest[cell] < 0
      ? depth
      : depth - STEP_BACK * faces[nearest[cell]].slope - LEAST_STEP,
  );
  /** The same, in the cell or beside it. */
  const around = (column: number, row: number) => {
    let least = Infinity;
    for (let y = row - 1; y <= row + 1; y++)
      for (let x = column - 1; x <= column + 1; x++)
        least = Math.min(
          least,
          x < 0 || y < 0 || x >= columns || y >= rows
            ? -Infinity
            : furthest[y * columns + x],
        );
    return least;
  };

  // What is behind others everywhere, and for one more cell all around, never shows: a
  // piece of it that was forgotten next to their edge would be a hole.
  const shown = Array.from({ length: columns * rows }, (): number[] => []);
  const shows = faces.map((face, triangle) => {
    // Seen from its edge, it can turn either side to the card.
    if (face.width <= EDGE) return true;
    if (face.area < 0 && !shape.doubleSided) return false;
    const across = face.corners.map(([x]) => x);
    const rise = face.corners.map(([, y]) => y);
    const [right, top] = [Math.max(...across), Math.max(...rise)];
    let some = false;
    for (let row = Math.floor(Math.min(...rise)); row <= top; row++)
      for (
        let column = Math.floor(Math.min(...across));
        column <= right;
        column++
      ) {
        const [x, y] = [column + 0.5, row + 0.5];
        const depth = Math.min(
          face.nearest,
          face.depthAt(x, y) + face.slope / 2,
        );
        if (depth < around(column, row)) continue;
        const cell: Point[] = [
          [column, row],
          [column + 1, row],
          [column + 1, row + 1],
          [column, row + 1],
        ];
        if (common({ corners: cell }, face, 0).length === 0) continue;
        shown[row * columns + column].push(triangle);
        some = true;
      }
    return some;
  });

  const kept = new Rules(faces.length);
  const seen = new Set<number>();
  for (const here of shown)
    for (const one of here)
      for (const other of here) {
        const pair = one * faces.length + other;
        if (one >= other || seen.has(pair)) continue;
        seen.add(pair);
        if (touch(faces[one], faces[other])) kept.add(one, other);
      }
  const wished = new Rules(faces.length);
  for (const [entry, cell] of cover.cell.entries()) {
    const [behind, front] = [cover.triangle[entry], nearest[cell]];
    if (behind === front || !shows[behind] || !shows[front]) continue;
    if (kept.has(behind, front) || kept.has(front, behind)) continue;
    wished.add(behind, front);
  }

  const rank = new Uint32Array(faces.length);
  for (const [at, triangle] of paintersOrder(shape).entries())
    rank[triangle] = at;
  const all = Array.from(faces.keys());
  const order = all.filter((triangle) => !shows[triangle]);
  const hidden = order.length;
  const left = new Set(all.filter((triangle) => shows[triangle]));
  while (left.size > 0) {
    let next = -1;
    for (const triangle of left) {
      if (kept.waits[triangle] > 0) continue;
      if (wished.waits[triangle] === 0) {
        next = triangle;
        break;
      }
      // Each waits for another one: the painter's own order decides.
      if (next < 0 || rank[triangle] < rank[next]) next = triangle;
    }
    left.delete(next);
    order.push(next);
    kept.painted(next);
    wished.painted(next);
  }
  return { order: Uint32Array.from(order), hidden };
}
