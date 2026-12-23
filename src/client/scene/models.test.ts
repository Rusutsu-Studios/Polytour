import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PAWNS } from "../../shared/board/index.js";
import {
  BUILDING_BAND,
  buildingBandZ,
  LOT_DEPTH,
  LOT_WIDTH,
} from "./board-layout.js";
import {
  BAR_COLUMN_PITCH,
  BAR_LAYER_PITCH,
  PILE_CAPACITY,
} from "./cash-pile.js";
import { BUNGALOW_LIMITS } from "./hotels/bungalow.js";
import type { Model } from "./ModelBatch.js";
import {
  barGeometry,
  coinGeometry,
  crownGeometry,
  FADED,
  fadeFigure,
  HATS,
  HEAD_TOP,
  hatParts,
  lotModels,
  NOTE_EDGE,
  notesGeometry,
  pawnBaseGeometry,
  pawnFigureGeometry,
  pawnGeometry,
  strapGeometry,
  TOWN_LEVELS,
  townModels,
} from "./models.js";
import { rimGeometry } from "./rim.js";
import { PLOT_DEPTH, PLOT_WIDTH, TOWN_MAX_HEIGHT } from "./town-layout.js";

/** The camera framing reserves this height above every ordinary lot. */
const LOT_ENVELOPE = 0.8;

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
  it("keeps every lot building on its plot, below the framed height", () => {
    for (const [kind, model] of Object.entries(lotModels())) {
      const box = bounds(model);
      const reach = Math.max(-box.min.x, box.max.x);
      // The hut stands beside its parasol; two and three houses share a lot.
      const spot = kind === "hut" ? 0.2 : kind === "house" ? 0.3 : 0;
      expect(reach + spot, kind).toBeLessThan(LOT_WIDTH / 2);
      const depth = Math.max(-box.min.z, box.max.z);
      expect(depth, kind).toBeLessThanOrEqual(BUILDING_BAND / 2);
      expect(Math.abs(buildingBandZ(1)) + depth, kind).toBeLessThanOrEqual(
        LOT_DEPTH / 2,
      );
      expect(box.min.y, kind).toBeCloseTo(0, 5);
      expect(box.max.y, kind).toBeLessThan(LOT_ENVELOPE);
      if (kind !== "hut") continue;
      // The bungalow leaves the parasol its room and stays a low, light model.
      expect(reach, kind).toBeLessThanOrEqual(BUNGALOW_LIMITS.reach);
      expect(depth, kind).toBeLessThanOrEqual(BUNGALOW_LIMITS.depth);
      expect(box.max.y, kind).toBeLessThanOrEqual(BUNGALOW_LIMITS.top);
      expect(triangles(model.body) + triangles(model.trim)).toBeLessThanOrEqual(
        BUNGALOW_LIMITS.triangles,
      );
    }
  });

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

  it("covers the whole top of every pawn's head with its hat", () => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    const ray = new THREE.Raycaster();
    const down = new THREE.Vector3(0, -1, 0);
    for (const id of HATS) {
      const hat = new THREE.Group();
      for (const { geometry, position, rotation } of hatParts(id, "#fff")) {
        const mesh = new THREE.Mesh(geometry, material);
        if (position) mesh.position.set(...position);
        if (rotation) mesh.rotation.set(...rotation);
        hat.add(mesh);
      }
      hat.updateMatrixWorld(true);
      for (let step = 0; step < 24; step++)
        for (const radius of [0, 0.05, 0.09, 0.12]) {
          const angle = (step / 24) * Math.PI * 2 + 0.01;
          const x = Math.cos(angle) * radius;
          const z = Math.sin(angle) * radius;
          ray.set(new THREE.Vector3(x, 2, z), down);
          const [hit] = ray.intersectObject(hat);
          const head = HEAD_TOP - 0.155 + Math.sqrt(0.155 ** 2 - radius ** 2);
          expect(hit?.point.y ?? 0, `${id} at ${radius}`).toBeGreaterThan(head);
        }
    }
  });

  it("draws each pawn as one light mesh standing on its base", () => {
    for (const id of PAWNS) {
      const pawn = pawnGeometry(id, "#be3d24");
      pawn.computeBoundingBox();
      const box = pawn.boundingBox;
      if (!box) throw new Error("Bounds expected");
      expect(box.min.y, id).toBeCloseTo(-0.03, 5);
      // Tall enough to spot, and never wider than the room between two pawns.
      expect(box.max.y, id).toBeGreaterThan(0.55);
      expect(box.max.y, id).toBeLessThan(0.85);
      for (const side of [box.max.x, -box.min.x, box.max.z, -box.min.z])
        expect(side, id).toBeLessThan(0.32);
      expect(pawn.getAttribute("color")).toBeDefined();
      expect(triangles(pawn), id).toBeLessThan(2700);
    }
  });

  it("splits a see-through pawn into the base and figure of the solid one", () => {
    const box = (geometry: THREE.BufferGeometry) =>
      new THREE.Box3().setFromBufferAttribute(
        geometry.getAttribute("position") as THREE.BufferAttribute,
      );
    for (const id of PAWNS) {
      const base = pawnBaseGeometry("#be3d24");
      const figure = pawnFigureGeometry(id, "#be3d24");
      const whole = pawnGeometry(id, "#be3d24");
      expect(triangles(base) + triangles(figure), id).toBe(triangles(whole));
      const both = box(base).union(box(figure));
      expect(both.min.distanceTo(box(whole).min), id).toBeLessThan(1e-6);
      expect(both.max.distanceTo(box(whole).max), id).toBeLessThan(1e-6);
      // The figure stands on its base: seen through, nothing of it goes missing.
      expect(box(figure).min.y, id).toBeLessThan(box(base).max.y + 0.02);
    }
  });

  it("fades a waiting figure from its feet up and keeps its colours", () => {
    for (const id of PAWNS) {
      const plain = pawnFigureGeometry(id, "#be3d24");
      const faded = fadeFigure(pawnFigureGeometry(id, "#be3d24"));
      const [before, after] = [plain, faded].map((g) =>
        g.getAttribute("color"),
      );
      const height = faded.getAttribute("position");
      expect(after.itemSize, id).toBe(4);
      let feet = 0;
      for (let corner = 0; corner < after.count; corner++) {
        const strength = after.getW(corner);
        feet = Math.max(feet, strength);
        if (height.getY(corner) >= 0.4) expect(strength, id).toBe(FADED);
        for (const axis of [0, 1, 2])
          expect(after.getComponent(corner, axis)).toBe(
            before.getComponent(corner, axis),
          );
      }
      expect(feet, id).toBeGreaterThan(0.9);
    }
  });

  it("puts a thin, unbroken rim around every figure", () => {
    const margin = 0.014;
    for (const id of PAWNS) {
      const figure = pawnFigureGeometry(id, "#be3d24");
      const hull = rimGeometry(figure, margin);
      const index = hull.getIndex();
      if (!index) throw new Error("Shared corners expected");
      expect(index.count / 3, id).toBe(triangles(figure));
      const [before, after] = [new THREE.Vector3(), new THREE.Vector3()];
      const from = figure.getAttribute("position");
      const to = hull.getAttribute("position");
      let moved = 0;
      for (let corner = 0; corner < index.count; corner++) {
        before.fromBufferAttribute(from, corner);
        after.fromBufferAttribute(to, index.getX(corner));
        const step = before.distanceTo(after);
        expect(step, id).toBeLessThan(margin * 2 + 2e-4);
        if (step > margin / 2) moved += 1;
      }
      expect(moved / index.count, id).toBeGreaterThan(0.95);
    }
  });

  it("paints a large part of every figurine in its player's colour", () => {
    const owner = new THREE.Color("#8151b5");
    for (const id of PAWNS) {
      const pawn = pawnGeometry(id, "#8151b5");
      const position = pawn.getAttribute("position");
      const color = pawn.getAttribute("color");
      const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
      const seen = new THREE.Color();
      let own = 0;
      let total = 0;
      for (let vertex = 0; vertex < position.count; vertex += 3) {
        a.fromBufferAttribute(position, vertex);
        b.fromBufferAttribute(position, vertex + 1);
        c.fromBufferAttribute(position, vertex + 2);
        const area = b.sub(a).cross(c.sub(a)).length();
        seen.fromBufferAttribute(color, vertex);
        const hue = seen.getHSL({ h: 0, s: 0, l: 0 }).h;
        total += area;
        if (Math.abs(hue - owner.getHSL({ h: 0, s: 0, l: 0 }).h) < 0.03)
          own += area;
      }
      expect(own / total, id).toBeGreaterThan(0.35);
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
