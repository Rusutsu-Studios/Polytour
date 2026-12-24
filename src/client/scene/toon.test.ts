import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SHADES, STEPS, SUN, sunlight } from "./toon.js";

const SUN_FROM = new THREE.Vector3(...SUN.position).normalize();
const facing = (x: number, y: number, z: number) =>
  new THREE.Vector3(x, y, z).normalize().dot(SUN_FROM);

describe("the shades of the toys", () => {
  it("are three flat ones, each lighter than the one before", () => {
    const seen = new Map<number, number>();
    let last = 0;
    for (let turn = -1; turn <= 1; turn += 0.001) {
      const light = sunlight(turn);
      expect(light).toBeGreaterThanOrEqual(last);
      last = light;
      seen.set(light, (seen.get(light) ?? 0) + 1);
    }
    const flat = [...seen].filter(([, count]) => count > 50);
    expect(flat.map(([light]) => light)).toEqual(
      STEPS.map((step) => step.light),
    );
    const steps = flat.reduce((sum, [, count]) => sum + count, 0);
    expect(steps / 2000).toBeGreaterThan(0.9);
  });

  it("keep the lightest one for roofs, however the board is turned", () => {
    expect(sunlight(facing(0, 1, 0))).toBe(1);
    const walls = Array.from({ length: 72 }, (_, step) => {
      const turn = (step * Math.PI) / 36;
      return sunlight(facing(Math.sin(turn), 0, Math.cos(turn)));
    });
    expect(Math.max(...walls)).toBe(0.7);
    expect(Math.min(...walls)).toBe(0);
  });

  it("tell apart the two walls of a building that face the viewer", () => {
    expect(sunlight(facing(0, 0, 1))).toBe(0.7);
    expect(sunlight(facing(1, 0, 0))).toBe(0);
  });

  it("reach the board's materials and the drawn cards alike", () => {
    const { data, width, height } = SHADES.image;
    if (!data) throw new Error("Shades expected");
    expect(height).toBe(1);
    // As the graphics card reads it: between the middles of two texels.
    const read = (turn: number) => {
      const at = ((turn + 1) / 2) * width - 0.5;
      const left = THREE.MathUtils.clamp(Math.floor(at), 0, width - 1);
      const right = Math.min(left + 1, width - 1);
      return (
        THREE.MathUtils.lerp(data[left], data[right], Math.max(0, at - left)) /
        255
      );
    };
    for (let turn = -1; turn <= 1; turn += 0.01)
      expect(Math.abs(read(turn) - sunlight(turn))).toBeLessThan(0.08);
    for (const wall of [facing(0, 1, 0), facing(0, 0, 1), facing(1, 0, 0)])
      expect(read(wall)).toBeCloseTo(sunlight(wall), 2);
  });
});
