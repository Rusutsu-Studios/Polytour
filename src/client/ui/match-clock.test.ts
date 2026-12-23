import { describe, expect, it } from "vitest";
import { clockText, remainingSeconds } from "./match-clock.js";

const running = { deadline: 100_000, pausedAt: null };

describe("match clock", () => {
  it.each([
    [7200, "2:00:00"],
    [3661, "1:01:01"],
    [3599, "59:59"],
    [60, "1:00"],
    [9, "0:09"],
    [0, "0:00"],
  ])("writes %i seconds as %s", (seconds, text) => {
    expect(clockText(seconds)).toBe(text);
  });

  it("counts whole seconds down to zero", () => {
    expect(remainingSeconds(running, 40_000)).toBe(60);
    expect(remainingSeconds(running, 40_001)).toBe(60);
    expect(remainingSeconds(running, 41_000)).toBe(59);
    expect(remainingSeconds(running, 100_000)).toBe(0);
    expect(remainingSeconds(running, 500_000)).toBe(0);
  });

  it("stays at the moment a pause started", () => {
    const paused = { ...running, pausedAt: 70_000 };
    for (const now of [70_000, 90_000, 500_000])
      expect(remainingSeconds(paused, now)).toBe(30);
  });

  it("shows nothing without a time limit", () => {
    for (const pausedAt of [null, 70_000])
      expect(remainingSeconds({ deadline: null, pausedAt }, 0)).toBeNull();
  });
});
