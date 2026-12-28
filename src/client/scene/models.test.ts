import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  BAR_COLUMN_PITCH,
  BAR_LAYER_PITCH,
  PILE_CAPACITY,
} from "./cash-pile.js";
import type { Model } from "./ModelBatch.js";
import {
  barGeometry,
  bundleGeometry,
  coinGeometry,
  crownGeometry,
  NO_NOTE,
  NOTE_EDGE,
  notesGeometry,
  strapGeometry,
  TOWN_LEVELS,
  townModels,
} from "./models.js";
import { PLOT_DEPTH, PLOT_WIDTH, TOWN_MAX_HEIGHT } from "./town-layout.js";

function bounds({ body, trim }: Model) {
  const box = new THREE.Box3();
  for (const geometry of [body, trim]) {
    geometry.computeBoundingBox();
    if (geometry.boundingBox) box.union(geometry.boundingBox);
  }
  return box;
}

function triangles(geometry: THREE.BufferGeometry) {
  return geometry.getAttribute("position").count / 3;
}

describe("board models", () => {
  it("keeps every town building inside the envelope the layout tests project", () => {
    const models = townModels();
    for (const [kind, model] of Object.entries(models)) {
      const box = bounds(model);
      expect(Math.max(-box.min.x, box.max.x), kind).toBeLessThanOrEqual(
        PLOT_WIDTH / 2 + 0.02,
      );
      expect(Math.max(-box.min.z, box.max.z), kind).toBeLessThanOrEqual(
        PLOT_DEPTH / 2 + 0.02,
      );
      expect(box.min.y, kind).toBeGreaterThanOrEqual(-1e-6);
      expect(box.max.y, kind).toBeLessThanOrEqual(TOWN_MAX_HEIGHT);
    }
    // Each level stands taller than the one before it, from the first house.
    const heights = TOWN_LEVELS.slice(1).map(
      (kind) => bounds(models[kind]).max.y,
    );
    for (let level = 1; level < heights.length; level++)
      expect(heights[level]).toBeGreaterThan(heights[level - 1]);
  });

  it("puts the notes and their strap in one mesh, and tells them apart", () => {
    const { geometry, notes } = bundleGeometry();
    expect(triangles(geometry)).toBe(
      triangles(notesGeometry()) + triangles(strapGeometry()),
    );
    expect(notes.count / 3).toBe(triangles(notesGeometry()));
    const uv = geometry.getAttribute("uv");
    for (let corner = 0; corner < uv.count; corner++) {
      const isNote =
        corner >= notes.start && corner < notes.start + notes.count;
      if (isNote) expect(uv.getX(corner)).toBeGreaterThanOrEqual(0);
      else expect(uv.getX(corner)).toBe(NO_NOTE);
    }
  });

  it("prints only the top of a bundle and wraps it in its strap", () => {
    const notes = notesGeometry();
    const uv = notes.getAttribute("uv");
    const normal = notes.getAttribute("normal");
    for (let vertex = 0; vertex < uv.count; vertex++)
      if (normal.getY(vertex) > 0.9)
        expect(uv.getY(vertex)).toBeGreaterThanOrEqual(NOTE_EDGE - 1e-6);
      else expect(uv.getY(vertex)).toBeLessThanOrEqual(NOTE_EDGE + 1e-6);
    const strap = strapGeometry();
    notes.computeBoundingBox();
    strap.computeBoundingBox();
    for (const axis of ["y", "z"] as const)
      expect(strap.boundingBox?.max[axis]).toBeGreaterThan(
        notes.boundingBox?.max[axis] ?? Number.POSITIVE_INFINITY,
      );
  });

  it("keeps a full pile of money light, its bars stacked without touching", () => {
    const bar = barGeometry();
    bar.computeBoundingBox();
    const box = bar.boundingBox as THREE.Box3;
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeLessThan(BAR_LAYER_PITCH);
    expect(box.max.x - box.min.x).toBeLessThan(BAR_COLUMN_PITCH);
    expect(triangles(bar)).toBeLessThanOrEqual(30);
    // Up to four piles lie on the table, each drawn again for its shadow.
    const { coin, notes, silver, gold } = PILE_CAPACITY;
    const pile =
      coin * triangles(coinGeometry()) +
      notes * (triangles(notesGeometry()) + triangles(strapGeometry())) +
      (silver + gold) * triangles(bar);
    expect(pile).toBeLessThanOrEqual(1_500);
  });

  it("keeps tree crowns inside the radius the layout reserves", () => {
    const crown = crownGeometry();
    const position = crown.getAttribute("position");
    for (let vertex = 0; vertex < position.count; vertex++)
      expect(
        Math.max(
          Math.abs(position.getX(vertex)),
          Math.abs(position.getZ(vertex)),
        ),
      ).toBeLessThanOrEqual(1);
    expect(triangles(crown)).toBeLessThanOrEqual(240);
  });
});
