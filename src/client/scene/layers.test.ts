import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  basePaint,
  GROUND,
  laid,
  lotGeometry,
  PAINT,
  PRINT,
  standing,
} from "./layers.js";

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

/** The device a page opens on, by its browser and by what points on its screen. */
function openOn(userAgent: string, pointer: "fine" | "coarse") {
  vi.stubGlobal("navigator", { userAgent });
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({
      matches: query === `(pointer: ${pointer})`,
    }),
  });
}
const COMPUTER =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";
const PHONE =
  "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";

afterEach(() => vi.unstubAllGlobals());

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
    const { test, lots, rim, middle, prints, dots } = PAINT;
    for (const [device, pointer] of [
      [TELEVISION, "fine"],
      [TELEVISION, "coarse"],
      [PHONE, "coarse"],
    ] as const) {
      openOn(device, pointer);
      const order = [
        test,
        basePaint().order,
        lots,
        rim,
        middle,
        prints,
        0,
        dots,
      ];
      expect(order).toEqual([...new Set(order)].sort((a, b) => a - b));
    }
  });

  it("paints the base after everything that hides it on a computer", () => {
    openOn(COMPUTER, "fine");
    // The frames of a choice are painted at 2, after the dots of the dice.
    expect(basePaint().order).toBeGreaterThan(Math.max(2, PAINT.dots));
  });

  it("lets the rim show where the base is just as near, on every device", () => {
    // Painted first, the rim comes over it. Painted last, it has to be nearer.
    for (const [device, depth] of [
      [TELEVISION, new THREE.MeshStandardMaterial().depthFunc],
      [COMPUTER, THREE.LessDepth],
    ] as const) {
      openOn(device, "fine");
      expect(basePaint().depth).toBe(depth);
    }
  });

  it("paints from the back to the front on a television, and only there", () => {
    openOn(TELEVISION, "fine");
    // The shadows on the table and on a flat middle, each right after its ground.
    const ground = [
      basePaint().order,
      PAINT.table,
      PAINT.lots,
      PAINT.rim,
      PAINT.middle,
      PAINT.middleShadows,
      PAINT.prints,
    ];
    const lists = [
      ["glow", "marks", "cards", "coins", "bars", "notes", "masts", "flags"],
      ["flags", "cords", "pole", "buildings"],
      ["stadiumFloor", "stands", "pitch", "stadiumGlass", "accents", "stadium"],
      ["stadium", "lights", "pennants", "trophy"],
      ["airport", "airportGlass", "airportFrame", "jet", "puffs"],
    ] as const;
    for (const list of lists) {
      const order = [...ground, ...list.map((thing) => standing(thing))];
      expect(order).toEqual([...new Set(order)].sort((a, b) => a - b));
    }
    // three.js paints what is see-through last, whatever its order.
    expect(laid()).toMatchObject({ transparent: false, depthWrite: false });

    for (const [device, pointer] of [
      [COMPUTER, "fine"],
      [PHONE, "coarse"],
    ] as const) {
      openOn(device, pointer);
      expect(standing("buildings")).toBe(0);
      expect(standing("marks", 2)).toBe(2);
      expect(laid()).toEqual({});
    }
  });

  it("mixes a layer that lies on the ground as three.js would", () => {
    openOn(TELEVISION, "fine");
    // The factors of its normal blending, which `transparent` turns on.
    expect(laid()).toMatchObject({
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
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
