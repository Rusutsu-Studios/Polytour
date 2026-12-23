import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Seat } from "../../shared/engine/index.js";
import {
  BUILDING_BAND,
  buildingBandZ,
  LOT_DEPTH,
  LOT_WIDTH,
} from "./board-layout.js";
import type { Model } from "./ModelBatch.js";
import {
  coinGeometry,
  HEAD_TOP,
  hatParts,
  lotModels,
  NOTE_EDGE,
  notesGeometry,
  pawnGeometry,
  strapGeometry,
} from "./models.js";

const SEATS: readonly Seat[] = [0, 1, 2, 3];
/** The camera framing reserves this height above every ordinary lot. */
const LOT_ENVELOPE = 0.8;

function bounds({ body, trim }: Model) {
  const box = new THREE.Box3();
  for (const geometry of [body, trim]) {
    geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox);
  }
  return box;
}

function triangles(geometry: THREE.BufferGeometry) {
  return geometry.getAttribute("position").count / 3;
}

describe("board models", () => {
  it("keeps every lot building on its plot, below the framed height", () => {
    for (const [kind, model] of Object.entries(lotModels())) {
      const box = bounds(model);
      const reach = Math.max(-box.min.x, box.max.x);
      // The hut stands beside its parasol; two and three houses share a lot.
      const spot = kind === "hut" ? 0.2 : kind === "house" ? 0.3 : 0;
      expect(reach + spot, kind).toBeLessThan(LOT_WIDTH / 2);
      const depth = Math.max(-box.min.z, box.max.z);
      expect(depth, kind).toBeLessThanOrEqual(BUILDING_BAND / 2);
      expect(Math.abs(buildingBandZ(1)) + depth, kind).toBeLessThanOrEqual(
        LOT_DEPTH / 2,
      );
      expect(box.min.y, kind).toBeCloseTo(0, 5);
      expect(box.max.y, kind).toBeLessThan(LOT_ENVELOPE);
    }
  });

  it("covers the whole top of every pawn's head with its hat", () => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    for (const seat of SEATS) {
      const hat = new THREE.Group();
      for (const { geometry, position, rotation } of hatParts(seat, "#fff")) {
        const mesh = new THREE.Mesh(geometry, material);
        if (position) mesh.position.set(...position);
        if (rotation) mesh.rotation.set(...rotation);
        hat.add(mesh);
      }
      hat.updateMatrixWorld(true);
      for (let step = 0; step < 24; step++)
        for (const radius of [0, 0.05, 0.09, 0.12]) {
          const angle = (step / 24) * Math.PI * 2 + 0.01;
          const x = Math.cos(angle) * radius;
          const z = Math.sin(angle) * radius;
          ray.set(new THREE.Vector3(x, 2, z), down);
          const [hit] = ray.intersectObject(hat);
          const head = HEAD_TOP - 0.155 + Math.sqrt(0.155 ** 2 - radius ** 2);
          expect(
            hit?.point.y ?? 0,
            `seat ${seat} at ${radius}`,
          ).toBeGreaterThan(head);
        }
    }
  });

  it("draws each pawn as one light mesh standing on its base", () => {
    for (const seat of SEATS) {
      const pawn = pawnGeometry(seat, "#be3d24");
      pawn.computeBoundingBox();
      expect(pawn.boundingBox?.min.y).toBeCloseTo(-0.03, 5);
      expect(pawn.boundingBox?.max.y).toBeLessThan(0.85);
      expect(pawn.getAttribute("color")).toBeDefined();
      expect(triangles(pawn)).toBeLessThan(2100);
    }
  });

  it("prints only the top of a bundle and wraps it in its strap", () => {
    const notes = notesGeometry();
    const uv = notes.getAttribute("uv");
    const normal = notes.getAttribute("normal");
    for (let vertex = 0; vertex < uv.count; vertex++)
      if (normal.getY(vertex) > 0.9)
        expect(uv.getY(vertex)).toBeGreaterThanOrEqual(NOTE_EDGE - 1e-6);
      else expect(uv.getY(vertex)).toBeLessThanOrEqual(NOTE_EDGE + 1e-6);
    const strap = strapGeometry();
    notes.computeBoundingBox();
    strap.computeBoundingBox();
    for (const axis of ["y", "z"] as const)
      expect(strap.boundingBox?.max[axis]).toBeGreaterThan(
        notes.boundingBox?.max[axis] ?? Number.POSITIVE_INFINITY,
      );
    // Up to 24 coins lie on the table, each drawn again for its shadow.
    expect(triangles(coinGeometry())).toBeLessThanOrEqual(110);
  });
});
