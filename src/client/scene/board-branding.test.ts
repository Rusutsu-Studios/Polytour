import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { sideNamesGeometry } from "./board-branding.js";
import { boardViewRotation, initializeBoardCamera } from "./board-framing.js";
import { BASE_HALF, BOARD_BOTTOM, BOARD_SEAM } from "./board-layout.js";

const { matrixWorldInverse } = initializeBoardCamera(
  new THREE.OrthographicCamera(),
);
const geometry = sideNamesGeometry();
const position = geometry.getAttribute("position");
const normal = geometry.getAttribute("normal");
const uv = geometry.getAttribute("uv");
const VERTICES = position.count / 4;

/** One print once the board has turned, as the camera sees it. */
function seenPrint(print: number, yaw: number) {
  const first = print * VERTICES;
  const view = new THREE.Matrix4()
    .makeRotationFromQuaternion(boardViewRotation({ yaw, pitch: 0 }))
    .premultiply(matrixWorldInverse);
  const vertices = Array.from({ length: VERTICES }, (_, n) => first + n);
  const top = Math.max(...vertices.map((vertex) => uv.getY(vertex)));
  const corner = (right: boolean, high: boolean) => {
    const found = vertices.find(
      (vertex) =>
        uv.getX(vertex) === Number(right) && (uv.getY(vertex) === top) === high,
    );
    if (found === undefined) throw new Error("Expected a rectangular print");
    return new THREE.Vector3()
      .fromBufferAttribute(position, found)
      .applyMatrix4(view);
  };
  return {
    // The logo fills the upper half of the texture, the studio the lower one.
    name: top === 1 ? "logo" : "studio",
    faces:
      new THREE.Vector3()
        .fromBufferAttribute(normal, first)
        .transformDirection(view).z > 0,
    topLeft: corner(false, true),
    bottomLeft: corner(false, false),
    bottomRight: corner(true, false),
  };
}

describe("the names on the board's side", () => {
  it("stay on the thick base, below the rim and the lots", () => {
    for (let vertex = 0; vertex < position.count; vertex++) {
      expect(position.getY(vertex)).toBeGreaterThanOrEqual(BOARD_BOTTOM - 1e-6);
      expect(position.getY(vertex)).toBeLessThanOrEqual(BOARD_SEAM + 1e-6);
      const out = Math.max(
        Math.abs(position.getX(vertex)),
        Math.abs(position.getZ(vertex)),
      );
      expect(out).toBeGreaterThan(BASE_HALF);
      expect(out).toBeLessThan(BASE_HALF + 0.01);
    }
  });

  it.each([0, 1, 2, 3])(
    "show one of each, upright, after %i quarter turns",
    (quarters) => {
      const visible = [0, 1, 2, 3]
        .map((print) => seenPrint(print, (quarters * Math.PI) / 2))
        .filter(({ faces }) => faces);
      expect(visible.map(({ name }) => name).sort()).toEqual([
        "logo",
        "studio",
      ]);
      for (const { topLeft, bottomLeft, bottomRight } of visible) {
        expect(bottomRight.x).toBeGreaterThan(bottomLeft.x);
        expect(topLeft.x).toBeCloseTo(bottomLeft.x, 5);
        expect(topLeft.y).toBeGreaterThan(bottomLeft.y);
      }
      // One on each side of the front corner.
      const [a, b] = visible;
      expect(a.bottomLeft.x * b.bottomLeft.x).toBeLessThan(0);
    },
  );
});
