import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { GROUND, lotGeometry, PAINT, PRINT } from "./layers.js";

/** Where a card looks inside a pixel, in sixteenths of it. */
const FOUR = [
  [-2, -6],
  [6, -2],
  [-6, 2],
  [2, 6],
] as const;
const EIGHT = [
  [1, -3],
  [-1, 3],
  [5, 1],
  [-3, -5],
  [-5, 5],
  [-7, -1],
  [3, 7],
  [7, -7],
] as const;

/** The most the depth of a surface changes between two samples of one pixel. */
const spread = (
  samples: readonly (readonly [number, number])[],
  slopeX: number,
  slopeY: number,
) => {
  const depths = samples.map(([x, y]) => (x * slopeX + y * slopeY) / 16);
  return Math.max(...depths) - Math.min(...depths);
};

describe("the layers of the board", () => {
  it("keeps a print over its ground when the card keeps one depth per pixel", () => {
    const step = (slopeX: number, slopeY: number) =>
      GROUND.polygonOffsetFactor * Math.max(Math.abs(slopeX), Math.abs(slopeY));
    // The ground only slopes up the screen, whichever way the board is turned.
    for (const samples of [FOUR, EIGHT])
      expect(spread(samples, 0, 1)).toBeLessThan(step(0, 1));
    // The sides of the board and of a die slope both ways.
    for (let turn = 0; turn < 360; turn++) {
      const x = Math.cos(THREE.MathUtils.degToRad(turn));
      const y = Math.sin(THREE.MathUtils.degToRad(turn));
      expect(spread(FOUR, x, y)).toBeLessThanOrEqual(step(x, y) + 1e-9);
    }
    // And one step of the buffer itself, for a surface that faces the eye.
    expect(GROUND.polygonOffsetUnits).toBeGreaterThanOrEqual(1);
    expect(PRINT.polygonOffsetFactor).toBe(-GROUND.polygonOffsetFactor);
    expect(PRINT.polygonOffsetUnits).toBe(-GROUND.polygonOffsetUnits);
  });

  it("paints the board before what stands on it, from the ground up", () => {
    const { test, base, lots, rim, middle, prints, dots } = PAINT;
    const order = [test, base, lots, rim, middle, prints, 0, dots];
    expect(order).toEqual([...new Set(order)].sort((a, b) => a - b));
  });

  it("leaves the top of a space to its print, and keeps its four sides", () => {
    const lot = lotGeometry();
    const normal = lot.getAttribute("normal");
    const faces = new Set(
      Array.from(lot.index?.array ?? [], (corner) =>
        [normal.getX(corner), normal.getY(corner), normal.getZ(corner)].join(),
      ),
    );
    expect(faces).toEqual(
      new Set(["1,0,0", "-1,0,0", "0,-1,0", "0,0,1", "0,0,-1"]),
    );
    expect(lot.groups).toEqual([]);
    lot.computeBoundingBox();
    expect(lot.boundingBox?.max.y).toBe(0.5);
  });
});
