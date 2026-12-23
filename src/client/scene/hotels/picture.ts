import * as THREE from "three";
import { CAMERA_OFFSET, type Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { PLINTH_TOP } from "./plinth.js";

// Draws a model into plain pixels, without a canvas or WebGL: the city card, the
// tests and the contact sheets of tools/hotels all look at the same picture.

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

// The lights of BoardScene. They turn with the viewer, because on the board it
// is the building that turns: every side of the board has the same sun.
const linear = (color: string, intensity: number) =>
  new THREE.Color(color).multiplyScalar(intensity / Math.PI);
const AMBIENT = linear("#ffffff", 0.85);
const SKY = linear("#fbf8f4", 1.05);
const GROUND = linear("#a9a48c", 1.05);
const SKY_FROM = new THREE.Vector3(10, 7, 3).normalize();
const SUN = linear("#fff4dc", 1.45);
const SUN_FROM = new THREE.Vector3(-6, 11, 4).normalize();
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

/** One corner of a triangle on screen: x, y, nearness and lit colour. */
type Corner = [number, number, number, number, number, number];

export function drawModel(
  model: Model,
  ownerColor: string,
  { direction, scale, width, height }: View,
): Picture {
  const toward = new THREE.Vector3(...direction).normalize();
  const right = new THREE.Vector3().crossVectors(UP, toward).normalize();
  const up = new THREE.Vector3().crossVectors(toward, right);
  const turn =
    Math.atan2(toward.x, toward.z) -
    Math.atan2(CAMERA_OFFSET[0], CAMERA_OFFSET[2]);
  const sky = SKY_FROM.clone().applyAxisAngle(UP, turn);
  const sun = SUN_FROM.clone().applyAxisAngle(UP, turn);
  const middle = width / 2;
  const ground = height - FRAME.ground * scale;

  const size = width * height;
  const near = new Float32Array(size).fill(Number.NEGATIVE_INFINITY);
  const back = new Float32Array(size).fill(Number.NEGATIVE_INFINITY);
  const lit = new Float32Array(size * 3);
  const isOwner = new Uint8Array(size);
  const point = new THREE.Vector3();
  const color = new THREE.Color();
  const triangle: [Corner, Corner, Corner] = [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ];

  for (const [geometry, tint, owned] of [
    [model.body, new THREE.Color("#ffffff"), 0],
    [model.trim, new THREE.Color(ownerColor), 1],
  ] as const) {
    const position = geometry.getAttribute("position");
    const normal = geometry.getAttribute("normal");
    const paint = geometry.getAttribute("color");
    for (let first = 0; first + 2 < position.count; first += 3) {
      for (let corner = 0; corner < 3; corner++) {
        const vertex = first + corner;
        const out = triangle[corner];
        point.fromBufferAttribute(position, vertex);
        out[0] = middle + point.dot(right) * scale;
        out[1] = ground - point.dot(up) * scale;
        out[2] = point.dot(toward);
        point.fromBufferAttribute(normal, vertex);
        const day = 0.5 + 0.5 * point.dot(sky);
        const shine = Math.max(0, point.dot(sun));
        color.fromBufferAttribute(paint, vertex).multiply(tint);
        for (const [channel, key] of (["r", "g", "b"] as const).entries())
          out[3 + channel] =
            color[key] *
            (AMBIENT[key] +
              GROUND[key] +
              (SKY[key] - GROUND[key]) * day +
              SUN[key] * shine);
      }
      const [a, b, c] = triangle;
      const area =
        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < EDGE) continue;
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
          const pixel = y * width + x;
          const depth = u * a[2] + v * b[2] + w * c[2];
          if (!facing) {
            back[pixel] = Math.max(back[pixel], depth);
            continue;
          }
          if (depth <= near[pixel]) continue;
          near[pixel] = depth;
          isOwner[pixel] = owned;
          for (let channel = 0; channel < 3; channel++)
            lit[pixel * 3 + channel] =
              u * a[3 + channel] + v * b[3 + channel] + w * c[3 + channel];
        }
    }
  }

  const pixels = new Uint8ClampedArray(size * 4);
  let covered = 0;
  let owner = 0;
  let raisedOwner = 0;
  let holes = 0;
  for (let pixel = 0; pixel < size; pixel++) {
    if (back[pixel] > near[pixel] + 0.002) holes++;
    if (near[pixel] === Number.NEGATIVE_INFINITY) continue;
    covered++;
    if (isOwner[pixel]) {
      owner++;
      const row = Math.floor(pixel / width) + 0.5;
      const y = ((ground - row) / scale) * up.y + near[pixel] * toward.y;
      if (y > PLINTH_TOP + 0.002) raisedOwner++;
    }
    develop(color.fromArray(lit, pixel * 3));
    pixels[pixel * 4] = color.r * 255;
    pixels[pixel * 4 + 1] = color.g * 255;
    pixels[pixel * 4 + 2] = color.b * 255;
    pixels[pixel * 4 + 3] = 255;
  }
  return { width, height, pixels, covered, owner, raisedOwner, holes };
}
