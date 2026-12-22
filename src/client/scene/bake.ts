import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Vec3 } from "./board-layout.js";

// Static models are assembled from small coloured parts, then baked into one
// vertex-coloured geometry, so a whole model costs one draw call.

export type Part = {
  geometry: THREE.BufferGeometry;
  /** Omitted when the geometry already carries its own colours. */
  color?: string;
  /** Colour at the part's lowest point, blending up to `color`: a soft shade. */
  fade?: string;
  position?: Vec3;
  rotation?: Vec3;
  scale?: Vec3;
  /** Replaces position, rotation and scale. */
  matrix?: THREE.Matrix4;
};

const composer = new THREE.Object3D();
const tint = new THREE.Color();
const low = new THREE.Color();
const high = new THREE.Color();

function paint(part: THREE.BufferGeometry, color: string, fade?: string) {
  const position = part.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  high.set(color);
  low.set(fade ?? color);
  let bottom = 0;
  let height = 0;
  if (fade) {
    part.computeBoundingBox();
    const box = part.boundingBox;
    if (box) {
      bottom = box.min.y;
      height = box.max.y - box.min.y;
    }
  }
  for (let vertex = 0; vertex < position.count; vertex++) {
    const rise = height > 0 ? (position.getY(vertex) - bottom) / height : 1;
    tint.lerpColors(low, high, rise).toArray(colors, vertex * 3);
  }
  part.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

/**
 * Bakes static parts into one vertex-coloured geometry, so a whole landmark
 * body costs one draw call and one shadow pass.
 */
export function bake(parts: readonly Part[], keep: readonly string[] = []) {
  const baked = parts.map(
    ({ geometry, color, fade, position, rotation, scale, matrix }) => {
      const part = geometry.index ? geometry.toNonIndexed() : geometry;
      if (part !== geometry) geometry.dispose();
      for (const name of Object.keys(part.attributes))
        if (
          name !== "position" &&
          name !== "normal" &&
          name !== "color" &&
          !keep.includes(name)
        )
          part.deleteAttribute(name);
      if (matrix) part.applyMatrix4(matrix);
      else {
        composer.position.set(...(position ?? [0, 0, 0]));
        const [x, y, z] = rotation ?? [0, 0, 0];
        composer.rotation.set(x, y, z, "XYZ");
        composer.scale.set(...(scale ?? [1, 1, 1]));
        composer.updateMatrix();
        part.applyMatrix4(composer.matrix);
      }
      if (color) paint(part, color, fade);
      return part;
    },
  );
  const merged = mergeGeometries(baked);
  for (const part of baked) part.dispose();
  if (!merged) throw new Error("Model parts could not be baked together.");
  return merged;
}
