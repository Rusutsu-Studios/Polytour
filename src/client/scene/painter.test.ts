import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAMERA_OFFSET, LOT_TOP } from "./board-layout.js";
import {
  forItsOwnOrder,
  inPaintersOrder,
  onlyWhatShows,
  Painter,
  setSections,
} from "./painter.js";
import type { PainterAnswer, PainterJob } from "./painter-worker.js";

const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";

/** The other thread, in this one: it answers at once. */
const jobs: PainterJob[] = [];
beforeEach(async () => {
  jobs.length = 0;
  type Listener = (event: { data: unknown }) => void;
  let work: Listener = () => expect.fail();
  let answered: Listener = () => expect.fail();
  vi.resetModules();
  vi.stubGlobal("navigator", { userAgent: TELEVISION });
  vi.stubGlobal("self", {
    addEventListener: (_: string, listener: Listener) => {
      work = listener;
    },
    postMessage: (answer: PainterAnswer) => answered({ data: answer }),
  });
  await import("./painter-worker.js");
  vi.stubGlobal(
    "Worker",
    class {
      addEventListener(_: string, listener: Listener) {
        answered = listener;
      }
      postMessage(job: PainterJob) {
        // As it is now: the page adds to it.
        jobs.push(structuredClone(job));
        work({ data: job });
      }
      terminate() {}
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

/** A plate that faces the eye, `near` units before the middle of the board. */
const plate = (near: number) =>
  new THREE.PlaneGeometry()
    .rotateY(Math.PI / 4)
    .translate(near, 0, near)
    .toNonIndexed();
const corners = ({ index }: THREE.BufferGeometry) =>
  Array.from(index?.array ?? []);
/** Two plates in one mesh, the nearest one first. */
function plates() {
  const geometry = new THREE.BufferGeometry();
  const [front, back] = [plate(0.2), plate(0)];
  for (const name of ["position", "normal", "uv"]) {
    const one = front.getAttribute(name);
    geometry.setAttribute(
      name,
      new THREE.Float32BufferAttribute(
        [...one.array, ...back.getAttribute(name).array],
        one.itemSize,
      ),
    );
  }
  return geometry;
}
function boardWith(...meshes: THREE.Object3D[]) {
  const board = new THREE.Group();
  board.add(...meshes);
  return board;
}

describe("the painter of a television", () => {
  it("puts the triangles of what stands on the board in order, once", () => {
    const geometry = plates();
    const painter = new Painter();
    const board = boardWith(new THREE.Mesh(geometry));
    painter.look(board);
    painter.look(board);
    expect(jobs).toHaveLength(1);
    const order = corners(geometry);
    expect(order).toHaveLength(12);
    // The corners from 6 on are those of the plate behind, and each plate keeps four.
    expect(order.slice(0, 6).every((corner) => corner >= 6)).toBe(true);
    expect(order.slice(6).every((corner) => corner < 6)).toBe(true);
    expect(new Set(order).size).toBe(8);
  });

  it("leaves the board as it came when the browser refuses the other thread", () => {
    vi.stubGlobal(
      "Worker",
      class {
        constructor() {
          throw new TypeError("Module scripts are not supported");
        }
      },
    );
    const geometry = plates();
    new Painter().look(boardWith(new THREE.Mesh(geometry)));
    expect(geometry.index).toBeNull();
  });

  it("does not take what each piece has for something of the corners", () => {
    const geometry = plates();
    geometry.setAttribute(
      "trimColor",
      new THREE.InstancedBufferAttribute(new Float32Array(6), 3),
    );
    const mesh = new THREE.InstancedMesh(geometry, undefined, 2);
    new Painter().look(boardWith(mesh));
    // The place, the normal and the picture of each corner.
    expect(jobs.map(({ figures }) => figures.length)).toEqual([3]);
  });

  it("orders each part of a mesh that is painted in several times on its own", () => {
    const geometry = setSections(plates(), [
      { start: 0, count: 0 },
      { start: 0, count: 12 },
    ]);
    new Painter().look(boardWith(new THREE.Mesh(geometry)));
    expect(jobs).toHaveLength(1);
    const ordered = setSections(plates(), []);
    new Painter().look(boardWith(new THREE.Mesh(ordered)));
    // It says that it has its own order.
    expect(jobs).toHaveLength(1);
    expect(ordered.index).toBeNull();
  });

  it("leaves the ground and what is see-through as they are", () => {
    const ground = new THREE.Mesh(plates());
    ground.renderOrder = -5;
    const ghost = new THREE.Mesh(
      plates(),
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    const hidden = new THREE.Mesh(plates());
    hidden.visible = false;
    new Painter().look(boardWith(ground, ghost, hidden));
    expect(jobs).toEqual([]);
  });

  it("orders a building again when it is seen from another side", () => {
    const mesh = new THREE.BatchedMesh(4, 128, 256);
    const box = new THREE.BoxGeometry();
    const other = mesh.addGeometry(new THREE.TorusGeometry(1, 0.2, 3, 4));
    const shape = mesh.addGeometry(box);
    const before = mesh.getGeometryRangeAt(other);
    const untouched = corners(mesh.geometry).slice(0, before?.count);
    const add = (turn: number) =>
      mesh.setMatrixAt(
        mesh.addInstance(shape),
        new THREE.Matrix4().makeRotationY(turn),
      );
    const painter = new Painter();
    const board = boardWith(mesh);
    add(0);
    painter.look(board);
    add(0);
    painter.look(board);
    expect(jobs.map(({ eyes }) => eyes.length)).toEqual([1]);
    add(Math.PI / 2);
    painter.look(board);
    expect(jobs.map(({ eyes }) => eyes.length)).toEqual([1, 2]);
    // The triangles of the box, all of them, in its own place in the batch.
    const range = mesh.getGeometryRangeAt(shape) ?? expect.fail();
    const triangles = (list: number[], from: number) =>
      Array.from({ length: list.length / 3 }, (_, at) =>
        list
          .slice(at * 3, at * 3 + 3)
          .map((corner) => corner - from)
          .join(),
      ).sort();
    expect(
      triangles(
        corners(mesh.geometry).slice(range.start, range.start + range.count),
        range.vertexStart,
      ),
    ).toEqual(triangles(corners(box), 0));
    expect(corners(mesh.geometry).slice(0, before?.count)).toEqual(untouched);
  });

  it("gives a mesh its own order without a copy of its corners", () => {
    const geometry = plates();
    const own = forItsOwnOrder(geometry);
    new Painter().look(boardWith(new THREE.Mesh(own)));
    expect(own.getAttribute("position")).toBe(
      geometry.getAttribute("position"),
    );
    expect(own.index).not.toBeNull();
    expect(geometry.index).toBeNull();
    vi.stubGlobal("navigator", { userAgent: "Chrome/143.0.0.0" });
    expect(forItsOwnOrder(geometry)).toBe(geometry);
  });

  it("paints only what shows of a see-through mesh, from the default side", () => {
    // Three of its six sides turn their back.
    const geometry = new THREE.BoxGeometry();
    const asItCame = corners(geometry);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }),
    );
    Object.assign(mesh, onlyWhatShows(geometry));
    const board = boardWith(mesh);
    const camera = new THREE.OrthographicCamera();
    camera.position.set(...CAMERA_OFFSET);
    camera.lookAt(0, LOT_TOP, 0);
    camera.updateMatrixWorld();
    const paint = () => {
      type Args = Parameters<THREE.Object3D["onBeforeRender"]>;
      const args = [null, null, camera, geometry, null, null];
      mesh.onBeforeRender(...(args as unknown as Args));
      const { start, count } = geometry.drawRange;
      mesh.onAfterRender(...(args as unknown as Args));
      // The same corners make the shadow and the shape: they need them all, once.
      expect(geometry.drawRange).toEqual({ start: 0, count: 36 });
      return corners(geometry).slice(start, start + count);
    };
    // Nothing is left out before the order is known.
    expect(paint()).toEqual(asItCame);
    new Painter().look(board);
    expect(jobs).toHaveLength(1);
    expect(paint()).toHaveLength(18);
    // Somebody turns the board: what was behind can show, and others touch.
    board.rotation.y = 0.1;
    board.updateMatrixWorld(true);
    expect(paint()).toEqual(asItCame);
    vi.stubGlobal("navigator", { userAgent: "Chrome/143.0.0.0" });
    expect(onlyWhatShows(plates())).toEqual({});
  });

  it("puts the pieces of one mesh in order with their colours", () => {
    const pieces = () => {
      const mesh = new THREE.InstancedMesh(undefined, undefined, 3);
      for (const [piece, near] of [2, 0, 1].entries()) {
        mesh.setMatrixAt(
          piece,
          new THREE.Matrix4().makeTranslation(near, 0, 0),
        );
        mesh.setColorAt(piece, new THREE.Color(near, 0, 0));
      }
      const own = new THREE.InstancedBufferAttribute(
        new Float32Array([2, 0, 1]),
        1,
      );
      inPaintersOrder(mesh, own);
      return [0, 1, 2].map((piece) => {
        const matrix = new THREE.Matrix4();
        const color = new THREE.Color();
        mesh.getMatrixAt(piece, matrix);
        mesh.getColorAt(piece, color);
        return [matrix.elements[12], color.r, own.getX(piece)];
      });
    };
    expect(pieces()).toEqual([
      [0, 0, 0],
      [1, 1, 1],
      [2, 2, 2],
    ]);
    // Any other card would only paint more, to hide it again.
    vi.stubGlobal("navigator", { userAgent: "Chrome/143.0.0.0" });
    expect(pieces().map(([near]) => near)).toEqual([2, 0, 1]);
  });
});
