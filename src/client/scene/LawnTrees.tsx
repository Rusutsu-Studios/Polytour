import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { LAWN_TOP } from "./board-layout.js";
import { toyLine } from "./ink.js";
import { LineMaterial } from "./Line.js";
import { LAWN_TREES } from "./lawn-layout.js";
import { treeGeometry } from "./models.js";
import { SHADES } from "./toon.js";
import { useDisposable } from "./use-disposable.js";

/** The few low trees near the edge of the lawn. */
export function LawnTrees() {
  const trees = useRef<THREE.InstancedMesh>(null);
  const lines = useRef<THREE.InstancedMesh>(null);
  const shape = useDisposable(treeGeometry);
  const line = useMemo(() => toyLine(shape), [shape]);
  useEffect(() => () => line.dispose(), [line]);
  useEffect(() => {
    const transform = new THREE.Object3D();
    for (const [index, tree] of LAWN_TREES.entries()) {
      const [x, z] = tree.position;
      transform.position.set(x, LAWN_TOP, z);
      transform.rotation.set(0, index * 1.7, 0);
      transform.scale.setScalar(tree.scale);
      transform.updateMatrix();
      trees.current?.setMatrixAt(index, transform.matrix);
      lines.current?.setMatrixAt(index, transform.matrix);
    }
    for (const mesh of [trees.current, lines.current]) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, []);
  return (
    <group name="lawn-trees">
      <instancedMesh
        ref={trees}
        args={[shape, undefined, LAWN_TREES.length]}
        castShadow
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </instancedMesh>
      <instancedMesh ref={lines} args={[line, undefined, LAWN_TREES.length]}>
        <LineMaterial />
      </instancedMesh>
    </group>
  );
}
