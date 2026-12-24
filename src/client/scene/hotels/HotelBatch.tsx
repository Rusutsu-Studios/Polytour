import { useThree } from "@react-three/fiber";
import { useCallback, useRef } from "react";
import * as THREE from "three";
import { SHADES } from "../toon.js";
import { HOTEL_CITIES, type HotelCity } from "./cities.js";
import { HOTELS } from "./index.js";
import { HOTEL_LIMITS } from "./plinth.js";

const CITIES = Object.keys(HOTEL_CITIES).length;
/** Room for a body and a trim in every city, and for the spare triangle. */
export const HOTEL_BATCH_SIZE: [instances: number, vertices: number] = [
  CITIES * 2 + 1,
  (CITIES * HOTEL_LIMITS.triangles + 1) * 3,
];
export type HotelBatchHandle = {
  /** Hides every Hotel; `commit` shows what was placed since. */
  begin: () => void;
  /** Each city has one lot, so placing its Hotel again moves it. */
  place: (city: HotelCity, matrix: THREE.Matrix4, owner: string) => void;
  commit: () => void;
};

/**
 * Frames in which a batch has its shaders compiled. The shadows come first in a
 * frame, before three.js has counted the lights: it compiles the shader of the
 * shadows again in the second one, and keeps that.
 */
const WARM_UP = 2;

/**
 * Shows a batched mesh while something stands in it. No other mesh shares its
 * shaders, and compiling them takes several frames: a spare triangle without any
 * area has it done, unseen, with the board's first frames rather than in the
 * middle of the first construction.
 */
function warmed(mesh: THREE.BatchedMesh, spare: number, nextFrame: () => void) {
  let standing = false;
  let frames = 0;
  mesh.onAfterRender = () => {
    if (frames === WARM_UP) return;
    frames++;
    if (frames < WARM_UP) {
      nextFrame();
      return;
    }
    mesh.setVisibleAt(spare, false);
    mesh.visible = standing;
  };
  return (now: boolean) => {
    standing = now;
    mesh.visible = standing || frames < WARM_UP;
  };
}

/** A triangle without any area. */
function nothing() {
  const geometry = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"])
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(9, 3));
  return geometry;
}

/**
 * Fills one batched mesh with the Hotels in use. A city's model is built the
 * first time its Hotel stands on the board; from then on, only its matrix,
 * colour and visibility change.
 */
export function hotelBatch(
  mesh: THREE.BatchedMesh,
  /** Asks for another frame, although nothing on the board moves. */
  nextFrame: () => void,
): HotelBatchHandle {
  type Instances = { readonly body: number; readonly trim: number };
  const built = new Map<HotelCity, Instances>();
  const color = new THREE.Color();
  let standing = false;
  const add = (geometry: THREE.BufferGeometry) => {
    const instance = mesh.addInstance(mesh.addGeometry(geometry));
    // The batch keeps its own copy.
    geometry.dispose();
    // Colouring at once, before any draw, keeps the shader from being compiled
    // a second time.
    mesh.setColorAt(instance, color.set("#ffffff"));
    return instance;
  };
  const build = (city: HotelCity): Instances => {
    const { body, trim } = HOTELS[city]();
    const instances = { body: add(body), trim: add(trim) };
    built.set(city, instances);
    return instances;
  };
  const show = warmed(mesh, add(nothing()), nextFrame);
  return {
    begin: () => {
      standing = false;
      for (const { body, trim } of built.values()) {
        mesh.setVisibleAt(body, false);
        mesh.setVisibleAt(trim, false);
      }
    },
    place: (city, spot, owner) => {
      const { body, trim } = built.get(city) ?? build(city);
      mesh.setMatrixAt(body, spot);
      mesh.setMatrixAt(trim, spot);
      mesh.setVisibleAt(body, true);
      mesh.setVisibleAt(trim, true);
      mesh.setColorAt(trim, color.set(owner));
      standing = true;
    },
    commit: () => show(standing),
  };
}

/**
 * The Hotels of all cities in one draw call, plus one for their shadows. Culling
 * and sorting each building would cost more than drawing the few there are.
 */
export function HotelBatch({
  handle,
}: {
  handle: { current: HotelBatchHandle | null };
}) {
  const invalidate = useThree((state) => state.invalidate);
  // What a mesh already holds belongs to that mesh: React may detach and attach
  // the same one again, while a new mount brings an empty one.
  const batch = useRef<{
    mesh: THREE.BatchedMesh;
    handle: HotelBatchHandle;
  } | null>(null);
  const attach = useCallback(
    (mesh: THREE.BatchedMesh | null) => {
      if (mesh && batch.current?.mesh !== mesh)
        batch.current = { mesh, handle: hotelBatch(mesh, () => invalidate()) };
      handle.current = mesh && batch.current ? batch.current.handle : null;
    },
    [handle, invalidate],
  );
  return (
    <group name="city-hotels">
      <batchedMesh
        ref={attach}
        args={HOTEL_BATCH_SIZE}
        castShadow
        frustumCulled={false}
        perObjectFrustumCulled={false}
        sortObjects={false}
      >
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </batchedMesh>
    </group>
  );
}
