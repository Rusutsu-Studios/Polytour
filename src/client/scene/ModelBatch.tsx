import { useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Model } from "./model.js";
import { inPaintersOrder } from "./painter.js";
import { SHADES } from "./toon.js";
import { useDisposable } from "./use-disposable.js";

export type { Model };

/**
 * Both halves of a model in one mesh, for one draw call. Told apart by `isTrim`, each has
 * its own colour in every instance: `trimColor` is the one of the trim.
 */
export function wholeModel({ body, trim }: Model, capacity: number) {
  for (const [half, isTrim] of [
    [body, 0],
    [trim, 1],
  ] as const) {
    const corners = half.getAttribute("position").count;
    half.setAttribute(
      "isTrim",
      new THREE.BufferAttribute(new Float32Array(corners).fill(isTrim), 1),
    );
  }
  const whole = mergeGeometries([body, trim]);
  body.dispose();
  trim.dispose();
  if (!whole) throw new Error("A model could not be put together.");
  whole.setAttribute(
    "trimColor",
    new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3),
  );
  return whole;
}

export function modelMaterial() {
  const material = new THREE.MeshToonMaterial({
    gradientMap: SHADES,
    vertexColors: true,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <color_pars_vertex>",
        `#include <color_pars_vertex>
        attribute float isTrim;
        attribute vec3 trimColor;`,
      )
      .replace(
        "#include <color_vertex>",
        `vColor = vec4(color, 1.0);
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb *= isTrim > 0.5 ? trimColor : instanceColor;
        #endif`,
      );
  };
  return material;
}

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

/** Every model of a set, instanced: one draw call per kind in use. */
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
  const { models, material } = useDisposable(() => {
    const made = make();
    const kinds = Object.keys(made) as Kind[];
    const models = kinds.map(
      (kind) => [kind, wholeModel(made[kind], capacity[kind])] as const,
    );
    const material = modelMaterial();
    return {
      models,
      material,
      dispose: () => {
        for (const [, model] of models) model.dispose();
        material.dispose();
      },
    };
  });
  const meshes = useRef(new Map<Kind, THREE.InstancedMesh>());
  useLayoutEffect(() => {
    const color = new THREE.Color();
    const counts = new Map<Kind, number>();
    const trimsOf = (mesh: THREE.InstancedMesh) =>
      mesh.geometry.getAttribute("trimColor") as THREE.InstancedBufferAttribute;
    handle.current = {
      begin: () => counts.clear(),
      place: (kind, matrix, trimColor, bodyColor = "#ffffff") => {
        const mesh = meshes.current.get(kind);
        const slot = counts.get(kind) ?? 0;
        if (!mesh || slot >= capacity[kind]) return;
        mesh.setMatrixAt(slot, matrix);
        mesh.setColorAt(slot, color.set(bodyColor));
        color.set(trimColor).toArray(trimsOf(mesh).array, slot * 3);
        counts.set(kind, slot + 1);
      },
      commit: () => {
        for (const [kind, mesh] of meshes.current) {
          mesh.count = counts.get(kind) ?? 0;
          mesh.visible = mesh.count > 0;
          inPaintersOrder(mesh, trimsOf(mesh));
          mesh.instanceMatrix.needsUpdate = true;
          trimsOf(mesh).needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          mesh.computeBoundingSphere();
        }
      },
    };
    return () => {
      handle.current = null;
    };
  }, [handle, capacity]);
  return models.map(([kind, model]) => (
    <instancedMesh
      key={kind}
      ref={(mesh) => {
        if (mesh) meshes.current.set(kind, mesh);
        else meshes.current.delete(kind);
      }}
      args={[model, material, capacity[kind]]}
      castShadow
    />
  ));
}
