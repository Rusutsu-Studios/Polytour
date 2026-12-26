import { useThree } from "@react-three/fiber";
import { useCallback, useMemo, useRef } from "react";
import * as THREE from "three";
import { onTelevision } from "../../display.js";
import { standing } from "../layers.js";
import { nearness } from "../painter.js";
import { metalFor } from "../pawns/paint.js";
import { sendBatch } from "../uploads.js";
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

/**
 * A television needs this one twice: the beaches lie on all sides of the board, and
 * painter.ts orders the triangles of a building for the one side it is seen from. Every
 * other one stands in a single city or country.
 */
const BOTH_WAYS: BuildingName = "hut";

/** Room for every building once, and for everything that can stand at a time. */
export function batchSize(
  read: (name: BuildingName) => Building = buildingOf,
): [instances: number, vertices: number, indices: number] {
  let [vertices, indices] = [3, 3];
  for (const name of onTelevision()
    ? [...BUILDING_NAMES, BOTH_WAYS]
    : BUILDING_NAMES) {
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
  const backToFront = onTelevision();
  const sideways = backToFront ? add(read(BOTH_WAYS)) : spare;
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
  /** What stands where, kept to be written once all of it is known. */
  const placed = places.map(() => ({
    name: BUILDING_NAMES[0] as BuildingName,
    spot: new THREE.Matrix4(),
    owner: "",
  }));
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
      const piece = placed[standing];
      if (!piece) return;
      standing++;
      piece.name = name;
      piece.spot.copy(spot);
      piece.owner = owner;
    },
    commit: () => {
      const pieces = placed.slice(0, standing);
      // The furthest first: see painter.ts.
      if (backToFront)
        pieces.sort(
          (one, other) =>
            nearness(one.spot.elements) - nearness(other.spot.elements),
        );
      for (const [at, { name, spot, owner }] of pieces.entries()) {
        const place = places[at];
        // The camera sees its other side: another order for the same triangles.
        const turned =
          backToFront &&
          name === BOTH_WAYS &&
          Math.abs(spot.elements[2]) > Math.abs(spot.elements[0]);
        mesh.setGeometryIdAt(
          place,
          turned ? sideways : (shapes.get(name) ?? spare),
        );
        mesh.setMatrixAt(place, spot);
        mesh.setColorAt(place, ownerPaint(owner));
        mesh.setVisibleAt(place, true);
      }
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
  const get = useThree((state) => state.get);
  const size = useMemo(() => batchSize(), []);
  // What a mesh already holds belongs to that mesh: React may detach and attach
  // the same one again, while a new mount brings an empty one.
  const batch = useRef<{
    mesh: THREE.BatchedMesh;
    handle: BuildingBatchHandle;
  } | null>(null);
  const attach = useCallback(
    (mesh: THREE.BatchedMesh | null) => {
      if (mesh && batch.current?.mesh !== mesh) {
        const built = buildingBatch(mesh, () => invalidate());
        batch.current = {
          mesh,
          handle: {
            ...built,
            commit: () => {
              built.commit();
              const { gl, scene, camera } = get();
              sendBatch(gl, mesh, scene, camera);
            },
          },
        };
      }
      handle.current = mesh && batch.current ? batch.current.handle : null;
    },
    [handle, invalidate, get],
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
        renderOrder={standing("buildings")}
      />
    </group>
  );
}
