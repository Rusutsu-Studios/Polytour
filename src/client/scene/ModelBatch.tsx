import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { toyLine } from "./ink.js";
import { LineMaterial } from "./Line.js";
import type { Model } from "./model.js";
import { SHADES } from "./toon.js";

export type { Model };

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

/**
 * Every model of a set, instanced: two draw calls per kind in use, and one more
 * for its line.
 */
export function ModelBatch<Kind extends string>({
  make,
  capacity,
  handle,
  name,
  lines,
}: {
  /** Builds the geometries; must be a stable module-level function. */
  make: () => Record<Kind, Model>;
  capacity: Record<Kind, number>;
  handle: { current: ModelBatchHandle<Kind> | null };
  /** Names each kind in the scene: "lot" gives "lot-house". */
  name?: string;
  /** Whether the models' lines show. */
  lines?: boolean;
}) {
  const models = useMemo(make, [make]);
  const kinds = useMemo(() => Object.keys(models) as Kind[], [models]);
  const bodies = useRef(new Map<Kind, THREE.InstancedMesh>());
  const trims = useRef(new Map<Kind, THREE.InstancedMesh>());
  const outlines = useRef(new Map<Kind, THREE.InstancedMesh>());
  // Built when they first show, and kept from then on.
  const [lined, setLined] = useState(lines === true);
  if (lines && !lined) setLined(true);
  const shapes = useMemo(
    () =>
      new Map(
        lined
          ? kinds.map((kind) => {
              const { body, trim } = models[kind];
              return [kind, toyLine(body, trim)] as const;
            })
          : [],
      ),
    [lined, kinds, models],
  );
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
        outlines.current.get(kind)?.setMatrixAt(slot, matrix);
        body.setColorAt(slot, color.set(bodyColor));
        trim.setColorAt(slot, color.set(trimColor));
        counts.set(kind, slot + 1);
      },
      commit: () => {
        for (const meshes of [bodies.current, trims.current, outlines.current])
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
  // Lines that come later stand where the models already are.
  useLayoutEffect(() => {
    for (const kind of shapes.keys()) {
      const body = bodies.current.get(kind);
      const line = outlines.current.get(kind);
      if (!body || !line) continue;
      line.instanceMatrix.copy(body.instanceMatrix);
      line.instanceMatrix.needsUpdate = true;
      line.count = body.count;
      line.visible = body.visible;
      line.computeBoundingSphere();
    }
    return () => {
      for (const shape of shapes.values()) shape.dispose();
    };
  }, [shapes]);
  const register =
    (meshes: Map<Kind, THREE.InstancedMesh>, kind: Kind) =>
    (mesh: THREE.InstancedMesh | null) => {
      if (mesh) meshes.set(kind, mesh);
      else meshes.delete(kind);
    };
  return (
    <>
      {kinds.map((kind) => (
        <group key={kind} name={name && `${name}-${kind}`}>
          <instancedMesh
            ref={register(bodies.current, kind)}
            args={[models[kind].body, undefined, capacity[kind]]}
            castShadow
          >
            <meshToonMaterial gradientMap={SHADES} vertexColors />
          </instancedMesh>
          <instancedMesh
            ref={register(trims.current, kind)}
            args={[models[kind].trim, undefined, capacity[kind]]}
            castShadow
          >
            <meshToonMaterial gradientMap={SHADES} vertexColors />
          </instancedMesh>
          {lined && (
            <instancedMesh
              ref={register(outlines.current, kind)}
              args={[shapes.get(kind), undefined, capacity[kind]]}
            >
              <LineMaterial visible={lines} />
            </instancedMesh>
          )}
        </group>
      ))}
    </>
  );
}
