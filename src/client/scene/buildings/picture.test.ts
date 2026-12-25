import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PLAYER_COLORS } from "../../ui/player-colors.js";
import { REFLECTIONS, ROUND } from "../pawns/lacquer.js";
import { metalFor } from "../pawns/paint.js";
import type { Building } from "./buildings.js";
import { CARD_DIRECTION, DENSITY } from "./card.js";
import type { BuildingName } from "./cities.js";
import { finishes, testBuildings, testLight } from "./fixture.js";
import { SIDES } from "./measure.js";
import { CALM, METAL_SHARES, metalColor, paint } from "./paint.js";
import {
  axes,
  buildingView,
  develop,
  drawBuilding,
  FRAME,
  look,
  type View,
} from "./picture.js";

const buildings = await testBuildings();
const light = await testLight();

/** What one picture of the light shows a face, between its four nearest points. */
function seen(name: string, [x, y]: readonly number[], share: number) {
  const { width, height, rgb } = light;
  const picture = (REFLECTIONS as readonly string[]).indexOf(name);
  const across =
    ((picture + 0.5 + (x * ROUND) / 2) / REFLECTIONS.length) * width - 0.5;
  const down = (0.5 - (y * ROUND) / 2) * height - 0.5;
  const [column, row] = [Math.floor(across), Math.floor(down)];
  const [fx, fy] = [across - column, down - row];
  return [0, 1, 2, 3].map((corner) => {
    const [dx, dy] = [corner & 1, corner >> 1];
    const weight = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * share;
    const from = ((row + dy) * width + column + dx) * 3;
    return [0, 1, 2].map((channel) => rgb[from + channel] * weight);
  });
}

/**
 * `drawBuilding` without its shortcuts: every pixel of the box around a triangle, and
 * a small list for everything a pixel needs. Slow, but one can read it.
 */
function plainly(building: Building, ownerColor: string, view: View) {
  const { position, normal, index } = building;
  const { scale, width, height } = view;
  const { toward, right, up } = axes(view.direction);
  const { color, look: looks } = paint(building);
  const metal = metalFor(ownerColor);
  const [owner, trim] = [new THREE.Color(ownerColor), metalColor(metal)];
  const at = (list: Float32Array, corner: number) =>
    new THREE.Vector3().fromArray(list, corner * 3);
  // Kept as floats, like the lists of the real one.
  const points = Array.from({ length: position.length / 3 }, (_, corner) => {
    const point = at(position, corner);
    return [
      width / 2 + point.dot(right) * scale,
      height - FRAME.ground * scale - point.dot(up) * scale,
      point.dot(toward),
    ].map(Math.fround);
  });
  const facing = points.map((_, corner) => {
    const [x, y] = [right, up].map((axis) =>
      Math.fround(at(normal, corner).dot(axis)),
    );
    return [x, y, Math.fround(Math.sqrt(Math.max(0, 1 - x ** 2 - y ** 2)))];
  });
  const near = new Float32Array(width * height).fill(Number.NEGATIVE_INFINITY);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let first = 0; first < index.length; first += 3) {
    const corners = [...index.subarray(first, first + 3)];
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = corners.map(
      (corner) => points[corner],
    );
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    // The back of a face shows nothing, nor does one seen from its edge.
    if (area > -1e-6) continue;
    /** How fast the face turns, over the pixels of one unit. */
    const [flat, side, rise] = corners.map((corner) => [
      at(position, corner).dot(right) * scale,
      at(position, corner).dot(up) * scale,
    ]);
    const [qx, qy, px, py] = [
      side[0] - flat[0],
      side[1] - flat[1],
      rise[0] - flat[0],
      rise[1] - flat[1],
    ];
    const turning = Math.sqrt(
      [0, 1, 2].reduce((sum, axis) => {
        const [from, p, q] = corners.map((corner) => facing[corner][axis]);
        const turned = qx * py - qy * px || 1e-6;
        const across = Math.abs(((p - from) * py - (q - from) * qy) / turned);
        const down = Math.abs(((q - from) * qx - (p - from) * px) / turned);
        return sum + (across + down) ** 2;
      }, 0),
    );
    for (
      let y = Math.max(0, Math.floor(Math.min(ay, by, cy)));
      y < height;
      y++
    ) {
      if (y >= Math.max(ay, by, cy)) break;
      for (
        let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        x < width;
        x++
      ) {
        if (x >= Math.max(ax, bx, cx)) break;
        const [mx, my] = [x + 0.5, y + 0.5];
        const v = ((cx - mx) * (ay - my) - (cy - my) * (ax - mx)) / area;
        const w = ((ax - mx) * (by - my) - (ay - my) * (bx - mx)) / area;
        const depth = (1 - v - w) * az + v * bz + w * cz;
        const pixel = y * width + x;
        if (1 - v - w < 0 || v < 0 || w < 0 || depth <= near[pixel]) continue;
        near[pixel] = depth;
        const [second, third] = [Math.fround(v), Math.fround(w)];
        const shares = [1 - second - third, second, third];
        const mix = (value: (corner: number) => number) =>
          shares[0] * value(corners[0]) +
          shares[1] * value(corners[1]) +
          shares[2] * value(corners[2]);
        const face = [0, 1, 2].map((axis) =>
          mix((corner) => facing[corner][axis]),
        );
        const length = Math.sqrt(
          face[0] * face[0] + face[1] * face[1] + face[2] * face[2],
        );
        const toLight = face.map((value) => value / (length || 1));
        const shown = new THREE.Color(
          ...([0, 1, 2].map((channel) =>
            mix((corner) => color[corner * 3 + channel]),
          ) as [number, number, number]),
        );
        const [own, metallic] = looks.subarray(corners[0] * 3);
        if (own) shown.multiply(owner);
        if (metallic) shown.multiply(trim);
        const gloss = mix((corner) => looks[corner * 3 + 2]);
        const sum = (parts: number[][], channel: number) =>
          parts.reduce((all, part) => Math.fround(all + part[channel]), 0);
        const flatLight = metallic
          ? [
              ...seen(metal, toLight, METAL_SHARES.mirror),
              ...seen("paint", toLight, METAL_SHARES.paint),
            ]
          : seen("paint", toLight, 1);
        const shine = metallic
          ? []
          : seen("shine", toLight, gloss / (1 + CALM * turning));
        shown.setRGB(
          shown.r * sum(flatLight, 0) + sum(shine, 0),
          shown.g * sum(flatLight, 1) + sum(shine, 1),
          shown.b * sum(flatLight, 2) + sum(shine, 2),
        );
        develop(shown);
        pixels.set(
          [shown.r * 255, shown.g * 255, shown.b * 255, 255],
          pixel * 4,
        );
      }
    }
  }
  return pixels;
}

