import { useCallback, useRef } from "react";
import * as THREE from "three";
import { toyLine } from "../ink.js";
import { LineMaterial } from "../Line.js";
import { SHADES } from "../toon.js";
import { HOTEL_CITIES, type HotelCity } from "./cities.js";
import { HOTELS } from "./index.js";
import { HOTEL_LIMITS } from "./plinth.js";

const CITIES = Object.keys(HOTEL_CITIES).length;
const CORNERS = (CITIES * HOTEL_LIMITS.triangles + 1) * 3;
/** Room for a body and a trim in every city, and for the spare triangle. */
export const HOTEL_BATCH_SIZE: [instances: number, vertices: number] = [
  CITIES * 2 + 1,
  CORNERS,
];
/** Room for the line of every city's Hotel, and for its own spare triangle. */
export const HOTEL_LINES_SIZE: [
  instances: number,
  vertices: number,
  indices: number,
] = [CITIES + 1, CORNERS, CORNERS];

export type HotelBatchHandle = {
  /** Hides every Hotel; `commit` shows what was placed since. */
  begin: () => void;
  /** Each city has one lot, so placing its Hotel again moves it. */
  place: (city: HotelCity, matrix: THREE.Matrix4, owner: string) => void;
  commit: () => void;
};

/**
 * Shows a batched mesh while something stands in it. No other mesh shares its
 * shaders, and compiling them takes several frames: a spare triangle without any
 * area has it done, unseen, with the board's first frame rather than in the
 * middle of the first construction.
 */
function warmed(mesh: THREE.BatchedMesh, spare: number) {
  let standing = false;
  let warm = false;
  mesh.onAfterRender = () => {
    warm = true;
    mesh.setVisibleAt(spare, false);
    mesh.visible = standing;
  };
  return (now: boolean) => {
    standing = now;
    mesh.visible = standing || !warm;
  };
}

/** A triangle without any area. */
function nothing(...names: readonly string[]) {
  const geometry = new THREE.BufferGeometry();
  for (const name of names)
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(9, 3));
  return geometry;
}

/**
 * Fills one batched mesh with the Hotels in use, and a second one with their
 * lines. A city's model is built the first time its Hotel stands on the board;
 * from then on, only its matrix, colour and visibility change.
 */
export function hotelBatch(
  mesh: THREE.BatchedMesh,
  lines: THREE.BatchedMesh,
): HotelBatchHandle {
  type Instances = {
    readonly body: number;
    readonly trim: number;
    readonly line: number;
  };
  const built = new Map<HotelCity, Instances>();
  const color = new THREE.Color();
  let standing = false;
  const addLine = (geometry: THREE.BufferGeometry) => {
    const instance = lines.addInstance(lines.addGeometry(geometry));
    geometry.dispose();
    return instance;
  };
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
    const line = addLine(toyLine(body, trim));
    const instances = { body: add(body), trim: add(trim), line };
    built.set(city, instances);
    return instances;
  };
  const show = [
    warmed(mesh, add(nothing("position", "normal", "color"))),
    warmed(lines, addLine(nothing("position").setIndex([0, 1, 2]))),
  ];
  return {
    begin: () => {
      standing = false;
      for (const { body, trim, line } of built.values()) {
        mesh.setVisibleAt(body, false);
        mesh.setVisibleAt(trim, false);
        lines.setVisibleAt(line, false);
      }
    },
    place: (city, matrix, owner) => {
      const { body, trim, line } = built.get(city) ?? build(city);
      mesh.setMatrixAt(body, matrix);
      mesh.setMatrixAt(trim, matrix);
      lines.setMatrixAt(line, matrix);
      mesh.setVisibleAt(body, true);
      mesh.setVisibleAt(trim, true);
      lines.setVisibleAt(line, true);
      mesh.setColorAt(trim, color.set(owner));
      standing = true;
    },
    commit: () => {
      for (const apply of show) apply(standing);
    },
  };
}

/**
 * The Hotels of all cities in one draw call, plus one for their shadows and one
 * for their lines. Culling and sorting each building would cost more than drawing
 * the few there are.
 */
export function HotelBatch({
  handle,
  lines,
}: {
  handle: { current: HotelBatchHandle | null };
  /** Whether the drawn lines show. */
  lines: boolean;
}) {
  const outlines = useRef<THREE.BatchedMesh>(null);
  // What a mesh already holds belongs to that mesh: React may detach and attach
  // the same one again, while a new mount brings an empty one.
  const batch = useRef<{
    mesh: THREE.BatchedMesh;
    handle: HotelBatchHandle;
  } | null>(null);
  const attach = useCallback(
    (mesh: THREE.BatchedMesh | null) => {
      // Mounted before this one, the batch of lines is there already.
      if (mesh && outlines.current && batch.current?.mesh !== mesh)
        batch.current = { mesh, handle: hotelBatch(mesh, outlines.current) };
      handle.current = mesh && batch.current ? batch.current.handle : null;
    },
    [handle],
  );
  return (
    <>
      <batchedMesh
        ref={outlines}
        args={HOTEL_LINES_SIZE}
        frustumCulled={false}
        perObjectFrustumCulled={false}
        sortObjects={false}
      >
        <LineMaterial visible={lines} />
      </batchedMesh>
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
    </>
  );
}
