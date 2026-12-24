import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BOARD, type CountryId } from "../../shared/board/index.js";
import {
  boardViewRotation,
  DEFAULT_BOARD_ORIENTATION,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import { LAWN_HALF, LAWN_TOP, type Vec2, type Vec3 } from "./board-layout.js";
import { diceTotalSpot } from "./dice-total.js";
import { DICE_REST, DIE_WIDTH, TOTAL_SIZE } from "./town-layout.js";
import { COUNTRY_STOPS, LANDS, mapPoint, ROUTE } from "./world-map.js";

type Box = { left: number; right: number; top: number; bottom: number };

function around([x, y]: Vec2, across: number, down: number): Box {
  return {
    left: x - across / 2,
    right: x + across / 2,
    top: y - down / 2,
    bottom: y + down / 2,
  };
}

/** The resting dice and their total, in pixels. */
function middleOfTheMatch(width: number, height: number) {
  const camera = initializeBoardCamera(new THREE.OrthographicCamera());
  const { unitsPerPixel } = frameBoard(camera, width, height, false, 1);
  const rotation = boardViewRotation(DEFAULT_BOARD_ORIENTATION);
  const pixel = ([x, y, z]: Vec3): Vec2 => {
    const point = new THREE.Vector3(x, y, z)
      .applyQuaternion(rotation)
      .project(camera);
    return [((point.x + 1) / 2) * width, ((1 - point.y) / 2) * height];
  };
  const half = DIE_WIDTH / 2;
  const dice = DICE_REST.map(([x, z]): Box => {
    const y = LAWN_TOP + half;
    const corners = [-half, half].flatMap((dx) =>
      [-half, half].flatMap((dy) =>
        [-half, half].map((dz) => pixel([x + dx, y + dy, z + dz])),
      ),
    );
    return {
      left: Math.min(...corners.map((corner) => corner[0])),
      right: Math.max(...corners.map((corner) => corner[0])),
      top: Math.min(...corners.map((corner) => corner[1])),
      bottom: Math.max(...corners.map((corner) => corner[1])),
    };
  });
  const plate = TOTAL_SIZE / unitsPerPixel;
  const [x, y, z] = diceTotalSpot(DEFAULT_BOARD_ORIENTATION.pitch);
  const score = around(pixel([x, y, z]), plate, plate);
  const stop = (country: CountryId) => {
    const [x, y] = mapPoint(COUNTRY_STOPS[country]);
    // Back from the upright map to the ground it is printed on.
    const right = x * LAWN_HALF;
    const down = y * LAWN_HALF * Math.sqrt(3);
    const size = 0.12 / unitsPerPixel;
    return around(pixel([right + down, LAWN_TOP, down - right]), size, size);
  };
  return { dice, score, stop };
}

function apart(a: Box, b: Box) {
  return (
    a.right <= b.left ||
    b.right <= a.left ||
    a.bottom <= b.top ||
    b.bottom <= a.top
  );
}

const COUNTRIES = [
  ...new Set(
    BOARD.flatMap((tile) => (tile.kind === "city" ? [tile.country] : [])),
  ),
];

describe("travel map in the middle of the board", () => {
  it("routes through every country in the order of the board", () => {
    const visited: Vec2[] = [ROUTE[0][0]];
    for (const [, , to] of ROUTE)
      if (Object.values(COUNTRY_STOPS).includes(to)) visited.push(to);
    expect(visited).toEqual(COUNTRIES.map((country) => COUNTRY_STOPS[country]));
  });

  it("keeps every continent inside the middle square", () => {
    for (const { outline, center } of LANDS) {
      const points = outline.map((point) => mapPoint(point, center));
      points.forEach(([x, y], index) => {
        // The painted coast runs through the middle of each edge.
        const [nextX, nextY] = points[(index + 1) % points.length];
        const reach =
          Math.abs(x + nextX) / 2 + (Math.sqrt(3) * Math.abs(y + nextY)) / 2;
        expect(reach, outline[index].join()).toBeLessThan(1);
      });
    }
  });

  for (const [width, height] of [
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ] as const)
    it(`keeps stops, dice and total apart at ${width}x${height}`, () => {
      const { dice, score, stop } = middleOfTheMatch(width, height);
      const things = [...dice, score];
      for (const country of COUNTRIES) {
        const dot = stop(country);
        for (const thing of things)
          expect(apart(dot, thing), country).toBe(true);
      }
    });
});
