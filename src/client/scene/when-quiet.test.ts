import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { whenQuiet } from "./when-quiet.js";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const handed: number[] = [];
  return {
    handed,
    zoom: whenQuiet(250, (value: number) => handed.push(value)),
  };
}

it("hands on the last value, once, when no other has come for a moment", () => {
  const { handed, zoom } = setup();
  for (let value = 1; value <= 60; value++) {
    zoom.set(value);
    vi.advanceTimersByTime(100);
  }
  expect(handed).toEqual([]);
  vi.advanceTimersByTime(150);
  expect(handed).toEqual([60]);
  zoom.set(61);
  vi.advanceTimersByTime(250);
  expect(handed).toEqual([60, 61]);
});

it("loses nothing to whoever leaves early, and leaves no timer behind", () => {
  const { handed, zoom } = setup();
  zoom.flush();
  expect(handed).toEqual([]);
  zoom.set(1);
  zoom.flush();
  expect(handed).toEqual([1]);
  expect(vi.getTimerCount()).toBe(0);
  zoom.flush();
  expect(handed).toEqual([1]);
});

it("forgets a value that another choice replaced", () => {
  const { handed, zoom } = setup();
  zoom.set(1);
  zoom.drop();
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(1000);
  zoom.flush();
  expect(handed).toEqual([]);
});
