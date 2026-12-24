import { describe, expect, it } from "vitest";
import { type BoardView, lotSpot } from "./board-spots.js";

const view = (width: number, height: number, ui = 1): BoardView => ({
  width,
  height,
  zoom: 1,
  yaw: 0,
  pitch: 0,
  pan: { x: 0, y: 0 },
  ui,
});
const SIZES = [
  [1280, 720, 1],
  [1440, 900, 1],
  [1920, 1080, 1.25],
] as const;
const TILES = Array.from({ length: 32 }, (_, tile) => tile);

describe("where a space stands on screen", () => {
  it.each(SIZES)("finds the 32 spaces inside %i x %i", (width, height, ui) => {
    for (const tile of TILES) {
      const spot = lotSpot(tile, view(width, height, ui));
      expect(spot.x).toBeGreaterThan(0);
      expect(spot.x).toBeLessThan(width);
      expect(spot.tip).toBeGreaterThan(0);
      // The marker points at the space from above, the tray stays below it.
      expect(spot.bottom).toBeGreaterThan(spot.tip);
      expect(spot.bottom).toBeLessThan(height);
    }
  });

  it("puts Start at the front corner and the Championship at the back", () => {
    const spots = TILES.map((tile) => lotSpot(tile, view(1440, 900)));
    const lowest = Math.max(...spots.map((spot) => spot.bottom));
    const highest = Math.min(...spots.map((spot) => spot.bottom));
    expect(spots[0].bottom).toBe(lowest);
    expect(spots[16].bottom).toBe(highest);
    // Left and right corners mirror each other around the middle.
    expect(spots[8].x + spots[24].x).toBeCloseTo(1440, 0);
  });

  it("follows the zoom and the pan the player gave the board", () => {
    const still = lotSpot(0, view(1440, 900));
    const near = lotSpot(0, { ...view(1440, 900), zoom: 1.4 });
    const moved = lotSpot(0, {
      ...view(1440, 900),
      zoom: 1.4,
      pan: { x: 1, y: 0 },
    });
    expect(near.bottom).toBeGreaterThan(still.bottom);
    expect(Math.abs(moved.x - near.x)).toBeGreaterThan(20);
  });
});
