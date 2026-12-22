import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

/**
 * One model in two vertex-coloured halves that share every instance matrix:
 * a body in its own colours, and a trim (roof, awning, flag) whose light
 * shades are multiplied by the owner's colour.
 */
export type Model = {
  readonly body: THREE.BufferGeometry;
  readonly trim: THREE.BufferGeometry;
};

export type ModelBatchHandle<Kind extends string> = {
  /** Forgets every placed model; `commit` uploads what was placed since. */
  begin: () => void;
  place: (
    kind: Kind,
    matrix: THREE.Matrix4,
    trim: string,
    /** Multiplies the body's own colours: a facade's light wash. */
    body?: string,
  ) => void;
  commit: () => void;
};

/** Every model of a set, instanced: two draw calls per kind in use. */
export function ModelBatch<Kind extends string>({
  make,
  capacity,
  handle,
}: {
  /** Builds the geometries; must be a stable module-level function. */
  make: () => Record<Kind, Model>;
  capacity: Record<Kind, number>;
  handle: { current: ModelBatchHandle<Kind> | null };
}) {
  const models = useMemo(make, [make]);
  const kinds = useMemo(() => Object.keys(models) as Kind[], [models]);
  const bodies = useRef(new Map<Kind, THREE.InstancedMesh>());
  const trims = useRef(new Map<Kind, THREE.InstancedMesh>());
  useEffect(() => {
    const color = new THREE.Color();
    const counts = new Map<Kind, number>();
    handle.current = {
      begin: () => counts.clear(),
      place: (kind, matrix, trimColor, bodyColor = "#ffffff") => {
        const body = bodies.current.get(kind);
        const trim = trims.current.get(kind);
        const slot = counts.get(kind) ?? 0;
        if (!body || !trim || slot >= capacity[kind]) return;
        body.setMatrixAt(slot, matrix);
        trim.setMatrixAt(slot, matrix);
        body.setColorAt(slot, color.set(bodyColor));
        trim.setColorAt(slot, color.set(trimColor));
        counts.set(kind, slot + 1);
      },
      commit: () => {
        for (const meshes of [bodies.current, trims.current])
          for (const [kind, mesh] of meshes) {
            mesh.count = counts.get(kind) ?? 0;
            mesh.visible = mesh.count > 0;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.computeBoundingSphere();
          }
      },
    };
    return () => {
      handle.current = null;
    };
  }, [handle, capacity]);
  useEffect(
    () => () => {
      for (const kind of kinds) {
        models[kind].body.dispose();
        models[kind].trim.dispose();
      }
    },
    [models, kinds],
  );
  const register =
    (meshes: Map<Kind, THREE.InstancedMesh>, kind: Kind) =>
    (mesh: THREE.InstancedMesh | null) => {
      if (mesh) meshes.set(kind, mesh);
      else meshes.delete(kind);
    };
  return (
    <>
      {kinds.map((kind) => (
        <group key={kind}>
          <instancedMesh
            ref={register(bodies.current, kind)}
            args={[models[kind].body, undefined, capacity[kind]]}
            castShadow
          >
            <meshStandardMaterial vertexColors roughness={0.9} />
          </instancedMesh>
          <instancedMesh
            ref={register(trims.current, kind)}
            args={[models[kind].trim, undefined, capacity[kind]]}
            castShadow
          >
            <meshStandardMaterial vertexColors roughness={0.75} />
          </instancedMesh>
        </group>
      ))}
    </>
  );
}
