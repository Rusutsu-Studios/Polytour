import { describe, expect, it } from "vitest";
import { BOARD, getBoard, SEATS } from "../../shared/board/index.js";
import {
  CAMERA_OFFSET,
  LAWN_HALF,
  LAWN_TOP,
  LOT_TOP,
  screenPoint,
  tilePoint,
  tileSide,
  tileSize,
  type Vec2,
} from "./board-layout.js";
import { pawnSpot } from "./pawn-places.js";
import {
  AVENUE_HALF_WIDTH,
  AVENUE_START,
  blossoms,
  CAROUSEL,
  cornerDirection,
  DICE_REST,
  DIE_WIDTH,
  FERRIS_WHEEL,
  FLOWER_BEDS,
  FLOWER_HEIGHT,
  FOUNTAINS,
  HELIPAD,
  LANE_OFFSET,
  PLAZA_RADIUS,
  PLOT_DEPTH,
  PLOT_WIDTH,
  POND,
  RING_HALF_WIDTH,
  RING_RADIUS,
  TOWN_HALF,
  TOWN_MAX_HEIGHT,
  type TOWN_PLOTS,
  TOWN_SCALE,
  TOWN_TREES,
  TREE_RADIUS,
  TURNING_CIRCLE,
  TURNING_CIRCLE_PAVED,
  townCircuit,
  townPlots,
} from "./town-layout.js";

// A die at rest sits square to the world axes; a small margin covers its
// rounded edges and shadow.
const DIE_HALF = 0.4;

type Box = {
  center: Vec2;
  halfX: number;
  halfZ: number;
  height: number;
  name: string;
};

function plotBox(plot: (typeof TOWN_PLOTS)[number]): Box {
  // Lots on sides 1 and 3 run along z, so their plots turn with them.
  const alongX = plot.side % 2 === 0;
  const halfAlong = PLOT_WIDTH / 2 + 0.02;
  const halfDepth = PLOT_DEPTH / 2 + 0.02;
  return {
    center: plot.position,
    halfX: alongX ? halfAlong : halfDepth,
    halfZ: alongX ? halfDepth : halfAlong,
    height: TOWN_MAX_HEIGHT,
    name: `plot ${plot.tile}`,
  };
}

function squareBox(
  center: Vec2,
  radius: number,
  height: number,
  name: string,
): Box {
  return { center, halfX: radius, halfZ: radius, height, name };
}

function flowerBox(bed: (typeof FLOWER_BEDS)[number]): Box {
  const alongX = Math.abs(Math.cos(bed.rotation)) > 0.5;
  const [along, across] = bed.size;
  return {
    center: bed.position,
    halfX: alongX ? along : across,
    halfZ: alongX ? across : along,
    height: FLOWER_HEIGHT,
    name: "flower bed",
  };
}

const FEATURES = {
  "ferris wheel": FERRIS_WHEEL,
  carousel: CAROUSEL,
  pond: POND,
  helipad: HELIPAD,
};

function envelopes(plots: typeof TOWN_PLOTS): readonly Box[] {
  return [
    ...plots.map(plotBox),
    ...TOWN_TREES.map((tree) =>
      squareBox(tree.position, TREE_RADIUS, tree.height, "tree"),
    ),
    ...Object.entries(FEATURES).map(([name, feature]) =>
      squareBox(feature.position, feature.radius, feature.height, name),
    ),
    ...FLOWER_BEDS.map(flowerBox),
    ...FOUNTAINS.map((fountain) =>
      squareBox(
        fountain.position,
        fountain.radius,
        fountain.height,
        "fountain",
      ),
    ),
  ];
}

/** The scene draws the town larger than its own units, around the middle. */
function drawn(box: Box): Box {
  return {
    ...box,
    center: [box.center[0] * TOWN_SCALE, box.center[1] * TOWN_SCALE],
    halfX: box.halfX * TOWN_SCALE,
    halfZ: box.halfZ * TOWN_SCALE,
    height: box.height * TOWN_SCALE,
  };
}

function corners(box: Box) {
  const points: [number, number, number][] = [];
  for (const dx of [-1, 1])
    for (const dz of [-1, 1])
      for (const y of [LAWN_TOP, LAWN_TOP + box.height])
        points.push([
          box.center[0] + dx * box.halfX,
          y,
          box.center[1] + dz * box.halfZ,
        ]);
  return points;
}

/** Larger means nearer the camera. */
function nearness([x, y, z]: readonly [number, number, number]) {
  return x * CAMERA_OFFSET[0] + y * CAMERA_OFFSET[1] + z * CAMERA_OFFSET[2];
}

