import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { CAMERA_OFFSET } from "./board-layout.js";
import { bundleGeometry, coinGeometry } from "./models.js";
import { type Direction, oneOfEach, paintersOrder } from "./painters-order.js";

const EYE = new THREE.Vector3(...CAMERA_OFFSET).normalize();
const eye: Direction = [EYE.x, EYE.y, EYE.z];

const cornersOf = ({ index, attributes }: THREE.BufferGeometry) =>
  index
    ? Uint32Array.from(index.array)
    : Uint32Array.from({ length: attributes.position.count }, (_, at) => at);
/** The order of the file tells nothing: here it is the wrong one. */
const backwards = (corners: Uint32Array) =>
  Uint32Array.from(
    corners,
    (_, at) => corners[corners.length - 3 - at + 2 * (at % 3)],
  );
const inOrder = (corners: Uint32Array, order: Uint32Array) =>
  Array.from(order, (triangle) => [
    ...corners.slice(triangle * 3, triangle * 3 + 3),
  ]);

/**
 * How much of a shape is wrong, in percent, for a card that lost its depth: at each spot
 * the last triangle shows, although the nearest one should.
 */
function wrongWithoutDepth(
  { attributes: { position } }: THREE.BufferGeometry,
  corners: Uint32Array,
) {
  const right = new THREE.Vector3(1, 0, -1).normalize();
  const up = new THREE.Vector3().crossVectors(EYE, right);
  const flat = Array.from({ length: position.count }, (_, at) => {
    const corner = new THREE.Vector3().fromBufferAttribute(position, at);
    return [corner.dot(right), corner.dot(up), corner.dot(EYE)];
  });
  const span = (axis: number) => {
    const values = flat.map((corner) => corner[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  const [[left, far], [low, high]] = [span(0), span(1)];
  const SPOTS = 70;
  let [covered, wrong] = [0, 0];
  for (let spot = 0; spot < SPOTS * SPOTS; spot++) {
    const x = left + ((far - left) * ((spot % SPOTS) + 0.437)) / SPOTS;
    const y = low + ((high - low) * (Math.floor(spot / SPOTS) + 0.391)) / SPOTS;
    let [last, nearest] = [-Infinity, -Infinity];
    for (let at = 0; at < corners.length; at += 3) {
      const [a, b, c] = [0, 1, 2].map((corner) => flat[corners[at + corner]]);
      const [bx, by] = [b[0] - a[0], b[1] - a[1]];
      const [cx, cy] = [c[0] - a[0], c[1] - a[1]];
      const area = bx * cy - cx * by;
      if (area <= 0) continue;
      const u = ((x - a[0]) * cy - cx * (y - a[1])) / area;
      const v = (bx * (y - a[1]) - (x - a[0]) * by) / area;
      if (u < 0 || v < 0 || u + v > 1) continue;
      last = a[2] * (1 - u - v) + b[2] * u + c[2] * v;
      nearest = Math.max(nearest, last);
    }
    if (nearest === -Infinity) continue;
    covered++;
    if (nearest - last > 1e-4) wrong++;
  }
  return (wrong / covered) * 100;
}

describe("the order of a painter", () => {
  it("shows the right side of a shape without any depth", () => {
    for (const [name, shape, most] of [
      [
        "a ring",
        new THREE.TorusGeometry(0.4, 0.12, 12, 32).rotateY(-Math.PI / 4),
        0.2,
      ],
      ["a knot", new THREE.TorusKnotGeometry(0.4, 0.1, 80, 10), 1],
      ["a coin", coinGeometry(), 0.2],
    ] as const) {
      const corners = backwards(cornersOf(shape));
      const order = paintersOrder({
        position: shape.getAttribute("position").array,
        corners,
        eyes: [eye],
        doubleSided: false,
      });
      // Every triangle once, and none turned over.
      expect(new Set(order).size, name).toBe(corners.length / 3);
      expect(wrongWithoutDepth(shape, corners), name).toBeGreaterThan(5);
      expect(
        wrongWithoutDepth(
          shape,
          Uint32Array.from(inOrder(corners, order).flat()),
        ),
        name,
      ).toBeLessThan(most);
    }
  });

  it("finds one order for all the sides something is looked at from", () => {
    // Three plates behind each other, and a look from both ends of a corner.
    const plate = (z: number) => [-1, -1, z, 1, -1, z, 0, 1, z];
    const position = [...plate(0.5), ...plate(-0.5), ...plate(0)];
    const order = paintersOrder({
      position,
      corners: Uint32Array.from({ length: 9 }, (_, at) => at),
      eyes: [
        [0.3, 0, 1],
        [-0.3, 0, 1],
      ],
      doubleSided: false,
    });
    expect([...order]).toEqual([1, 2, 0]);
  });

  it("has a bundle of notes in order as it is", () => {
    vi.stubGlobal("navigator", { userAgent: "Web0S; Linux/SmartTV" });
    const { geometry } = bundleGeometry();
    vi.unstubAllGlobals();
    // What is left is the thickness of the paper of the strap.
    expect(wrongWithoutDepth(geometry, cornersOf(geometry))).toBeLessThan(1);
  });

  it("keeps one of the corners that are alike", () => {
    const place = { array: [0, 0, 1, 0, 0, 0, 1, 0], itemSize: 2 };
    const color = { array: [5, 5, 5, 6], itemSize: 1 };
    const all = [0, 1, 2, 3];
    expect([...oneOfEach(all, [place])]).toEqual([0, 1, 0, 1]);
    // Another colour makes another corner.
    expect([...oneOfEach(all, [place, color])]).toEqual([0, 1, 0, 3]);
  });
});
