import { useThree } from "@react-three/fiber";
import { useCallback, useMemo, useRef } from "react";
import * as THREE from "three";
import { metalFor } from "../pawns/paint.js";
import type { Building } from "./buildings.js";
import { BUILDING_NAMES, type BuildingName } from "./cities.js";
import { buildingOf } from "./files.js";
import { paint } from "./paint.js";
import { satin } from "./satin.js";

/** Three houses in each of the twenty cities, and a bungalow on four beaches. */
const PLACES = 20 * 3 + 4;

export type BuildingBatchHandle = {
  /** Clears the board; `commit` shows what was placed since. */
  begin: () => void;
  place: (name: BuildingName, matrix: THREE.Matrix4, owner: string) => void;
  commit: () => void;
};

/** A building ready for the batch, with every attribute its shader reads. */
export function buildingGeometry(building: Building) {
  const { color, look } = paint(building);
  const geometry = new THREE.BufferGeometry();
  for (const [name, list] of [
    ["position", building.position],
    ["normal", building.normal],
    ["color", color],
    ["look", look],
  ] as const)
    geometry.setAttribute(name, new THREE.BufferAttribute(list, 3));
  return geometry.setIndex(new THREE.BufferAttribute(building.index, 1));
}

/**
 * Frames in which a batch has its shaders compiled. The shadows come first in a
 * frame, before three.js has counted the lights: it compiles the shader of the
 * shadows again in the second one, and keeps that.
 */
const WARM_UP = 2;

/** Room for every building once, and for everything that can stand at a time. */
export function batchSize(
  read: (name: BuildingName) => Building = buildingOf,
): [instances: number, vertices: number, indices: number] {
  let [vertices, indices] = [3, 3];
  for (const name of BUILDING_NAMES) {
    const { slot, index } = read(name);
    vertices += slot.length;
    indices += index.length;
  }
  return [PLACES + 1, vertices, indices];
}

/** A triangle without any area. */
function nothing(): Building {
  return {
    position: new Float32Array(9),
    normal: new Float32Array(9),
    open: new Float32Array(3),
    slot: new Uint8Array(3),
    index: Uint16Array.of(0, 1, 2),
  };
}

/**
 * Fills one batched mesh with every building there is, once. From then on, only
 * matrices, colours and what stands where change.
 */
export function buildingBatch(
  mesh: THREE.BatchedMesh,
  /** Asks for another frame, although nothing on the board moves. */
  nextFrame: () => void,
  read: (name: BuildingName) => Building = buildingOf,
): BuildingBatchHandle {
  const add = (building: Building) => {
    const geometry = buildingGeometry(building);
    const id = mesh.addGeometry(geometry);
    // The batch keeps its own copy.
    geometry.dispose();
    return id;
  };
  const spare = add(nothing());
  const shapes = new Map(BUILDING_NAMES.map((name) => [name, add(read(name))]));
  const white = new THREE.Vector4(1, 1, 1, 1);
  /** Each owner's colour with their metal, as the shader of satin.ts reads them. */
  const owners = new Map<string, THREE.Vector4>();
  const ownerPaint = (owner: string) => {
    const known = owners.get(owner);
    if (known) return known;
    const { r, g, b } = new THREE.Color(owner);
    const made = new THREE.Vector4(r, g, b, metalFor(owner) === "gold" ? 1 : 0);
    owners.set(owner, made);
    return made;
  };
  const places = Array.from({ length: PLACES }, () => {
    const place = mesh.addInstance(spare);
    // Colouring at once, before any draw, keeps the shader from being compiled a
    // second time.
    mesh.setColorAt(place, white);
    mesh.setVisibleAt(place, false);
    return place;
  });
  // No other mesh shares its shaders, and compiling them takes several frames. A
  // triangle without any area has it done, unseen, with the board's first frames
  // rather than in the middle of the first construction.
  const warmer = mesh.addInstance(spare);
  mesh.setColorAt(warmer, white);
  let frames = 0;
  let standing = 0;
  mesh.onAfterRender = () => {
    if (frames === WARM_UP) return;
    frames++;
    if (frames < WARM_UP) {
      nextFrame();
      return;
    }
    mesh.setVisibleAt(warmer, false);
    mesh.visible = standing > 0;
  };
  return {
    begin: () => {
      standing = 0;
    },
    place: (name, spot, owner) => {
      const place = places[standing];
      const shape = shapes.get(name);
      if (place === undefined || shape === undefined) return;
      standing++;
      mesh.setGeometryIdAt(place, shape);
      mesh.setMatrixAt(place, spot);
      mesh.setColorAt(place, ownerPaint(owner));
      mesh.setVisibleAt(place, true);
    },
    commit: () => {
      for (let place = standing; place < PLACES; place++)
        mesh.setVisibleAt(places[place], false);
      mesh.visible = standing > 0 || frames < WARM_UP;
    },
  };
}

/**
 * Everything built on the lots in one draw call, plus one for its shadows. Culling
 * and sorting each building would cost more than drawing the few there are.
 */
export function BuildingBatch({
  handle,
}: {
  handle: { current: BuildingBatchHandle | null };
}) {
  const invalidate = useThree((state) => state.invalidate);
  const size = useMemo(() => batchSize(), []);
  // What a mesh already holds belongs to that mesh: React may detach and attach
  // the same one again, while a new mount brings an empty one.
  const batch = useRef<{
    mesh: THREE.BatchedMesh;
    handle: BuildingBatchHandle;
  } | null>(null);
  const attach = useCallback(
    (mesh: THREE.BatchedMesh | null) => {
      if (mesh && batch.current?.mesh !== mesh)
        batch.current = {
          mesh,
          handle: buildingBatch(mesh, () => invalidate()),
        };
      handle.current = mesh && batch.current ? batch.current.handle : null;
    },
    [handle, invalidate],
  );
  return (
    <group name="buildings">
      <batchedMesh
        ref={attach}
        args={size}
        material={satin()}
        castShadow
        frustumCulled={false}
        perObjectFrustumCulled={false}
        sortObjects={false}
      />
    </group>
  );
}
