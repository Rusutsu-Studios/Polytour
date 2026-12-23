import * as THREE from "three";
import { CAMERA_OFFSET, type Vec3 } from "../board-layout.js";
import { SETBACK } from "../ink.js";
import type { Model } from "../model.js";
import { INK } from "../models.js";
import { AMBIENT, SUN, sunlight } from "../toon.js";
import { PLINTH_TOP } from "./plinth.js";

// Draws a model into plain pixels, without a canvas or WebGL: the city card, the
// tests and the contact sheets of tools/hotels all look at the same picture. It
// uses the lights, the shades and the ink of the board, so both stay alike.

export type View = {
  /** From the model toward the viewer, in the model's own frame. */
  readonly direction: Vec3;
  /** Pixels per world unit. */
  readonly scale: number;
  readonly width: number;
  readonly height: number;
};

export type Picture = {
  readonly width: number;
  readonly height: number;
  /** RGBA, row by row from the top; transparent around the model. */
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
  /** How many pixels the model covers. */
  readonly covered: number;
  /** Of those, how many show the owner's colour. */
  readonly owner: number;
  /** Of those, how many stand above the base all Hotels share. */
  readonly raisedOwner: number;
  /** How many look into the back of a face: a hole in the shape. */
  readonly holes: number;
};

/**
 * The room a picture needs around the middle of a lot, in units on screen: any
 * building inside HOTEL_LIMITS fits, with the same scale and ground line.
 */
export const FRAME = { width: 1.08, height: 1.12, ground: 0.32 } as const;

/** A view of a whole Hotel from one direction. */
export function hotelView(direction: Vec3, scale: number): View {
  return {
    direction,
    scale,
    width: Math.ceil(FRAME.width * scale),
    height: Math.ceil(FRAME.height * scale),
  };
}

const lamp = ({ color, intensity }: typeof AMBIENT | typeof SUN) =>
  new THREE.Color(color).multiplyScalar(intensity / Math.PI);
const DAY = lamp(AMBIENT);
const SUNSHINE = lamp(SUN);
// The sun turns with the viewer, because on the board it is the building that
// turns: every side of the board has the same sun.
const SUN_FROM = new THREE.Vector3(...SUN.position).normalize();
const UP = new THREE.Vector3(0, 1, 0);
const EDGE = 1e-6;

/** The renderer's neutral tone mapping, then sRGB. */
function develop(color: THREE.Color) {
  const low = Math.min(color.r, color.g, color.b);
  const offset = low < 0.08 ? low - 6.25 * low * low : 0.04;
  color.setRGB(color.r - offset, color.g - offset, color.b - offset);
  const peak = Math.max(color.r, color.g, color.b);
  const start = 0.76;
  if (peak >= start) {
    const room = 1 - start;
    const top = 1 - (room * room) / (peak + room - start);
    const fade = 1 - 1 / (0.15 * (peak - top) + 1);
    color.multiplyScalar(top / peak);
    color.setRGB(
      color.r + (top - color.r) * fade,
      color.g + (top - color.g) * fade,
      color.b + (top - color.b) * fade,
    );
  }
  return color.convertLinearToSRGB();
}

/** A corner of a triangle on screen: x, y, nearness, colour, turn to the sun. */
type Corner = [number, number, number, number, number, number, number];
/** The last four figures of a corner, kept for each pixel. */
const PAINT = 4;
type Points = Parameters<THREE.Vector3["fromBufferAttribute"]>[0];
type Fill = (
  pixel: number,
  facing: boolean,
  depth: number,
  u: number,
  v: number,
  w: number,
) => void;

