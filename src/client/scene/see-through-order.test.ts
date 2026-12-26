import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { CAMERA_OFFSET } from "./board-layout.js";
import type { Direction } from "./painters-order.js";
import { seeThroughOrder } from "./see-through-order.js";

const EYE = new THREE.Vector3(...CAMERA_OFFSET).normalize();
const eye: Direction = [EYE.x, EYE.y, EYE.z];

/** The order of a few shapes in one mesh, the first one first. */
function orderOf(...shapes: THREE.BufferGeometry[]) {
  const position = shapes.flatMap((shape) => {
    const flat = shape.index ? shape.toNonIndexed() : shape;
    return Array.from(flat.getAttribute("position").array);
  });
  const { order, hidden } = seeThroughOrder({
    position,
    corners: Uint32Array.from({ length: position.length / 3 }, (_, at) => at),
    eyes: [eye],
    doubleSided: false,
  });
  // Every triangle once, whether it is left out or not.
  expect(new Set(order).size).toBe(position.length / 9);
  return { left: [...order.slice(0, hidden)], shown: [...order.slice(hidden)] };
}
/** A plate that faces the eye, that many units before the middle. */
const plate = (near: number, size = 1) =>
  new THREE.PlaneGeometry(size, size)
    .lookAt(EYE)
    .translate(EYE.x * near, EYE.y * near, EYE.z * near);

describe("the order of a see-through shape", () => {
  it("leaves out what never shows", () => {
    // A box inside a box, as the seats are inside the car.
    const { left, shown } = orderOf(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.BoxGeometry(0.4, 0.4, 0.4),
    );
    expect(shown).toHaveLength(6);
    expect(shown.every((triangle) => triangle < 12)).toBe(true);
    expect(left).toHaveLength(18);
  });

  it("paints what shows from the back to the front", () => {
    // Each half of the small plate stands before one half of the large one.
    const { shown } = orderOf(plate(0.5, 0.5), plate(0));
    expect(shown).toHaveLength(4);
    expect(shown.indexOf(2)).toBeLessThan(shown.indexOf(0));
    expect(shown.indexOf(3)).toBeLessThan(shown.indexOf(1));
    expect(orderOf(plate(0), plate(0.5, 0.5)).shown).toEqual([0, 1, 2, 3]);
  });

  it("keeps the order of surfaces that touch: both of them show", () => {
    expect(orderOf(plate(0.00005, 0.5), plate(0)).shown).toEqual([0, 1, 2, 3]);
    // Two that run through each other.
    const across = plate(0).applyMatrix4(
      new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, 1, 0), 0.5),
    );
    expect(orderOf(across, plate(0)).shown).toEqual([0, 1, 2, 3]);
  });
});