function hull(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Vec2, a: Vec2, b: Vec2) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec2[] = [];
  for (const point of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0
    )
      lower.pop();
    lower.push(point);
  }
  const upper: Vec2[] = [];
  for (const point of [...sorted].reverse()) {
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0
    )
      upper.pop();
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function inside(polygon: readonly Vec2[], [x, y]: Vec2) {
  for (let index = 0; index < polygon.length; index++) {
    const [ax, ay] = polygon[index];
    const [bx, by] = polygon[(index + 1) % polygon.length];
    if ((bx - ax) * (y - ay) - (by - ay) * (x - ax) < 1e-9) return false;
  }
  return true;
}

/** A box or point as the camera sees it, projected once. */
type Seen = { name: string; nearness: number };
type Silhouette = Seen & { outline: Vec2[] };
type Spot = Seen & { screen: Vec2 };

function silhouette(box: Box): Silhouette {
  return {
    name: box.name,
    nearness: nearness([
      box.center[0],
      LAWN_TOP + box.height / 2,
      box.center[1],
    ]),
    outline: hull(corners(box).map(([x, y, z]) => screenPoint(x, y, z))),
  };
}

/**
 * Conservative: a point inside the box's screen silhouette counts as hidden
 * as soon as it lies farther from the camera than the middle of the box.
 */
function hides(box: Silhouette, point: Spot) {
  return point.nearness < box.nearness && inside(box.outline, point.screen);
}

function protectedPoints(): Spot[] {
  const points: { at: [number, number, number]; name: string }[] = [];
  for (const tile of BOARD) {
    for (const { length: count } of SEATS.map((seat) => SEATS.slice(seat)))
      for (let place = 0; place < count; place++) {
        const [x, z] = pawnSpot(tile.index, { place, count });
        points.push({
          at: [x, LOT_TOP, z],
          name: `pawn ${place} of ${count} on ${tile.index}`,
        });
      }
    // The whole printed lot: buildings, name, price and pavement.
    const [along, depth] = tileSize(tile.index);
    for (let i = -2; i <= 2; i++)
      for (let j = -3; j <= 3; j++) {
        const [x, z] = tilePoint(
          tile.index,
          (i / 2) * (along / 2 - 0.04),
          (j / 3) * (depth / 2 - 0.04),
        );
        points.push({ at: [x, LOT_TOP, z], name: `lot ${tile.index}` });
      }
  }
  for (const [index, [dx, dz]] of DICE_REST.entries())
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++)
        points.push({
          at: [dx + (i / 4) * DIE_HALF, LAWN_TOP, dz + (j / 4) * DIE_HALF],
          name: `die ${index}`,
        });
  return points.map(({ at, name }) => ({
    name,
    nearness: nearness(at),
    screen: screenPoint(...at),
  }));
}

// The points depend only on tile positions, which both layouts share.
const PROTECTED_POINTS = protectedPoints();

function overlap(a: Box, b: Box) {
  return (
    Math.abs(a.center[0] - b.center[0]) < a.halfX + b.halfX &&
    Math.abs(a.center[1] - b.center[1]) < a.halfZ + b.halfZ
  );
}

/** Distance from a point to the nearest avenue axis, and along it. */
function avenueDistance([x, z]: Vec2) {
  let best = { across: Number.POSITIVE_INFINITY, along: 0 };
  for (let corner = 0; corner < 4; corner++) {
    const [cx, cz] = cornerDirection(corner);
    const along = x * cx + z * cz;
    const across = Math.abs(x * cz - z * cx);
    if (along > 0 && across < best.across) best = { across, along };
  }
  return best;
}

function onAvenue(box: Box) {
  for (const dx of [-1, 0, 1])
    for (const dz of [-1, 0, 1]) {
      const point: Vec2 = [
        box.center[0] + dx * box.halfX,
        box.center[1] + dz * box.halfZ,
      ];
      const { across, along } = avenueDistance(point);
      if (
        across < AVENUE_HALF_WIDTH &&
        along < TURNING_CIRCLE + TURNING_CIRCLE_PAVED
      )
        return true;
    }
  return false;
}

