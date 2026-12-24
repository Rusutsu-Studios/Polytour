import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { LAWN_TOP } from "./board-layout.js";
import { GARDEN_TREES } from "./garden-layout.js";
import { gardenTreeGeometry } from "./models.js";
import { SHADES } from "./toon.js";
import { useDisposable } from "./use-disposable.js";

/** The few low trees near the edge of the garden. */
export function GardenTrees() {
  const trees = useRef<THREE.InstancedMesh>(null);
  const shape = useDisposable(gardenTreeGeometry);
  useLayoutEffect(() => {
    const mesh = trees.current;
    if (!mesh) return;
    const transform = new THREE.Object3D();
    for (const [index, tree] of GARDEN_TREES.entries()) {
      const [x, z] = tree.position;
      transform.position.set(x, LAWN_TOP, z);
      transform.rotation.set(0, index * 1.7, 0);
      transform.scale.setScalar(tree.scale);
      transform.updateMatrix();
      mesh.setMatrixAt(index, transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, []);
  return (
    <group name="garden-trees">
      <instancedMesh
        ref={trees}
        args={[shape, undefined, GARDEN_TREES.length]}
        castShadow
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
    </group>
  );
}