/** `line` is the shape of the model's ink line, if the picture shows one. */
export function drawModel(
  model: Model,
  ownerColor: string,
  { direction, scale, width, height }: View,
  line?: THREE.BufferGeometry,
): Picture {
  const toward = new THREE.Vector3(...direction).normalize();
  const right = new THREE.Vector3().crossVectors(UP, toward).normalize();
  const up = new THREE.Vector3().crossVectors(toward, right);
  const turn =
    Math.atan2(toward.x, toward.z) -
    Math.atan2(CAMERA_OFFSET[0], CAMERA_OFFSET[2]);
  const sun = SUN_FROM.clone().applyAxisAngle(UP, turn);
  const middle = width / 2;
  const ground = height - FRAME.ground * scale;

  const size = width * height;
  const near = new Float32Array(size).fill(Number.NEGATIVE_INFINITY);
  const back = new Float32Array(size).fill(Number.NEGATIVE_INFINITY);
  const paints = new Float32Array(size * PAINT);
  const isOwner = new Uint8Array(size);
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  const triangle: [Corner, Corner, Corner] = [
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0],
  ];
  const place = (position: Points, vertex: number, out: Corner) => {
    point.fromBufferAttribute(position, vertex);
    out[0] = middle + point.dot(right) * scale;
    out[1] = ground - point.dot(up) * scale;
    out[2] = point.dot(toward);
  };
  /** Visits the pixels of the triangle with the weights of its three corners. */
  const fill = (use: Fill) => {
    const [a, b, c] = triangle;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < EDGE) return;
    // Rows run down the screen, so a face turned to the viewer is clockwise.
    const facing = area < 0;
    const left = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const stop = Math.min(width, Math.ceil(Math.max(a[0], b[0], c[0])));
    const top = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const bottom = Math.min(height, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = top; y < bottom; y++)
      for (let x = left; x < stop; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const u =
          ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
        const v =
          ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
        const w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        use(y * width + x, facing, u * a[2] + v * b[2] + w * c[2], u, v, w);
      }
  };

  for (const [geometry, tint, owned] of [
    [model.body, new THREE.Color("#ffffff"), 0],
    [model.trim, new THREE.Color(ownerColor), 1],
  ] as const) {
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const paint = geometry.getAttribute("color");
    for (let first = 0; first + 2 < position.count; first += 3) {
      for (const [corner, out] of triangle.entries()) {
        const vertex = first + corner;
        place(position, vertex, out);
        color.fromBufferAttribute(paint, vertex).multiply(tint).toArray(out, 3);
        out[6] = point.fromBufferAttribute(normal, vertex).dot(sun);
      }
      const [a, b, c] = triangle;
      fill((pixel, facing, depth, u, v, w) => {
        if (!facing) {
          back[pixel] = Math.max(back[pixel], depth);
          return;
        }
        if (depth <= near[pixel]) return;
        near[pixel] = depth;
        isOwner[pixel] = owned;
        for (let part = 0; part < PAINT; part++)
          paints[pixel * PAINT + part] =
            u * a[3 + part] + v * b[3 + part] + w * c[3 + part];
      });
    }
  }

  // The ink shows on the far faces of its shape, wherever the model lies behind.
  const inked = new Uint8Array(size);
  if (line) {
    const position = line.getAttribute("position");
    const index = line.getIndex();
    const corners = index?.count ?? position.count;
    for (let first = 0; first + 2 < corners; first += 3) {
      for (const [corner, out] of triangle.entries())
        place(position, index?.getX(first + corner) ?? first + corner, out);
      fill((pixel, facing, depth) => {
        if (!facing && depth - SETBACK > near[pixel]) inked[pixel] = 1;
      });
    }
  }

  const pixels = new Uint8ClampedArray(size * 4);
  let covered = 0;
  let owner = 0;
  let raisedOwner = 0;
  let holes = 0;
  const show = (pixel: number, { r, g, b }: THREE.Color) => {
    pixels.set([r * 255, g * 255, b * 255, 255], pixel * 4);
  };
  const ink = new THREE.Color(INK).convertLinearToSRGB();
  for (let pixel = 0; pixel < size; pixel++) {
    if (inked[pixel]) show(pixel, ink);
    if (back[pixel] > near[pixel] + 0.002) holes++;
    if (near[pixel] === Number.NEGATIVE_INFINITY) continue;
    covered++;
    if (isOwner[pixel]) {
      owner++;
      const row = Math.floor(pixel / width) + 0.5;
      const y = ((ground - row) / scale) * up.y + near[pixel] * toward.y;
      if (y > PLINTH_TOP + 0.002) raisedOwner++;
    }
    if (inked[pixel]) continue;
    const light = sunlight(paints[pixel * PAINT + 3]);
    color.fromArray(paints, pixel * PAINT);
    color.r *= DAY.r + SUNSHINE.r * light;
    color.g *= DAY.g + SUNSHINE.g * light;
    color.b *= DAY.b + SUNSHINE.b * light;
    show(pixel, develop(color));
  }
  return { width, height, pixels, covered, owner, raisedOwner, holes };
}
