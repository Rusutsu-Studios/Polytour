import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// The drawn line around a toy: its own shape, a little larger, in ink, showing
// only the faces that look away. Whatever stands in front hides the rest of it.

/** Width of the line around buildings and landmarks, in units of the board. */
export const LINE = 0.01;
/**
 * Smallest thickness times width of a part that gets a line. Around window panes,
 * poles, cables and lamps, a line would be larger than the part itself. The row of
 * piers on Milan's front sets the limit for buildings: lined one by one, they
 * would turn it into dark bars. A landmark is larger and stands alone, and its jet
 * needs a line around the thin tail too.
 */
const SLIGHT = { building: 0.0012, landmark: 0.0009 } as const;
/**
 * How far behind its toy a line is drawn. A part standing out less than this from
 * the wall behind it gets no line, which leaves the outline and the large shapes.
 */
export const SETBACK = 0.012;
/**
 * The line of a corner landmark starts this far above the ground. A landmark
 * turns its front to the viewer, who looks at the line of its sides through the
 * bottom: any lower, print and setback would hide it and leave the feet bare.
 */
const LIFT = 0.014;
/** A sharp corner reaches at most this many widths out. */
const MITRE = 2;
/** Corners closer than this are the same corner. */
const TOUCHING = 1e-4;

/** For each corner, one corner of the separate part it belongs to. */
function partsOf(index: THREE.BufferAttribute, corners: number) {
  const parent = Uint32Array.from({ length: corners }, (_, corner) => corner);
  const root = (corner: number) => {
    let at = corner;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at]];
      at = parent[at];
    }
    return at;
  };
  for (let first = 0; first < index.count; first += 3) {
    const part = root(index.getX(first));
    parent[root(index.getX(first + 1))] = part;
    parent[root(index.getX(first + 2))] = part;
  }
  return parent.map((_, corner) => root(corner));
}

/** Drops the triangles of every part slighter than `slight`. */
function dropSlight(
  index: THREE.BufferAttribute,
  position: THREE.BufferAttribute,
  slight: number,
) {
  const parts = partsOf(index, position.count);
  const boxes = new Map<number, THREE.Box3>();
  const point = new THREE.Vector3();
  for (const [corner, part] of parts.entries()) {
    const box = boxes.get(part) ?? new THREE.Box3();
    boxes.set(
      part,
      box.expandByPoint(point.fromBufferAttribute(position, corner)),
    );
  }
  const drawn = new Set<number>();
  for (const [part, box] of boxes) {
    const [thickness, width] = box
      .getSize(point)
      .toArray()
      .sort((a, b) => a - b);
    if (thickness * width >= slight) drawn.add(part);
  }
  return [...index.array].filter((corner) => drawn.has(parts[corner]));
}

/**
 * The shape of the line around some baked, unindexed shapes: `width` larger on
 * every side. Corners shared by several faces move as one, so the line never
 * opens at an edge.
 */
export function lineGeometry(
  shapes: readonly THREE.BufferGeometry[],
  width: number,
  slight = 0,
) {
  const points = new THREE.BufferGeometry();
  const corners = shapes.flatMap((shape) => [
    ...shape.getAttribute("position").array,
  ]);
  points.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
  const line = mergeVertices(points, TOUCHING);
  points.dispose();
  const position = line.getAttribute("position") as THREE.BufferAttribute;
  const every = line.getIndex();
  if (!every) throw new Error("Shared corners expected");
  if (slight) line.setIndex(dropSlight(every, position, slight));
  const index = line.getIndex() ?? every;

  // A corner moves along the mean direction of its faces, weighted by angle so
  // that a square cut into two triangles counts once.
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  const face = new THREE.Triangle(a, b, c);
  const normal = new THREE.Vector3();
  const [one, two] = [new THREE.Vector3(), new THREE.Vector3()];
  const eachFace = (use: (corner: number, angle: number) => void) => {
    for (let first = 0; first < index.count; first += 3) {
      face.setFromAttributeAndIndices(
        position,
        index.getX(first),
        index.getX(first + 1),
        index.getX(first + 2),
      );
      face.getNormal(normal);
      for (const [at, [from, left, right]] of [
        [a, b, c],
        [b, c, a],
        [c, a, b],
      ].entries())
        use(
          index.getX(first + at),
          one.subVectors(left, from).angleTo(two.subVectors(right, from)),
        );
    }
  };
  const directions = Array.from(
    { length: position.count },
    () => new THREE.Vector3(),
  );
  eachFace((corner, angle) => {
    directions[corner].addScaledVector(normal, angle);
  });
  for (const direction of directions) direction.normalize();
  // Each of its faces moves out by the full width, so it moves further itself.
  const least = new Float32Array(position.count).fill(1);
  eachFace((corner) => {
    if (normal.lengthSq() > 0)
      least[corner] = Math.min(least[corner], directions[corner].dot(normal));
  });
  for (const [corner, direction] of directions.entries()) {
    a.fromBufferAttribute(position, corner).addScaledVector(
      direction,
      width / Math.max(least[corner], 1 / MITRE),
    );
    position.setXYZ(corner, a.x, a.y, a.z);
  }
  return line;
}

/** The line around all the parts of a building. */
export const toyLine = (...shapes: readonly THREE.BufferGeometry[]) =>
  lineGeometry(shapes, LINE, SLIGHT.building);

/** The line around all the parts of a landmark, down to its feet. */
export function landmarkLine(...shapes: readonly THREE.BufferGeometry[]) {
  const line = lineGeometry(shapes, LINE, SLIGHT.landmark);
  const position = line.getAttribute("position");
  const feet = shapes.reduce((lowest, shape) => {
    const { array } = shape.getAttribute("position");
    for (let y = 1; y < array.length; y += 3)
      lowest = Math.min(lowest, array[y]);
    return lowest;
  }, Number.POSITIVE_INFINITY);
  for (let corner = 0; corner < position.count; corner++)
    position.setY(corner, Math.max(position.getY(corner), feet + LIFT));
  return line;
}
