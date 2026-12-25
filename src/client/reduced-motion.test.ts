import { describe, expect, it } from "vitest";

const styles = import.meta.glob<string>("./**/*.css", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("reduced motion", () => {
  // Only Potato PC goes without animations, whatever the device asks: styles
  // follow `data-reduced-motion` and never the raw query.
  it("never reads the device preference from a stylesheet", () => {
    expect(Object.keys(styles).length).toBeGreaterThan(5);
    const raw = Object.entries(styles)
      .filter(([, css]) => css.includes("prefers-reduced-motion"))
      .map(([file]) => file);
    expect(raw).toEqual([]);
    expect(Object.values(styles).join("")).toContain("data-reduced-motion");
  });
});
