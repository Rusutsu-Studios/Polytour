import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { dockInsets } from "../ui/sheet-dock.js";
import {
  frameBoard,
  initializeBoardCamera,
  matchInsets,
} from "./board-framing.js";
import { LOT_TOP, tilePoint } from "./board-layout.js";
import { saleLabelDepths } from "./sale-labels.js";

const WINDOWS = [
  { width: 1280, height: 720, ui: 1 },
  { width: 1440, height: 900, ui: 1 },
  { width: 1920, height: 1080, ui: 1.15 },
  { width: 2560, height: 1440, ui: 1.533 },
  { width: 3840, height: 2160, ui: 2.3 },
];
/** A tag such as "+1,35 M" with the line around it, in interface pixels. */
const TAG = { width: 66, height: 28 };

describe("the price tags of a forced sale", () => {
  it("never cover each other, even with every property for sale", () => {
    const targets = Array.from({ length: 32 }, (_, tile) => tile).filter(
      // Corners, Chance and taxes are never sold.
      (tile) => tile % 8 !== 0 && ![12, 20, 28, 30].includes(tile),
    );
    const depths = saleLabelDepths(targets);
    for (const { width, height, ui } of WINDOWS)
      for (const side of ["left", "right"] as const) {
        const camera = initializeBoardCamera(new THREE.OrthographicCamera());
        frameBoard(
          camera,
          width,
          height,
          false,
          1,
          undefined,
          ui,
          undefined,
          dockInsets({ width, height, ui }, matchInsets(width, height, ui), {
            side,
            compact: true,
          }),
        );
        const tags = targets.map((tile) => {
          const [x, z] = tilePoint(tile, 0, depths.get(tile) ?? 0);
          const point = new THREE.Vector3(x, LOT_TOP + 0.08, z).project(camera);
          return {
            tile,
            x: ((point.x + 1) * width) / 2,
            y: ((1 - point.y) * height) / 2,
          };
        });
        for (const a of tags)
          for (const b of tags)
            if (a.tile < b.tile)
              expect(
                Math.abs(a.x - b.x) >= TAG.width * ui ||
                  Math.abs(a.y - b.y) >= TAG.height * ui,
                `${width} ${side}: ${a.tile} and ${b.tile}`,
              ).toBe(true);
      }
  });

  it("leave a lone property its place near the building", () => {
    expect([...saleLabelDepths([25, 1, 11]).values()]).toEqual([0.3, 0.3, 0.3]);
    // Paris, Marseille and Lyon take turns; the corner starts a new row.
    const row = saleLabelDepths([5, 6, 7, 9]);
    expect(row.get(5)).toBe(row.get(7));
    expect(row.get(6)).toBeLessThan(0);
    expect(row.get(9)).toBe(0.3);
  });
});
