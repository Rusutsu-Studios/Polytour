import { describe, expect, it } from "vitest";
import {
  BRANDED_SIDES,
  type BrandPrint,
  LOGO_PRINT,
  STUDIO_PRINT,
} from "./board-branding.js";
import type { Vec2 } from "./board-layout.js";
import {
  AVENUE_HALF_WIDTH,
  avenuePoint,
  CAROUSEL,
  cornerDirection,
  FERRIS_WHEEL,
  HELIPAD,
  PLOT_DEPTH,
  PLOT_WIDTH,
  POND,
  RING_HALF_WIDTH,
  RING_RADIUS,
  TOWN_HALF,
  TOWN_TREES,
  TREE_RADIUS,
  TURNING_CIRCLE,
  TURNING_CIRCLE_PAVED,
  townPlots,
} from "./town-layout.js";

type Area = { name: string; center: Vec2; halfX: number; halfZ: number };

const PRINTS: readonly (readonly [string, BrandPrint])[] = [
  ["logo", LOGO_PRINT],
  ["studio credit", STUDIO_PRINT],
];

function printArea(name: string, print: BrandPrint): Area {
  const alongX = Math.abs(Math.cos(print.rotation)) > 0.5;
  return {
    name,
    center: print.position,
    halfX: (alongX ? print.length : print.height) / 2,
    halfZ: (alongX ? print.height : print.length) / 2,
  };
}

function overlap(a: Area, b: Area) {
  return (
    Math.abs(a.center[0] - b.center[0]) < a.halfX + b.halfX &&
    Math.abs(a.center[1] - b.center[1]) < a.halfZ + b.halfZ
  );
}

const square = (name: string, center: Vec2, half: number): Area => ({
  name,
  center,
  halfX: half,
  halfZ: half,
});

describe.each(["country", "legacy"] as const)("%s board prints", (rule) => {
  const occupied: Area[] = [
    // Each plot with the pavement of its street around it.
    ...townPlots(rule).map((plot) => {
      const along = PLOT_WIDTH / 2 + 0.09;
      const depth = PLOT_DEPTH / 2 + 0.07;
      const alongX = plot.side % 2 === 0;
      return {
        name: `plot ${plot.tile}`,
        center: plot.position,
        halfX: alongX ? along : depth,
        halfZ: alongX ? depth : along,
      };
    }),
    ...Object.entries({ FERRIS_WHEEL, CAROUSEL, POND, HELIPAD }).map(
      ([name, feature]) => square(name, feature.position, feature.radius),
    ),
    ...TOWN_TREES.map((tree) => square("tree", tree.position, TREE_RADIUS)),
    ...[0, 1, 2, 3].map((corner) =>
      square(
        `turning circle ${corner}`,
        avenuePoint(corner, TURNING_CIRCLE, 0),
        TURNING_CIRCLE_PAVED + 0.05,
      ),
    ),
    square("roundabout", [0, 0], RING_RADIUS + RING_HALF_WIDTH + 0.05),
  ];

  it.each(PRINTS)("keeps the %s on free grass", (name, print) => {
    const area = printArea(name, print);
    expect(Math.abs(area.center[0]) + area.halfX).toBeLessThan(TOWN_HALF);
    expect(Math.abs(area.center[1]) + area.halfZ).toBeLessThan(TOWN_HALF);
    for (const other of occupied)
      expect(overlap(area, other), other.name).toBe(false);
    for (let corner = 0; corner < 4; corner++) {
      const [cx, cz] = cornerDirection(corner);
      for (const dx of [-1, 1])
        for (const dz of [-1, 1]) {
          const x = area.center[0] + dx * area.halfX;
          const z = area.center[1] + dz * area.halfZ;
          if (x * cx + z * cz > 0)
            expect(
              Math.abs(x * cz - z * cx),
              `avenue ${corner}`,
            ).toBeGreaterThan(AVENUE_HALF_WIDTH + 0.05);
        }
    }
  });
});

describe("board prints", () => {
  it("lie on the two sides nearest the camera", () => {
    expect(BRANDED_SIDES).toEqual([0, 3]);
    expect(LOGO_PRINT.position[1]).toBeGreaterThan(2);
    expect(STUDIO_PRINT.position[0]).toBeGreaterThan(2);
  });

  it("keep the studio credit smaller than the logo", () => {
    expect(STUDIO_PRINT.height).toBeLessThan(LOGO_PRINT.height);
    expect(STUDIO_PRINT.length).toBeLessThanOrEqual(LOGO_PRINT.length);
  });
});
