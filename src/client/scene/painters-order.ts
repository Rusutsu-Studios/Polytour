// The order of the triangles of one mesh, for `painter.ts`. Nothing is imported here: a
// worker runs it, so that the board never waits for it. `see-through-order.ts` has the
// order of what is see-through.

export type Direction = readonly [x: number, y: number, z: number];

/** What has to be put in order. */
export type Shape = {
  /** Three figures for each corner. */
  readonly position: ArrayLike<number>;
  /** Three corners for each triangle, by their number in `position`. */
  readonly corners: ArrayLike<number>;
  /** From the mesh to each place it is looked at from. */
  readonly eyes: readonly Direction[];
  /** Triangles that turn their back are painted too. */
  readonly doubleSided: boolean;
};

/** A look at a mesh lays this many cells over its longest side, at most. */
const CELLS = 160;
/** The side of the smallest cell, in the units of the board: half a pixel or less. */
const SMALLEST_CELL = 0.006;

const dot = ([x, y, z]: Direction, [u, v, w]: Direction) =>
  x * u + y * v + z * w;
const unit = ([x, y, z]: Direction): Direction => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};

/** Which triangle covers which cell, and how near it is there. */
export type Cover = { cell: number[]; triangle: number[]; depth: number[] };

/** The corners as they are seen from one side, and the cells laid over them. */
export function lookFrom({ position }: Shape, eye: Direction) {
  const [x, y, z] = unit(eye);
  const right = unit(Math.hypot(x, z) < 1e-6 ? [1, 0, 0] : [z, 0, -x]);
  const up: Direction = [
    y * right[2] - z * right[1],
    z * right[0] - x * right[2],
    x * right[1] - y * right[0],
  ];
  const spots = new Float64Array(position.length);
  let [left, low, far, high] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let at = 0; at < position.length; at += 3) {
    const point = [position[at], position[at + 1], position[at + 2]] as const;
    const across = dot(point, right);
    const rise = dot(point, up);
    spots[at] = across;
    spots[at + 1] = rise;
    spots[at + 2] = dot(point, [x, y, z]);
    left = Math.min(left, across);
    far = Math.max(far, across);
    low = Math.min(low, rise);
    high = Math.max(high, rise);
  }
  const side = Math.max(
    SMALLEST_CELL,
    Math.max(far - left, high - low) / CELLS,
  );
  // From here on, places are counted in cells.
  for (let at = 0; at < spots.length; at += 3) {
    spots[at] = (spots[at] - left) / side;
    spots[at + 1] = (spots[at + 1] - low) / side;
  }
  return {
    spots,
    columns: Math.floor((far - left) / side) + 1,
    rows: Math.floor((high - low) / side) + 1,
  };
}
type Look = ReturnType<typeof lookFrom>;

/** Lays the cells of one look over the shape. */
export function lay(
  { corners, doubleSided }: Shape,
  { spots, columns }: Look,
  cover: Cover,
  first: number,
) {
  for (let triangle = 0; triangle * 3 < corners.length; triangle++) {
    const [a, b, c] = [0, 1, 2].map(
      (corner) => corners[triangle * 3 + corner] * 3,
    );
    const [ax, ay] = [spots[a], spots[a + 1]];
    const [bx, by] = [spots[b] - ax, spots[b + 1] - ay];
    const [cx, cy] = [spots[c] - ax, spots[c + 1] - ay];
    const area = bx * cy - cx * by;
    if (area === 0 || (area < 0 && !doubleSided)) continue;
    const add = (column: number, row: number, b0: number, c0: number) => {
      cover.cell.push(first + row * columns + column);
      cover.triangle.push(triangle);
      cover.depth.push(
        spots[a + 2] * (1 - b0 - c0) + spots[b + 2] * b0 + spots[c + 2] * c0,
      );
    };
    let seen = false;
    const top = Math.floor(ay + Math.max(0, by, cy));
    const end = Math.floor(ax + Math.max(0, bx, cx));
    const start = Math.floor(ax + Math.min(0, bx, cx));
    for (let row = Math.floor(ay + Math.min(0, by, cy)); row <= top; row++)
      for (let column = start; column <= end; column++) {
        const dx = column + 0.5 - ax;
        const dy = row + 0.5 - ay;
        const b0 = (dx * cy - cx * dy) / area;
        const c0 = (bx * dy - dx * by) / area;
        if (b0 < 0 || c0 < 0 || b0 + c0 > 1) continue;
        seen = true;
        add(column, row, b0, c0);
      }
    // Between the middles of the cells: it counts for the one it lies in.
    if (!seen)
      add(
        Math.floor(ax + (bx + cx) / 3),
        Math.floor(ay + (by + cy) / 3),
        1 / 3,
        1 / 3,
      );
  }
}

