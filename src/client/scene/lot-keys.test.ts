import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BOARD_SIZE } from "../../shared/board/index.js";
import {
  INNER_HALF,
  LOT_FLOOR,
  LOT_TOP,
  tileCenter,
  tilePoint,
} from "./board-layout.js";
import { KEY_DEPTH, lotAt, lotKeys } from "./lot-keys.js";
import { ALONE, passingSpot, pawnSpot } from "./pawn-places.js";

const TILES = Array.from({ length: BOARD_SIZE }, (_, tile) => tile);

describe("the spaces as keys", () => {
  it("finds the space under every point where something stands", () => {
    for (const tile of TILES) {
      expect(lotAt(...tileCenter(tile))).toBe(tile);
      expect(lotAt(...tilePoint(tile, 0.4, 0.8))).toBe(tile);
      expect(lotAt(...tilePoint(tile, -0.4, -0.8))).toBe(tile);
      expect(lotAt(...pawnSpot(tile, ALONE))).toBe(tile);
      expect(lotAt(...pawnSpot(tile, { place: 7, count: 8 }))).toBe(tile);
      expect(lotAt(...passingSpot(tile, true))).toBe(tile);
    }
    expect(lotAt(0, 0)).toBeNull();
    expect(lotAt(INNER_HALF - 0.1, 0)).toBeNull();
    expect(lotAt(40, 0)).toBeNull();
  });

  it("keeps the print of a pressed space over the floor", () => {
    expect(LOT_TOP - KEY_DEPTH).toBeGreaterThan(LOT_FLOOR);
  });

  it("moves the Hotel of a city, and keeps it down when the board is redrawn", () => {
    const board = new THREE.Group();
    const hotels = new THREE.BatchedMesh(3, 6);
    const shape = new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(9, 3),
    );
    const transform = new THREE.Matrix4();
    const place = () => {
      [5, 10].forEach((tile, index) => {
        const [x, z] = tilePoint(tile, 0, 0.6);
        hotels.setMatrixAt(index, transform.makeTranslation(x, LOT_TOP, z));
      });
    };
    // The spare one of the batch stays in the middle of the board.
    const model = hotels.addGeometry(shape);
    for (let index = 0; index < 3; index++) hotels.addInstance(model);
    place();
    board.add(hotels);
    const heights = () =>
      [0, 1, 2].map(
        (index) => hotels.getMatrixAt(index, transform).elements[13],
      );
    const keys = lotKeys(board);
    keys.move(5, -0.1);
    for (const redraw of [() => {}, place]) {
      redraw();
      keys.hold();
      const [pressed, other, spare] = heights();
      expect(pressed).toBeCloseTo(LOT_TOP - 0.1);
      expect(other).toBeCloseTo(LOT_TOP);
      expect(spare).toBe(0);
    }
    keys.release();
    expect(heights()[0]).toBeCloseTo(LOT_TOP);
    keys.hold();
    expect(heights()[0]).toBeCloseTo(LOT_TOP);
  });

  it("moves a space with all it carries, and nothing else", () => {
    const board = new THREE.Group();
    const houses = new THREE.InstancedMesh(undefined, undefined, 3);
    const transform = new THREE.Object3D();
    [3, 4, 3].forEach((tile, index) => {
      const [x, z] = tilePoint(tile, 0.1 * index, 0.6);
      transform.position.set(x, LOT_TOP, z);
      transform.updateMatrix();
      houses.setMatrixAt(index, transform.matrix);
    });
    const layer = new THREE.Group();
    layer.add(houses);
    const print = new THREE.Mesh();
    const [x, z] = tileCenter(3);
    print.position.set(x, LOT_TOP, z);
    // A landmark's own parts follow it: they are not moved twice.
    const part = new THREE.Mesh();
    part.position.set(0.1, 0.4, 0.1);
    print.add(part);
    // Drawn in the board's own frame, it tells which space it stands on.
    const island = new THREE.Group();
    island.userData.lot = 8;
    board.add(layer, print, island);
    const waiting = new THREE.Group();
    const [pawnX, pawnZ] = pawnSpot(3, { place: 1, count: 2 });
    waiting.position.set(pawnX, 0.32, pawnZ);

    const heights = () => {
      const at = (index: number) => {
        houses.getMatrixAt(index, transform.matrix);
        return transform.matrix.elements[13];
      };
      return [at(0), at(1), at(2), print.position.y, waiting.position.y];
    };
    const rest = heights();
    const keys = lotKeys(board, [waiting]);
    keys.move(3, -0.1);
    keys.move(8, -0.05);
    const pressed = heights();
    for (const index of [0, 2, 3, 4])
      expect(pressed[index]).toBeCloseTo(rest[index] - 0.1);
    expect(pressed[1]).toBe(rest[1]);
    expect(part.position.y).toBe(0.4);
    expect(island.position.y).toBeCloseTo(-0.05);

    keys.release();
    expect(heights()).toEqual(rest);
    expect(island.position.y).toBe(0);
  });
});
