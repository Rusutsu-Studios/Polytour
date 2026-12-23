import { describe, expect, it } from "vitest";
import {
  BASE_HALF,
  BOARD_BOTTOM,
  BOARD_SEAM,
  BOARD_TOP,
  RIM_HALF,
} from "./board-layout.js";
import { boardSideGeometry, PRINT_LENGTH } from "./board-side.js";

describe("the studio's name on the sides of the board", () => {
  const geometry = boardSideGeometry();
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  const vertices = Array.from({ length: position.count }, (_, index) => index);

  it("fits on the base, under the rim", () => {
    expect(PRINT_LENGTH).toBeLessThan(BASE_HALF * 2);
    expect(BOARD_SEAM).toBeGreaterThan(BOARD_BOTTOM);
    expect(BOARD_SEAM).toBeLessThan(BOARD_TOP);
    expect(RIM_HALF).toBeLessThan(BASE_HALF);
    for (const index of vertices) {
      expect(position.getY(index)).toBeGreaterThanOrEqual(BOARD_BOTTOM - 1e-6);
      expect(position.getY(index)).toBeLessThanOrEqual(BOARD_SEAM + 1e-6);
    }
  });

  it("lies just outside each of the four sides", () => {
    const sides = new Set<string>();
    for (const index of vertices) {
      const [x, z] = [normal.getX(index), normal.getZ(index)];
      const outward = position.getX(index) * x + position.getZ(index) * z;
      expect(outward).toBeGreaterThan(BASE_HALF);
      expect(outward).toBeLessThan(BASE_HALF + 0.01);
      sides.add(`${Math.round(x)},${Math.round(z)}`);
    }
    expect(sides.size).toBe(4);
  });

  it("reads from left to right for someone facing the side", () => {
    for (const index of vertices) {
      // Facing a side, the reader's right is the normal turned a quarter turn.
      const right =
        position.getX(index) * normal.getZ(index) -
        position.getZ(index) * normal.getX(index);
      expect(right / PRINT_LENGTH + 0.5).toBeCloseTo(uv.getX(index), 5);
    }
  });
});
