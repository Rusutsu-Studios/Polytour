import { describe, expect, it } from "vitest";
import { diceThrow, flightPoint } from "./dice-throw.js";

const start = { x: -3, y: 1.2, z: 0.5 };
const rest = { x: -0.5, y: 0.6, z: 0.5 };
const at = (share: number, power?: number) => {
  const point = { x: 0, y: 0, z: 0 };
  flightPoint(point, start, rest, diceThrow(power).height, share);
  return point;
};

describe("a throw of the dice", () => {
  it("leaves the hand and lies where dice rest, whatever its power", () => {
    for (const power of [undefined, 1, 40, 100]) {
      expect(at(0, power)).toEqual(start);
      const landed = at(1, power);
      expect(landed.x).toBeCloseTo(rest.x);
      expect(landed.y).toBeCloseTo(rest.y);
      expect(landed.z).toBeCloseTo(rest.z);
    }
  });

  it("goes higher with power, and first touches the board at the same time", () => {
    const heights = (power?: number) =>
      Array.from({ length: 401 }, (_, index) => at(index / 400, power).y);
    const top = (power?: number) => Math.max(...heights(power));
    expect(top(100)).toBeGreaterThan(top(50));
    expect(top(50)).toBeGreaterThan(top());
    const touch = (power?: number) =>
      heights(power).findIndex((y) => y - rest.y < 0.02);
    expect(Math.abs(touch(100) - touch())).toBeLessThanOrEqual(2);
  });

  it("always spins whole turns, so the face it lands on is the one rolled", () => {
    for (let power = 0; power <= 100; power++)
      for (const turns of diceThrow(power).turns)
        expect(Number.isInteger(turns)).toBe(true);
  });

  it("reads any other power as the nearest one", () => {
    expect(diceThrow(-5)).toEqual(diceThrow());
    expect(diceThrow(400)).toEqual(diceThrow(100));
  });
});
