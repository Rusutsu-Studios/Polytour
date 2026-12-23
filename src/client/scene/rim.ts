import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** A sharp corner reaches at most this many widths out. */
const MITRE = 2;
/** Corners closer than this are the same corner. */
const TOUCHING = 1e-4;

/**
 * The shape of the pale rim around a waiting pawn: its baked, unindexed figure,
 * `width` larger on every side. Only its far faces are drawn, so whatever stands
 * in front hides the rest. Corners shared by several faces move as one, so the
 * rim never opens at an edge.
 */
export function rimGeometry(figure: THREE.BufferGeometry, width: number) {
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", figure.getAttribute("position").clone());
  const rim = mergeVertices(points, TOUCHING);
  points.dispose();
  const position = rim.getAttribute("position") as THREE.BufferAttribute;
  const index = rim.getIndex();
  if (!index) throw new Error("Shared corners expected");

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
  return rim;
}
