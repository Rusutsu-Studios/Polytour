import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BOARD, SEATS } from "../../shared/board/index.js";
import {
  CAMERA_OFFSET,
  LAWN_HALF,
  LAWN_TOP,
  LOT_TOP,
  tilePoint,
  tileSize,
} from "./board-layout.js";
import {
  DICE_RING,
  GARDEN_TREES,
  gardenCap,
  quarterTurn,
  STONE_RADIUS,
  STONES,
} from "./garden-layout.js";
import { GARDEN_TREE as TREE } from "./models.js";
import { pawnSpot } from "./pawn-places.js";
import { DICE_REST, DIE_WIDTH } from "./town-layout.js";

const QUARTERS = [0, 1, 2, 3] as const;
const trees = GARDEN_TREES.map(({ position, scale }) => ({
  position,
  radius: TREE.radius * scale,
  height: TREE.height * scale,
}));

/** Every pawn's place, and a grid over the whole print of every lot. */
function pointsToRead() {
  const points: { name: string; at: THREE.Vector3 }[] = [];
  const add = (name: string, [x, z]: readonly [number, number]) =>
    points.push({ name, at: new THREE.Vector3(x, LOT_TOP, z) });
  for (const { index } of BOARD) {
    for (const { length: count } of SEATS.map((seat) => SEATS.slice(seat)))
      for (let place = 0; place < count; place++)
        add(
          `pawn ${place} of ${count} on ${index}`,
          pawnSpot(index, { place, count }),
        );
    const [along, depth] = tileSize(index);
    for (let i = -2; i <= 2; i++)
      for (let j = -3; j <= 3; j++)
        add(
          `lot ${index}`,
          tilePoint(
            index,
            (i / 2) * (along / 2 - 0.04),
            (j / 3) * (depth / 2 - 0.04),
          ),
        );
  }
  return points;
}

describe("garden", () => {
  it("looks the same from every side the board rests on", () => {
    const places = GARDEN_TREES.map(({ position: [x, z], scale }) =>
      [x, z, scale].map((value) => value.toFixed(6)).join(),
    );
    for (const { position, scale } of GARDEN_TREES) {
      const [x, z] = quarterTurn(position, 1);
      expect(places).toContain(
        [x, z, scale].map((value) => value.toFixed(6)).join(),
      );
    }
  });

  it("keeps the dice inside the ring, and the trees and paths outside it", () => {
    const { radius, width } = DICE_RING;
    for (const [x, z] of DICE_REST)
      expect(
        Math.hypot(Math.abs(x) + DIE_WIDTH / 2, Math.abs(z) + DIE_WIDTH / 2),
      ).toBeLessThan(radius - width);
    for (const tree of trees)
      expect(Math.hypot(...tree.position) - tree.radius).toBeGreaterThan(
        radius + width,
      );
    expect(STONES[0] - STONE_RADIUS).toBeGreaterThan(radius + width);
    // The last stone of a path to a corner still lies on the grass.
    expect(
      STONES[STONES.length - 1] * Math.SQRT1_2 + STONE_RADIUS,
    ).toBeLessThan(LAWN_HALF);
  });

  it("plants no tree on a path", () => {
    for (const { position, radius } of trees)
      for (const turns of QUARTERS)
        for (const distance of STONES) {
          const along = distance * Math.SQRT1_2;
          const [x, z] = quarterTurn([along, along], turns);
          expect(Math.hypot(position[0] - x, position[1] - z)).toBeGreaterThan(
            radius + STONE_RADIUS,
          );
        }
  });

  it("keeps every tree low enough to hide no lot and no pawn", () => {
    for (const { position, radius, height } of trees)
      expect(height).toBeLessThan(gardenCap(position, radius));
    // The same from the camera's side: look from each point toward it, with the
    // board resting on each of its four sides.
    const boxes = trees.map(
      ({ position: [x, z], radius, height }) =>
        new THREE.Box3(
          new THREE.Vector3(x - radius, LAWN_TOP, z - radius),
          new THREE.Vector3(x + radius, LAWN_TOP + height, z + radius),
        ),
    );
    const [cameraX, cameraY, cameraZ] = CAMERA_OFFSET;
    const ray = new THREE.Ray();
    const hidden: string[] = [];
    for (const turns of QUARTERS) {
      const [x, z] = quarterTurn([cameraX, cameraZ], turns);
      ray.direction.set(x, cameraY, z).normalize();
      for (const { name, at } of pointsToRead()) {
        ray.origin.copy(at);
        if (boxes.some((box) => ray.intersectsBox(box)))
          hidden.push(`${name} after ${turns} quarter turns`);
      }
    }
    expect(hidden).toEqual([]);
  });
});
