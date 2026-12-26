import * as THREE from "three";
import { onTelevision } from "../display.js";
import { CAMERA_OFFSET, LOT_TOP } from "./board-layout.js";
import { PAINT } from "./layers.js";
import type { PainterAnswer, PainterJob } from "./painter-worker.js";
import type { Direction } from "./painters-order.js";

// The graphics card of a television can lose the depth of a picture while it paints it:
// what comes next then covers everything, whatever stands in front. The page is never
// told, so a television paints as a painter does, from the back to the front, and an
// interrupted picture is still right. `standing` in layers.ts gives the order of the
// meshes; here are the pieces of one mesh, then its triangles.
//
// The order is the one of the default side of the board. Whoever turns it still gets the
// right picture from any card that is not interrupted.

/** The camera looks at the middle of the spaces: see `fitBoardCamera`. */
const EYE = new THREE.Vector3(...CAMERA_OFFSET)
  .sub(new THREE.Vector3(0, LOT_TOP, 0))
  .normalize();

/** How near a piece at this place is, from the default side of the board. */
export const nearness = (matrix: ArrayLike<number>, at = 0) =>
  matrix[at + 12] * EYE.x + matrix[at + 13] * EYE.y + matrix[at + 14] * EYE.z;

/** Swaps two groups of `size` figures. */
function swap(
  list: { [at: number]: number },
  size: number,
  one: number,
  other: number,
) {
  for (let at = 0; at < size; at++) {
    const kept = list[one * size + at];
    list[one * size + at] = list[other * size + at];
    list[other * size + at] = kept;
  }
}

/**
 * On a television, puts the pieces of a mesh in order, the nearest one last. `own` is
 * what else each of them has, besides its place and its colour.
 */
export function inPaintersOrder(
  mesh: THREE.InstancedMesh,
  ...own: readonly THREE.InstancedBufferAttribute[]
) {
  if (!onTelevision()) return;
  const { array } = mesh.instanceMatrix;
  const lists = mesh.instanceColor ? [mesh.instanceColor, ...own] : own;
  for (let piece = 1; piece < mesh.count; piece++)
    for (
      let at = piece;
      at > 0 && nearness(array, at * 16) < nearness(array, (at - 1) * 16);
      at--
    ) {
      swap(array, 16, at, at - 1);
      for (const list of lists) swap(list.array, list.itemSize, at, at - 1);
    }
}

/** Corners of a geometry that are painted together, in an order of their own. */
export type Section = { readonly start: number; readonly count: number };
export const sectionsOf = ({
  userData,
  index,
  attributes,
}: THREE.BufferGeometry): readonly Section[] =>
  userData.sections ?? [
    { start: 0, count: (index ?? attributes.position).count },
  ];
/** Says how the triangles of a geometry are painted: none at all when it has its own order. */
export function setSections(
  geometry: THREE.BufferGeometry,
  sections: readonly Section[],
) {
  geometry.userData.sections = sections;
  return geometry;
}

/**
 * The same corners for a mesh whose triangles are put in order, on a television, while
 * another one keeps those of `geometry`. Both have to be disposed of at the same time.
 */
export function forItsOwnOrder(geometry: THREE.BufferGeometry) {
  if (!onTelevision()) return geometry;
  const own = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(geometry.attributes))
    own.setAttribute(name, attribute);
  own.setIndex(geometry.index?.clone() ?? null);
  return own;
}

/** What never shows from the default side: as many corners, from the first one. */
type Hidden = { readonly corners: number; readonly eye: THREE.Vector3 };
const looked = new THREE.Vector3();
const towardsEye = new THREE.Vector3();

/**
 * What a see-through mesh needs, on a television, to paint only the triangles that can
 * show, from the back to the front. Its inside is hidden by the depth alone: a card that
 * lost it paints the seats over the car. The list of its corners is there twice: in that
 * order first, then as it came, for any other side than the default one.
 */
