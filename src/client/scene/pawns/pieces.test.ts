import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PAWNS } from "../../../shared/board/index.js";
import { PLAYER_COLORS } from "../../ui/player-colors.js";
import { testPieces } from "./fixture.js";
import { metalFor, SLOTS } from "./paint.js";
import { pieceGeometry } from "./pieces.js";

const pieces = testPieces();
const portraits = import.meta.glob("../../../../public/assets/pawns/*.webp");

/** Area of every face of a piece, with the part its first corner belongs to. */
function faces(id: (typeof PAWNS)[number]) {
  const { position, index, slot } = pieces[id];
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  return Array.from({ length: index.length / 3 }, (_, face) => {
    const [i, j, k] = index.subarray(face * 3, face * 3 + 3);
    a.fromArray(position, i * 3);
    b.fromArray(position, j * 3).sub(a);
    c.fromArray(position, k * 3).sub(a);
    return { area: b.cross(c).length() / 2, part: SLOTS[slot[i]] };
  });
}

describe("the players' pieces", () => {
  it("holds one light mesh for each, standing on its base", () => {
    expect(Object.keys(pieces)).toEqual([...PAWNS]);
    for (const id of PAWNS) {
      const { position, index, slot, open } = pieces[id];
      const box = new THREE.Box3().setFromArray(position);
      expect(box.min.y, id).toBeCloseTo(-0.03, 2);
      // Tall enough to spot, and never wider than the room between two pawns.
      expect(box.max.y, id).toBeGreaterThan(0.4);
      expect(box.max.y, id).toBeLessThan(0.86);
      for (const side of [box.max.x, -box.min.x, box.max.z, -box.min.z])
        expect(side, id).toBeLessThan(0.34);
      // Software rendering pays for every triangle.
      expect(index.length / 3, id).toBeLessThan(2700);
      expect(Math.max(...index), id).toBeLessThan(position.length / 3);
      expect(Math.max(...slot), id).toBeLessThan(SLOTS.length);
      expect(Math.min(...open), id).toBeGreaterThanOrEqual(0);
    }
  });

  it("paints a large part of every piece in its player's colour", () => {
    for (const id of PAWNS) {
      const all = faces(id);
      const area = (parts: readonly string[]) =>
        all.reduce(
          (sum, face) => sum + (parts.includes(face.part) ? face.area : 0),
          0,
        );
      const own = area(["own", "deep"]) / area(SLOTS);
      expect(own, id).toBeGreaterThan(0.35);
    }
  });

  it("turns the gold into copper for the yellow player alone", () => {
    expect(PLAYER_COLORS.map(metalFor)).toEqual(
      PLAYER_COLORS.map((color) => (color === "#ffd91a" ? "copper" : "gold")),
    );
    const { slot } = pieces.car;
    const metal = pieceGeometry(pieces.car, "#d4141c").getAttribute("metal");
    for (const [point, part] of slot.entries())
      expect(metal.getX(point)).toBe(SLOTS[part] === "gold" ? 1 : 0);
  });

  it("has a portrait in the colour of every place", () => {
    expect(Object.keys(portraits).sort()).toEqual(
      PAWNS.flatMap((id) =>
        PLAYER_COLORS.map(
          (_, place) => `../../../../public/assets/pawns/${id}-${place}.webp`,
        ),
      ).sort(),
    );
  });
});
