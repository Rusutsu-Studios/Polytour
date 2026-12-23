import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { bake } from "./bake.js";
import { LINE, landmarkLine, lineGeometry, SETBACK, toyLine } from "./ink.js";
import { setBack } from "./Line.js";
import { box, LOT_MODELS, lotModels } from "./models.js";

const block = (width: number, height: number, depth: number, x = 0) =>
  bake([
    { geometry: box(width, height, depth), color: "#fff", position: [x, 0, 0] },
  ]);
/** Size of what a line draws: corners without a face do not count. */
const size = (geometry: THREE.BufferGeometry) =>
  new THREE.Box3()
    .setFromBufferAttribute(
      geometry.toNonIndexed().getAttribute("position") as THREE.BufferAttribute,
    )
    .getSize(new THREE.Vector3())
    .toArray();
const triangles = (geometry: THREE.BufferGeometry) =>
  (geometry.getIndex()?.count ?? 0) / 3;

describe("the drawn line around a toy", () => {
  it("has one width on every side, corners included", () => {
    const line = lineGeometry([block(0.2, 0.3, 0.4)], 0.01);
    for (const [axis, length] of size(line).entries())
      expect(length).toBeCloseTo([0.2, 0.3, 0.4][axis] + 0.02, 5);
  });

  it("never opens at an edge: faces keep sharing their corners", () => {
    const line = lineGeometry([block(0.2, 0.3, 0.4)], 0.01);
    expect(line.getAttribute("position").count).toBe(8);
    expect(triangles(line)).toBe(12);
  });

  it("leaves out panes and poles, which it would drown", () => {
    const wall = block(0.2, 0.2, 0.2);
    const pane = block(0.05, 0.06, 0.004, 0.3);
    const pole = block(0.012, 0.4, 0.012, -0.3);
    expect(triangles(toyLine(wall, pane, pole))).toBe(12);
    expect(size(toyLine(wall, pane, pole))[0]).toBeCloseTo(0.2 + LINE * 2, 5);
  });

  it("stays in sight down to the feet of a landmark", () => {
    const wall = block(0.2, 0.3, 0.2);
    const lowest = (line: THREE.BufferGeometry) => {
      const { array } = line.getAttribute("position");
      return Math.min(...array.filter((_, at) => at % 3 === 1));
    };
    expect(lowest(toyLine(wall))).toBeCloseTo(-0.15 - LINE, 5);
    // A setback along the sight, 35 degrees above the ground, and the print.
    expect(lowest(landmarkLine(wall)) + 0.15).toBeGreaterThan(
      SETBACK / Math.sqrt(3) + 0.004,
    );
  });

  it("goes around every building of the lots", () => {
    const models = lotModels();
    for (const kind of Object.keys(LOT_MODELS) as (keyof typeof models)[]) {
      const { body, trim } = models[kind];
      const line = toyLine(body, trim);
      expect(triangles(line), kind).toBeGreaterThan(0);
      const { array } = line.getAttribute("position");
      expect(array.every(Number.isFinite), kind).toBe(true);
    }
  });

  it("stands behind its toy, by the same distance on every graphics card", () => {
    const shader = { vertexShader: THREE.ShaderLib.basic.vertexShader };
    setBack(shader);
    // The end of the line follows the position three.js worked out itself.
    const [before, after] = shader.vertexShader.split("gl_Position =");
    expect(before).toContain("#include <project_vertex>");
    expect(after).toContain(`${SETBACK}`);
  });
});
