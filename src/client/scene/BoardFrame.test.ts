import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Seat } from "../../shared/engine/index.js";
import { frameGeometry } from "./BoardFrame.js";
import {
  DIE_EDGE,
  DIE_SPOTS,
  isCorner,
  passingSpot,
  pawnSpot,
  ROAD_TOP,
} from "./board-layout.js";

const frame = new THREE.Mesh(
  frameGeometry(),
  new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
);
const ray = new THREE.Raycaster();

/** Height of the board under a point, or null where the table shows. */
function boardHeight(x: number, z: number) {
  ray.set(new THREE.Vector3(x, 5, z), new THREE.Vector3(0, -1, 0));
  return ray.intersectObject(frame)[0]?.point.y ?? null;
}

// The radius of a pawn's base at its size on the board.
const PAWN_BASE = 0.172;

/** The outline of a pawn's base, or of a die turned to its widest. */
const around = (radius: number) =>
  Array.from({ length: 8 }, (_, step) => {
    const angle = (step * Math.PI) / 4;
    return [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
  });

describe("open board frame", () => {
  it("carries the whole base of every pawn on the road", () => {
    for (let tile = 0; tile < 32; tile++)
      for (const seat of [0, 1, 2, 3] as const satisfies readonly Seat[]) {
        const spots = [passingSpot(seat, tile)];
        if (!isCorner(tile)) spots.push(pawnSpot(seat, tile));
        for (const [x, z] of spots)
          for (const [dx, dz] of around(PAWN_BASE))
            expect(
              boardHeight(x + dx, z + dz),
              `${seat}@${tile}`,
            ).toBeGreaterThan(ROAD_TOP - 0.02);
      }
  });

  it("lets both dice bounce and settle on the table, clear of the frame", () => {
    for (const [x, z] of DIE_SPOTS)
      for (const [dx, dz] of around((DIE_EDGE * Math.sqrt(3)) / 2))
        expect(boardHeight(x + dx, z + dz)).toBeNull();
  });
});
