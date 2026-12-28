import { describe, expect, it } from "vitest";
import { trayZoom, tvZoom } from "./stage.js";

describe("the size of a television page", () => {
  it.each([
    [960, 540, 0.75],
    [1280, 720, 1],
    [1920, 1080, 1.5],
    [3840, 2160, 3],
  ])("keeps the same share of a %i by %i screen", (width, height, zoom) => {
    expect(tvZoom(width, height)).toBeCloseTo(zoom);
  });
  it("fits the shorter side of a window that is not 16:9", () => {
    expect(tvZoom(1440, 900)).toBeCloseTo(1.125);
    expect(tvZoom(2560, 1080)).toBeCloseTo(1.5);
  });
  it("leaves the trays the size they have in a normal match", () => {
    // The steps of tokens.css, times what the pieces of a match add.
    expect(trayZoom(1280, 720)).toBe(1);
    expect(trayZoom(1920, 1080)).toBeCloseTo(1.15, 2);
    expect(trayZoom(2560, 1440)).toBeCloseTo(1.333 * 1.15, 2);
    expect(trayZoom(3840, 2160)).toBeCloseTo(2 * 1.15, 2);
  });
  it("shrinks the trays with a small television", () => {
    expect(trayZoom(960, 540)).toBeCloseTo(0.75);
  });
});