export function onlyWhatShows(geometry: THREE.BufferGeometry) {
  if (!onTelevision()) return {};
  const { index, attributes } = geometry;
  const { count } = index ?? attributes.position;
  const corners = Array.from({ length: count }, (_, at) =>
    index ? index.getX(at) : at,
  );
  geometry.setIndex([...corners, ...corners]);
  geometry.setDrawRange(0, count);
  setSections(geometry, [{ start: 0, count }]);
  geometry.userData.seeThrough = true;
  return {
    onBeforeRender(
      this: THREE.Object3D,
      _renderer: THREE.WebGLRenderer,
      _scene: THREE.Scene,
      camera: THREE.Camera,
    ) {
      const hidden: Hidden | undefined = geometry.userData.hidden;
      if (!hidden) return;
      looked.copy(hidden.eye).transformDirection(this.matrixWorld);
      towardsEye.setFromMatrixColumn(camera.matrixWorld, 2).normalize();
      if (looked.dot(towardsEye) > SAME_SIDE)
        geometry.setDrawRange(hidden.corners, count - hidden.corners);
      else geometry.setDrawRange(count, count);
    },
    onAfterRender: () => geometry.setDrawRange(0, count),
  };
}
/** Two looks that differ by less than a fifth of a degree see the same triangles. */
const SAME_SIDE = Math.cos(0.003);

/** Meshes that stand on the board, or lie on what is printed there, come after this. */
const STANDS = PAINT.prints + 0.01;
/** The corners of two triangles: a print has nothing to put in order. */
const FLAT = 6;
/** From how many sides one mesh is looked at, at most. */
const MOST_EYES = 8;
/** Set in the `userData` of a mesh that never stops turning on itself. */
export const SPINS = { spins: true } as const;

/** Where the eyes are for a mesh that lies like `world` on the board. */
function eyesOf(world: THREE.Matrix4, board: THREE.Matrix4, count = 1) {
  const inside = world.clone().invert().multiply(board);
  return Array.from({ length: count }, (_, side): Direction => {
    const { x, y, z } = EYE.clone()
      .transformDirection(inside)
      .applyAxisAngle(THREE.Object3D.DEFAULT_UP, (side * Math.PI * 2) / count);
    return [x, y, z];
  });
}
/** Two pieces that lie the same way are looked at once. */
const sideOf = (eye: Direction) =>
  eye.map((figure) => Math.round(figure * 100)).join();

/** Triangles that wait for their order, and where it goes. */
type Job = {
  readonly geometry: THREE.BufferGeometry;
  readonly section: Section;
  /** The corners as they came, from the first of them: every order is found from there. */
  readonly corners: Uint32Array | null;
  readonly first: number;
  readonly figures: PainterJob["figures"];
  readonly eyes: Direction[];
};

/**
 * Puts the triangles of what stands on the board in order, on a television. Another
 * thread finds the order, and the mesh is only told afterwards: the picture is the same
 * before and after.
 *
 * A mesh without a list of corners gets one, where those that are alike are the same: the
 * card computes them once, which pays for what the order costs elsewhere.
 */
export class Painter {
  private worker: Worker | null = null;
  private readonly sent: Job[] = [];
  /** What is in order, or will be, by the first corner or the building. */
  private readonly known = new WeakMap<
    THREE.BufferGeometry,
    Map<number, Job>
  >();

  /** Looks for what is new on the board. */
  look(board: THREE.Object3D) {
    board.updateWorldMatrix(true, true);
    board.traverseVisible((mesh) => {
      // The ground is flat, and in order by itself.
      if (!(mesh instanceof THREE.Mesh) || mesh.renderOrder < STANDS) return;
      // What is see-through mixes its triangles: another order can be another picture.
      const { depthWrite, colorWrite } = mesh.material;
      if ((!depthWrite || !colorWrite) && !mesh.geometry.userData.seeThrough)
        return;
      if (mesh instanceof THREE.BatchedMesh) this.lookAtBatch(mesh, board);
      else this.lookAt(mesh, board);
    });
  }

  private lookAt(mesh: THREE.Mesh, board: THREE.Object3D) {
    const { geometry } = mesh;
    if (this.known.has(geometry)) return;
    const eyes: Direction[] = [];
    if (mesh instanceof THREE.InstancedMesh) {
      if (mesh.count === 0) return;
      const world = new THREE.Matrix4();
      for (let piece = 0; piece < Math.min(mesh.count, MOST_EYES); piece++) {
        mesh.getMatrixAt(piece, world);
        world.premultiply(mesh.matrixWorld);
        eyes.push(...eyesOf(world, board.matrixWorld));
      }
    } else
      eyes.push(
        ...eyesOf(
          mesh.matrixWorld,
          board.matrixWorld,
          mesh.userData.spins ? MOST_EYES : 1,
        ),
      );
    const jobs = new Map<number, Job>();
    this.known.set(geometry, jobs);
    for (const section of sectionsOf(geometry))
      if (section.count > FLAT)
        this.ask(jobs, section.start, mesh, section, eyes);
  }