describe("drawing a building", () => {
  const [RED, , YELLOW] = PLAYER_COLORS;
  /** `finer` as the city cards and tools/buildings/sheet.ts ask for it. */
  const view = (direction: View["direction"], scale: number, finer: number) => {
    const { width, height } = buildingView(direction, scale);
    return {
      direction,
      scale: scale * finer,
      width: width * finer,
      height: height * finer,
    };
  };
  const CASES: [BuildingName, string, string, View][] = [
    // The trims of everybody are gold, those of the yellow player copper.
    ["house-france", "a card", RED, view(CARD_DIRECTION, 60 * DENSITY, 2)],
    ["paris", "a card", YELLOW, view(CARD_DIRECTION, 60 * DENSITY, 2)],
    ["tokyo", "a sheet, real size", RED, view(SIDES["-x"], 63, 4)],
    ["hut", "a sheet, enlarged", YELLOW, view(SIDES["back +x"], 220, 2)],
  ];

  it.each(CASES)("gives %s on %s the colours of the plain way", (...given) => {
    const [name, , owner, from] = given;
    const { pixels } = drawBuilding(buildings[name], owner, from, light);
    const plain = plainly(buildings[name], owner, from);
    const different = pixels.reduce(
      (count, value, at) => count + Number(value !== plain[at]),
      0,
    );
    expect(pixels.some((value) => value > 0)).toBe(true);
    expect(different).toBe(0);
  });

  it("gives each finish the colours of the plain way, in gold and in copper", () => {
    for (const owner of [RED, YELLOW]) {
      const from = view(SIDES["+x"], 100, 1);
      expect(drawBuilding(finishes(), owner, from, light).pixels).toEqual(
        plainly(finishes(), owner, from),
      );
    }
  });

  it("finds the same triangles with or without the holes", () => {
    const from = view(SIDES["+x"], 160, 1);
    const { holes: none, ...drawn } = look(buildings.paris, from, false);
    const { holes: _, ...judged } = look(buildings.paris, from);
    expect(drawn).toEqual(judged);
    expect(none).toBe(0);
    // A wall seen from behind: only a building being judged tells.
    const wall = {
      position: [-0.2, 0, 0, 0.2, 0, 0, 0, 0.4, 0],
      index: [0, 2, 1],
    };
    const front = view([0, 0.0001, 1], 100, 1);
    expect(look(wall, front).holes).toBeGreaterThan(500);
    expect(look(wall, front, false).holes).toBe(0);
  });
});