describe.each(["country", "legacy"] as const)("%s town layout", (rule) => {
  const board = getBoard(rule);
  const plots = townPlots(rule);
  const boxes = envelopes(plots);
  it("gives every city and resort one plot facing its own side", () => {
    const owned = board.filter(
      (tile) => tile.kind === "city" || tile.kind === "resort",
    );
    expect(plots.map((plot) => plot.tile)).toEqual(
      owned.map((tile) => tile.index),
    );
    for (let side = 0; side < 4; side++) {
      const sidePlots = plots.filter((plot) => plot.side === side);
      expect(sidePlots).toHaveLength(
        owned.filter((tile) => tileSide(tile.index) === side).length,
      );
      for (const plot of sidePlots) {
        expect(tileSide(plot.tile)).toBe(side);
        expect(plot.position.every(Number.isFinite)).toBe(true);
      }
      // Plots follow the lots' play order across the screen.
      const lots = sidePlots.map((plot) => {
        const [x, z] = tilePoint(plot.tile, 0, 0);
        return screenPoint(x, LOT_TOP, z)[0];
      });
      const screen = sidePlots.map(
        (plot) => screenPoint(plot.position[0], LAWN_TOP, plot.position[1])[0],
      );
      const direction = Math.sign(lots[lots.length - 1] - lots[0]);
      for (let index = 1; index < sidePlots.length; index++)
        expect(Math.sign(screen[index] - screen[index - 1])).toBe(direction);
    }
  });

  it("keeps plots, trees and attractions apart, on the lawn, off the roads", () => {
    const solids = boxes.filter((box) => box.name !== "plot tree");
    for (const [index, box] of solids.entries()) {
      for (const [x, z] of [
        [box.center[0] - box.halfX, box.center[1] - box.halfZ],
        [box.center[0] + box.halfX, box.center[1] + box.halfZ],
      ])
        expect(Math.max(Math.abs(x), Math.abs(z)), box.name).toBeLessThan(
          TOWN_HALF,
        );
      if (box.name !== "fountain") {
        expect(onAvenue(box), box.name).toBe(false);
        const nearest = Math.hypot(
          Math.max(0, Math.abs(box.center[0]) - box.halfX),
          Math.max(0, Math.abs(box.center[1]) - box.halfZ),
        );
        expect(nearest, box.name).toBeGreaterThan(AVENUE_START);
      }
      for (const other of solids.slice(index + 1))
        expect(overlap(box, other), `${box.name} / ${other.name}`).toBe(false);
    }
  });

  it("fits the drawn town on the lawn, under the top of the dice", () => {
    expect(TOWN_HALF * TOWN_SCALE).toBeLessThan(LAWN_HALF);
    expect(TOWN_MAX_HEIGHT * TOWN_SCALE).toBeLessThan(DIE_WIDTH);
  });

  it("never hides a pawn, a lot or the dice", () => {
    // About 200,000 box/point pairs: one expect per pair took over a second,
    // so collect every hidden pair and assert once.
    const hidden: string[] = [];
    for (const box of boxes.map((box) => silhouette(drawn(box))))
      for (const point of PROTECTED_POINTS)
        if (hides(box, point)) hidden.push(`${box.name} hides ${point.name}`);
    expect(hidden).toEqual([]);
  });

  it("drives the cars on a closed circuit of paved roads", () => {
    const circuit = townCircuit();
    expect(circuit.length).toBeGreaterThan(500);
    for (const [index, [x, z]] of circuit.entries()) {
      const [nx, nz] = circuit[(index + 1) % circuit.length];
      expect(Math.hypot(nx - x, nz - z)).toBeCloseTo(0.02, 2);
      const radius = Math.hypot(x, z);
      expect(radius).toBeGreaterThan(PLAZA_RADIUS + 0.05);
      const onRing = Math.abs(radius - RING_RADIUS) < RING_HALF_WIDTH;
      const { across, along } = avenueDistance([x, z]);
      const onAvenueLane =
        across <= LANE_OFFSET + 0.02 && along <= TURNING_CIRCLE;
      const onTurningCircle =
        Math.hypot(along - TURNING_CIRCLE, across) < TURNING_CIRCLE_PAVED;
      expect(onRing || onAvenueLane || onTurningCircle, `${x}, ${z}`).toBe(
        true,
      );
    }
  });
});

describe("flower beds", () => {
  it("keep every blossom on their leaves", () => {
    for (const bed of FLOWER_BEDS) {
      const { center, halfX, halfZ } = flowerBox(bed);
      const flowers = blossoms(bed);
      expect(flowers.length).toBeGreaterThan(5);
      for (const [x, z] of flowers)
        expect(
          Math.hypot((x - center[0]) / halfX, (z - center[1]) / halfZ),
        ).toBeLessThan(1);
    }
  });
});