/** The entries of `of` gathered by their value, and where each group starts. */
function gather(of: readonly number[], groups: number) {
  const starts = new Uint32Array(groups + 1);
  for (const group of of) starts[group + 1]++;
  for (let group = 0; group < groups; group++)
    starts[group + 1] += starts[group];
  const next = starts.slice();
  const entries = new Uint32Array(of.length);
  for (let entry = 0; entry < of.length; entry++)
    entries[next[of[entry]]++] = entry;
  return { starts, entries };
}

/**
 * The numbers of the triangles in the order a painter takes them: whatever stands in
 * front of another one comes after it.
 *
 * Small cells are laid over the shape, as a screen would, and each one knows which
 * triangle is the nearest there. The order is then found from its end. The last triangle
 * has to be the nearest in every cell it covers. Those cells are settled: what is painted
 * there before does not show, which frees other triangles to be the next to last, and so
 * on. Where parts run through each other there can be none left that hides nothing: the
 * one that hides the least for all that it shows is taken.
 */
export function paintersOrder(shape: Shape): Uint32Array {
  const count = Math.floor(shape.corners.length / 3);
  const cover: Cover = { cell: [], triangle: [], depth: [] };
  let cells = 0;
  for (const eye of shape.eyes) {
    const look = lookFrom(shape, eye);
    lay(shape, look, cover, cells);
    cells += look.columns * look.rows;
  }
  const { cell, triangle, depth } = cover;

  const nearest = new Int32Array(cells).fill(-1);
  const nearestDepth = new Float64Array(cells).fill(-Infinity);
  for (let entry = 0; entry < cell.length; entry++)
    // Like the card: of two at the same depth, the one painted last shows.
    if (depth[entry] >= nearestDepth[cell[entry]]) {
      nearestDepth[cell[entry]] = depth[entry];
      nearest[cell[entry]] = triangle[entry];
    }
  /** In how many cells that are not settled a triangle is the nearest... */
  const shows = new Int32Array(count);
  /** ...and in how many it hides a nearer one. */
  const hides = new Int32Array(count);
  for (let entry = 0; entry < cell.length; entry++)
    (nearest[cell[entry]] === triangle[entry] ? shows : hides)[
      triangle[entry]
    ]++;

  const inCell = gather(cell, cells);
  const ofTriangle = gather(triangle, count);
  const settled = new Uint8Array(cells);
  const taken = new Uint8Array(count);
  const order = new Uint32Array(count);
  let left = count;
  const take = (last: number) => {
    taken[last] = 1;
    order[--left] = last;
    for (
      let at = ofTriangle.starts[last];
      at < ofTriangle.starts[last + 1];
      at++
    ) {
      const here = cell[ofTriangle.entries[at]];
      if (settled[here]) continue;
      settled[here] = 1;
      for (let of = inCell.starts[here]; of < inCell.starts[here + 1]; of++) {
        const other = triangle[inCell.entries[of]];
        (nearest[here] === other ? shows : hides)[other]--;
      }
    }
  };
  while (left > 0) {
    const before = left;
    let best = -1;
    // Backwards through the mesh: neighbours stay together, as cards like them.
    for (let next = count - 1; next >= 0; next--) {
      if (taken[next]) continue;
      if (hides[next] === 0) take(next);
      else if (
        best < 0 ||
        shows[next] * hides[best] > shows[best] * hides[next]
      )
        best = next;
    }
    if (left === before) take(best);
  }
  return keptTogether(shape.corners, order, (last, name) => {
    for (
      let at = ofTriangle.starts[last];
      at < ofTriangle.starts[last + 1];
      at++
    )
      name(nearest[cell[ofTriangle.entries[at]]]);
  });
}