  private lookAtBatch(mesh: THREE.BatchedMesh, board: THREE.Object3D) {
    const jobs = this.known.get(mesh.geometry) ?? new Map<number, Job>();
    this.known.set(mesh.geometry, jobs);
    const world = new THREE.Matrix4();
    for (let piece = 0; piece < mesh.instanceCount; piece++) {
      if (!mesh.getVisibleAt(piece)) continue;
      const id = mesh.getGeometryIdAt(piece);
      const range = mesh.getGeometryRangeAt(id);
      if (!range) continue;
      mesh.getMatrixAt(piece, world).premultiply(mesh.matrixWorld);
      this.ask(jobs, id, mesh, range, eyesOf(world, board.matrixWorld));
    }
  }

  /** Asks for an order, or for another one if it is now looked at from another side. */
  private ask(
    jobs: Map<number, Job>,
    key: number,
    { geometry, material }: THREE.Mesh,
    section: Section,
    eyes: readonly Direction[],
  ) {
    const job = jobs.get(key) ?? jobFor(geometry, section);
    jobs.set(key, job);
    const seen = job.eyes.length;
    for (const eye of eyes)
      if (!job.eyes.some((known) => sideOf(known) === sideOf(eye)))
        job.eyes.push(eye);
    if (job.eyes.length === seen) return;
    this.worker ??= this.hire();
    const message: PainterJob = {
      id: this.sent.push(job) - 1,
      figures: job.figures,
      corners: job.corners,
      eyes: job.eyes,
      doubleSided:
        !Array.isArray(material) && material.side === THREE.DoubleSide,
      seeThrough: Boolean(geometry.userData.seeThrough),
    };
    this.worker?.postMessage(message);
  }

  private hire() {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./painter-worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      // A browser that refuses it: the triangles stay as they came, and the board plays.
      return null;
    }
    worker.addEventListener(
      "message",
      ({ data }: MessageEvent<PainterAnswer>) => {
        const job = this.sent[data.id];
        if (job) arrange(job, data);
      },
    );
    return worker;
  }

  dispose() {
    this.worker?.terminate();
    this.worker = null;
  }
}

/** Copies what the other thread needs to know. */
function jobFor(geometry: THREE.BufferGeometry, section: Section): Job {
  const { index, attributes } = geometry;
  const { start, count } = section;
  let corners: Uint32Array | null = null;
  let [first, last] = [start, start + count - 1];
  if (index) {
    corners = Uint32Array.from({ length: count }, (_, at) =>
      index.getX(start + at),
    );
    first = corners.reduce((least, corner) => Math.min(least, corner));
    last = corners.reduce((most, corner) => Math.max(most, corner));
    corners = corners.map((corner) => corner - first);
  }
  // With a list of corners, only their place matters.
  const { position, ...others } = attributes;
  const alike = Object.values(index ? {} : others).filter(
    (attribute) => !(attribute instanceof THREE.InstancedBufferAttribute),
  );
  const figures = [position, ...alike].map(({ array, itemSize }) => ({
    array: Float32Array.from(
      array.subarray(first * itemSize, (last + 1) * itemSize),
    ),
    itemSize,
  }));
  return { geometry, section, corners, first, figures, eyes: [] };
}

/** Puts the triangles of a section in their order. */
function arrange(
  { geometry, section, first, eyes: [eye] }: Job,
  { corners, hidden }: PainterAnswer,
) {
  if (!geometry.index)
    geometry.setIndex(
      Array.from(
        { length: geometry.getAttribute("position").count },
        (_, corner) => corner,
      ),
    );
  const index = geometry.getIndex();
  if (!index) return;
  for (let at = 0; at < corners.length; at++)
    index.setX(section.start + at, first + corners[at]);
  index.addUpdateRange(section.start, corners.length);
  index.needsUpdate = true;
  if (geometry.userData.seeThrough)
    geometry.userData.hidden = {
      corners: hidden,
      eye: new THREE.Vector3(...eye),
    } satisfies Hidden;
}
