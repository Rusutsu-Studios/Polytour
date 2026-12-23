import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  NAME_HEIGHT,
  NAME_LENGTH,
  namePlace,
  SIDE_NAMES,
} from "./board-branding.js";
import { boardViewRotation, initializeBoardCamera } from "./board-framing.js";
import { BOARD_BOTTOM, BOARD_EDGE, BOARD_SEAM } from "./board-layout.js";

const { matrixWorldInverse } = initializeBoardCamera(
  new THREE.OrthographicCamera(),
);

/** The corners of a side's name, as BoardNames.tsx lays it on the board. */
function nameCorners(side: number) {
  const { position, rotation } = namePlace(side);
  const turn = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    rotation,
  );
  const corner = (x: number, y: number) =>
    new THREE.Vector3((x * NAME_LENGTH) / 2, (y * NAME_HEIGHT) / 2, 0)
      .applyQuaternion(turn)
      .add(new THREE.Vector3(...position));
  return {
    topLeft: corner(-1, 1),
    topRight: corner(1, 1),
    bottomLeft: corner(-1, -1),
    bottomRight: corner(1, -1),
    outward: new THREE.Vector3(0, 0, 1).applyQuaternion(turn),
  };
}

describe("the names on the board's side", () => {
  it("stay on the thick base, below the lip and the lots", () => {
    for (const side of SIDE_NAMES.keys()) {
      const { outward: _, ...corners } = nameCorners(side);
      for (const { x, y, z } of Object.values(corners)) {
        expect(y).toBeGreaterThan(BOARD_BOTTOM - 1e-6);
        expect(y).toBeLessThan(BOARD_SEAM + 1e-6);
        const [along, out] = [Math.abs(x), Math.abs(z)].sort((a, b) => a - b);
        // Just in front of the base, clear of the ledge at its corners.
        expect(out).toBeGreaterThan(BOARD_EDGE);
        expect(out).toBeLessThan(BOARD_EDGE + 0.01);
        expect(along).toBeLessThan(BOARD_EDGE / 2);
      }
    }
  });

  it.each([0, 1, 2, 3])(
    "show one of each, upright, after %i quarter turns",
    (quarters) => {
      const view = new THREE.Matrix4()
        .makeRotationFromQuaternion(
          boardViewRotation({ yaw: (quarters * Math.PI) / 2, pitch: 0 }),
        )
        .premultiply(matrixWorldInverse);
      const visible = SIDE_NAMES.map((name, side) => ({
        name,
        ...nameCorners(side),
      })).filter(({ outward }) => outward.transformDirection(view).z > 0.01);
      expect(visible.map(({ name }) => name).sort()).toEqual([
        "logo",
        "studio",
      ]);
      const middles = visible.map(({ topLeft, bottomLeft, bottomRight }) => {
        for (const corner of [topLeft, bottomLeft, bottomRight])
          corner.applyMatrix4(view);
        expect(bottomRight.x).toBeGreaterThan(bottomLeft.x);
        expect(topLeft.x).toBeCloseTo(bottomLeft.x, 5);
        expect(topLeft.y).toBeGreaterThan(bottomLeft.y);
        return (bottomLeft.x + bottomRight.x) / 2;
      });
      // One on each side of the front corner.
      expect(middles[0] * middles[1]).toBeLessThan(0);
    },
  );
});