/** How many corners a card remembers, on the small side: it computes others again. */
const REMEMBERED = 16;

/**
 * Another order that hides nothing more, but goes from neighbour to neighbour: a card
 * computes a corner once for the triangles that share it, if they come soon after each
 * other. Only what has something behind it has to wait.
 */
function keptTogether(
  corners: ArrayLike<number>,
  order: Uint32Array,
  /** Names every triangle that is nearer than this one somewhere. */
  before: (triangle: number, name: (nearer: number) => void) => void,
) {
  const count = order.length;
  const rank = new Uint32Array(count);
  for (let at = 0; at < count; at++) rank[order[at]] = at;
  const waits = new Int32Array(count);
  for (let triangle = 0; triangle < count; triangle++)
    before(triangle, (nearer) => {
      if (rank[nearer] > rank[triangle]) waits[nearer]++;
    });
  const list = Array.from(corners);
  const highest = list.reduce((most, corner) => Math.max(most, corner), 0);
  const used = gather(list, highest + 1);
  /** How many triangles still need each corner. */
  const needed = Int32Array.from(
    { length: highest + 1 },
    (_, corner) => used.starts[corner + 1] - used.starts[corner],
  );
  const together = new Uint32Array(count);
  const taken = new Uint8Array(count);
  const remembered: number[] = [];
  let last = -1;
  const isFree = (triangle: number) =>
    !taken[triangle] && waits[triangle] === 0;
  /** What shares the most with the triangles just painted, and leaves the least. */
  const neighbour = () => {
    let [best, most] = [-1, 0];
    for (const corner of remembered)
      for (let of = used.starts[corner]; of < used.starts[corner + 1]; of++) {
        const triangle = Math.floor(used.entries[of] / 3);
        if (!isFree(triangle)) continue;
        let share = 0;
        for (let own = triangle * 3; own < triangle * 3 + 3; own++)
          if (remembered.includes(list[own]))
            share += 1 + 1 / Math.sqrt(needed[list[own]]);
        if (share > most) [best, most] = [triangle, share];
      }
    return best;
  };
  const following = () => {
    let next = last;
    do next = (next + 1) % count;
    while (!isFree(next));
    return next;
  };
  for (let at = 0; at < count; at++) {
    const near = neighbour();
    last = near < 0 ? following() : near;
    together[at] = last;
    taken[last] = 1;
    before(last, (nearer) => {
      if (rank[nearer] > rank[last]) waits[nearer]--;
    });
    for (let own = last * 3; own < last * 3 + 3; own++) {
      const corner = list[own];
      needed[corner]--;
      if (remembered.includes(corner)) continue;
      remembered.push(corner);
      if (remembered.length > REMEMBERED) remembered.shift();
    }
  }
  return together;
}

/**
 * The same corners, where those with the same figures become the first of them: a card
 * then computes them once. `figures` holds all that is known of each corner.
 */
export function oneOfEach(
  corners: ArrayLike<number>,
  figures: readonly { array: ArrayLike<number>; itemSize: number }[],
): Uint32Array<ArrayBuffer> {
  const first = new Map<string, number>();
  return Uint32Array.from(corners, (corner) => {
    let key = "";
    for (const { array, itemSize } of figures)
      for (let at = corner * itemSize; at < (corner + 1) * itemSize; at++)
        key += `${array[at]},`;
    const known = first.get(key);
    if (known !== undefined) return known;
    first.set(key, corner);
    return corner;
  });
}
