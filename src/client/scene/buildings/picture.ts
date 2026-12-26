import * as THREE from "three";
import { CAMERA_OFFSET, type Vec3 } from "../board-layout.js";
import { BRIGHTEST, CURVE, REFLECTIONS, ROUND } from "../pawns/lacquer.js";
import { metalFor } from "../pawns/paint.js";
import { AMBIENT, SUN, sunlight } from "../toon.js";
import type { Building } from "./buildings.js";
import { CALM, METAL_SHARES, metalColor, paint } from "./paint.js";

// Draws a model into plain pixels, without a canvas or WebGL: the city cards, the
// tests and the contact sheets of tools/buildings all look at the same picture. It
// uses the light and the finish of the board, so both stay alike.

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
};

/**
 * The room a picture needs around the middle of a lot, in units on screen: any
 * building inside HOTEL_LIMITS fits, with the same scale and ground line.
 */
export const FRAME = { width: 1.08, height: 1.12, ground: 0.32 } as const;

/** A view of a whole building from one direction. */
export function buildingView(direction: Vec3, scale: number): View {
  return {
    direction,
    scale,
    width: Math.ceil(FRAME.width * scale),
    height: Math.ceil(FRAME.height * scale),
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const EDGE = 1e-6;

/** The renderer's neutral tone mapping, then sRGB. */
export function develop(color: THREE.Color) {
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

/** The three axes of a view: to its right, up, and toward the viewer. */
export function axes(direction: Vec3) {
  const toward = new THREE.Vector3(...direction).normalize();
  const right = new THREE.Vector3().crossVectors(UP, toward).normalize();
  return { toward, right, up: new THREE.Vector3().crossVectors(toward, right) };
}

/** Which triangle each pixel of a view shows. */
export type Seen = {
  /** The first of the three corners of that triangle in the list, or -1. */
  readonly first: Int32Array;
  /** Shares of its second and third corner there. */
  readonly second: Float32Array;
  readonly third: Float32Array;
  /** How many pixels look into the back of a face: a hole in the shape. */
  readonly holes: number;
};

type Mesh = {
  readonly position: ArrayLike<number>;
  /** Without it, every three points make a triangle. */
  readonly index?: ArrayLike<number>;
};

/**
 * Finds the triangle each pixel shows. Only a building being judged needs its holes
 * `counted`: a picture leaves the faces turned away alone.
 */
export function look(
  { position, index }: Mesh,
  { direction, scale, width, height }: View,
  counted = true,
): Seen {
  const { toward, right, up } = axes(direction);
  const size = width * height;
  const near = new Float32Array(size).fill(Number.NEGATIVE_INFINITY);
  const back = counted
    ? new Float32Array(size).fill(Number.NEGATIVE_INFINITY)
    : null;
  const first = new Int32Array(size).fill(-1);
  const second = new Float32Array(size);
  const third = new Float32Array(size);
  const middle = width / 2;
  const ground = height - FRAME.ground * scale;
  // Every point on screen: x, y, nearness.
  const points = new Float32Array(position.length);
  const point = new THREE.Vector3();
  for (let at = 0; at < position.length; at += 3) {
    point.set(position[at], position[at + 1], position[at + 2]);
    points[at] = middle + point.dot(right) * scale;
    points[at + 1] = ground - point.dot(up) * scale;
    points[at + 2] = point.dot(toward);
  }
  const corners = index?.length ?? position.length / 3;
  for (let corner = 0; corner + 2 < corners; corner += 3) {
    const a = (index ? index[corner] : corner) * 3;
    const b = (index ? index[corner + 1] : corner + 1) * 3;
    const c = (index ? index[corner + 2] : corner + 2) * 3;
    const [ax, ay, az] = [points[a], points[a + 1], points[a + 2]];
    const [bx, by, bz] = [points[b], points[b + 1], points[b + 2]];
    const [cx, cy, cz] = [points[c], points[c + 1], points[c + 2]];
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < EDGE) continue;
    // Rows run down the screen, so a face turned to the viewer is clockwise.
    const facing = area < 0;
    if (!facing && !back) continue;
    const top = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const bottom = Math.min(height, Math.ceil(Math.max(ay, by, cy)));
    for (let y = top; y < bottom; y++) {
      const py = y + 0.5;
      // Most of the box around a thin triangle lies outside it. Only the part of the
      // row between two sides is looked at, a little wide: the test below is exact.
      let least = Number.POSITIVE_INFINITY;
      let most = Number.NEGATIVE_INFINITY;
      for (let side = 0; side < 3; side++) {
        const from = side === 0 ? a : side === 1 ? b : c;
        const to = side === 0 ? b : side === 1 ? c : a;
        const start = points[from + 1];
        const rise = points[to + 1] - start;
        const share = rise === 0 ? 0 : (py - start) / rise;
        if (share < 0 || share > 1 || (rise === 0 && py !== start)) continue;
        const cross = points[from] + share * (points[to] - points[from]);
        least = Math.min(least, cross);
        most = Math.max(most, cross);
      }
      const left = Math.max(0, Math.floor(least - 0.5));
      const stop = Math.min(width, Math.ceil(most + 0.5));
      for (let x = left; x < stop; x++) {
        const px = x + 0.5;
        const v = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / area;
        const w = ((ax - px) * (by - py) - (ay - py) * (bx - px)) / area;
        const u = 1 - v - w;
        if (u < 0 || v < 0 || w < 0) continue;
        const pixel = y * width + x;
        const depth = u * az + v * bz + w * cz;
        if (!facing) {
          if (back && depth > back[pixel]) back[pixel] = depth;
          continue;
        }
        if (depth <= near[pixel]) continue;
        near[pixel] = depth;
        first[pixel] = corner;
        second[pixel] = v;
        third[pixel] = w;
      }
    }
  }
  let holes = 0;
  if (back)
    for (let pixel = 0; pixel < size; pixel++)
      if (back[pixel] > near[pixel] + 0.002) holes++;
  return { first, second, third, holes };
}

/** Colours every pixel a model covers; `shade` is given the corners it lies between. */
function colored(
  mesh: Mesh,
  view: View,
  shade: (
    out: THREE.Color,
    /** The three corners, then their shares. */
    a: number,
    b: number,
    c: number,
    u: number,
    v: number,
    w: number,
    first: number,
  ) => void,
): Picture {
  const { width, height } = view;
  const { first, second, third } = look(mesh, view, false);
  const pixels = new Uint8ClampedArray(width * height * 4);
  const color = new THREE.Color();
  const { index } = mesh;
  for (let pixel = 0; pixel < first.length; pixel++) {
    const at = first[pixel];
    if (at < 0) continue;
    const [v, w] = [second[pixel], third[pixel]];
    shade(
      color,
      index ? index[at] : at,
      index ? index[at + 1] : at + 1,
      index ? index[at + 2] : at + 2,
      1 - v - w,
      v,
      w,
      at,
    );
    develop(color);
    pixels[pixel * 4] = color.r * 255;
    pixels[pixel * 4 + 1] = color.g * 255;
    pixels[pixel * 4 + 2] = color.b * 255;
    pixels[pixel * 4 + 3] = 255;
  }
  return { width, height, pixels };
}

/** The pictures of `reflections.png` as plain light, ready to be read. */
export type Light = {
  readonly width: number;
  readonly height: number;
  readonly rgb: Float32Array;
};

/** Makes it from the pixels of that file: RGBA, from the top. */
export function readLight(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
): Light {
  const curve = Float32Array.from(
    { length: 256 },
    (_, value) => BRIGHTEST * (value / 255) ** CURVE,
  );
  const rgb = new Float32Array(width * height * 3);
  for (let texel = 0; texel < width * height; texel++)
    for (let channel = 0; channel < 3; channel++)
      rgb[texel * 3 + channel] = curve[pixels[texel * 4 + channel]];
  return { width, height, rgb };
}

/** What each of the four points of `aim` counts for. */
const weights = new Float64Array(4);

/**
 * Finds the four points of the light between which a face reads one of its pictures,
 * `share` strong, and returns where the first one is.
 */
function aim(
  { width, height }: Light,
  picture: number,
  right: number,
  up: number,
  share: number,
) {
  const x =
    ((picture + 0.5 + (right * ROUND) / 2) / REFLECTIONS.length) * width - 0.5;
  const y = (0.5 - (up * ROUND) / 2) * height - 0.5;
  const column = Math.floor(x);
  const row = Math.floor(y);
  const fx = x - column;
  const fy = y - row;
  weights[0] = (1 - fx) * (1 - fy) * share;
  weights[1] = fx * (1 - fy) * share;
  weights[2] = (1 - fx) * fy * share;
  weights[3] = fx * fy * share;
  return (row * width + column) * 3;
}

/** `seen` of lacquer.ts for one channel, on top of the light already there. */
function seen({ width, rgb }: Light, at: number, before: number) {
  const below = at + width * 3;
  const one = Math.fround(before + rgb[at] * weights[0]);
  const two = Math.fround(one + rgb[at + 3] * weights[1]);
  const three = Math.fround(two + rgb[below] * weights[2]);
  return Math.fround(three + rgb[below + 3] * weights[3]);
}

const PAINT = REFLECTIONS.indexOf("paint");
const SHINE = REFLECTIONS.indexOf("shine");

/** A building in its owner's colour, finished like satin.ts does on the board. */
export function drawBuilding(
  building: Building,
  ownerColor: string,
  view: View,
  light: Light,
): Picture {
  const { normal, position, index } = building;
  const { color, look: looks } = paint(building);
  const { right, up } = axes(view.direction);
  const metal = metalFor(ownerColor);
  const [mirror, metals] = [REFLECTIONS.indexOf(metal), metalColor(metal)];
  const owner = new THREE.Color(ownerColor);
  // Each corner's normal as the viewer sees it.
  const facing = new Float32Array(normal.length);
  const turned = new THREE.Vector3();
  for (let at = 0; at < normal.length; at += 3) {
    turned.set(normal[at], normal[at + 1], normal[at + 2]);
    facing[at] = turned.dot(right);
    facing[at + 1] = turned.dot(up);
    facing[at + 2] = Math.sqrt(
      Math.max(0, 1 - facing[at] ** 2 - facing[at + 1] ** 2),
    );
  }
  /** How fast a face turns from one pixel to the next, as `fwidth` tells it. */
  const turns = new Float32Array(index.length / 3).fill(-1);
  const place = (corner: number) => {
    turned.fromArray(position, corner * 3);
    return [
      turned.dot(right) * view.scale,
      turned.dot(up) * view.scale,
    ] as const;
  };
  const turning = (first: number, a: number, b: number, c: number) => {
    const known = turns[first / 3];
    if (known >= 0) return known;
    const [ax, ay] = place(a);
    const [bx, by] = place(b);
    const [cx, cy] = place(c);
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) || EDGE;
    let sum = 0;
    for (let axis = 0; axis < 3; axis++) {
      const from = facing[a * 3 + axis];
      const [p, q] = [facing[b * 3 + axis] - from, facing[c * 3 + axis] - from];
      const across = Math.abs((p * (cy - ay) - q * (by - ay)) / area);
      const down = Math.abs((q * (bx - ax) - p * (cx - ax)) / area);
      sum += (across + down) ** 2;
    }
    turns[first / 3] = Math.sqrt(sum);
    return turns[first / 3];
  };
  const { first, second, third } = look(building, view, false);
  const pixels = new Uint8ClampedArray(view.width * view.height * 4);
  const shown = new THREE.Color();
  // One flat loop over up to a million pixels, on the page's own thread: a list or a
  // closure for each of them took most of the time. What it computes is the finish of
  // satin.ts, with the light of lacquer.ts: a change there is a change here.
  for (let pixel = 0; pixel < first.length; pixel++) {
    const at = first[pixel];
    if (at < 0) continue;
    const v = second[pixel];
    const w = third[pixel];
    const u = 1 - v - w;
    const a = index[at] * 3;
    const b = index[at + 1] * 3;
    const c = index[at + 2] * 3;
    const x = u * facing[a] + v * facing[b] + w * facing[c];
    const y = u * facing[a + 1] + v * facing[b + 1] + w * facing[c + 1];
    const z = u * facing[a + 2] + v * facing[b + 2] + w * facing[c + 2];
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    let red = u * color[a] + v * color[b] + w * color[c];
    let green = u * color[a + 1] + v * color[b + 1] + w * color[c + 1];
    let blue = u * color[a + 2] + v * color[b + 2] + w * color[c + 2];
    // A triangle has one paint: its corners agree on the first two.
    if (looks[a]) {
      red *= owner.r;
      green *= owner.g;
      blue *= owner.b;
    }
    if (looks[a + 1]) {
      const { mirror: polish, paint: matt } = METAL_SHARES;
      let spot = aim(light, mirror, x / length, y / length, polish);
      const sentRed = seen(light, spot, 0);
      const sentGreen = seen(light, spot + 1, 0);
      const sentBlue = seen(light, spot + 2, 0);
      spot = aim(light, PAINT, x / length, y / length, matt);
      red = red * metals.r * seen(light, spot, sentRed);
      green = green * metals.g * seen(light, spot + 1, sentGreen);
      blue = blue * metals.b * seen(light, spot + 2, sentBlue);
    } else {
      let spot = aim(light, PAINT, x / length, y / length, 1);
      red *= seen(light, spot, 0);
      green *= seen(light, spot + 1, 0);
      blue *= seen(light, spot + 2, 0);
      const gloss =
        (u * looks[a + 2] + v * looks[b + 2] + w * looks[c + 2]) /
        (1 + CALM * turning(at, a / 3, b / 3, c / 3));
      spot = aim(light, SHINE, x / length, y / length, gloss);
      red += seen(light, spot, 0);
      green += seen(light, spot + 1, 0);
      blue += seen(light, spot + 2, 0);
    }
    develop(shown.setRGB(red, green, blue));
    pixels[pixel * 4] = shown.r * 255;
    pixels[pixel * 4 + 1] = shown.g * 255;
    pixels[pixel * 4 + 2] = shown.b * 255;
    pixels[pixel * 4 + 3] = 255;
  }
  return { width: view.width, height: view.height, pixels };
}

const lamp = ({ color, intensity }: typeof AMBIENT | typeof SUN) =>
  new THREE.Color(color).multiplyScalar(intensity / Math.PI);
const DAY = lamp(AMBIENT);
const SUNSHINE = lamp(SUN);
// The sun turns with the viewer, because on the board it is the model that turns:
// every side of the board has the same sun.
const SUN_FROM = new THREE.Vector3(...SUN.position).normalize();

/** A plant or a sign of the lots, in the flat shades of toon.ts. */
export function drawScenery(
  geometry: THREE.BufferGeometry,
  view: View,
): Picture {
  const { toward } = axes(view.direction);
  const turn =
    Math.atan2(toward.x, toward.z) -
    Math.atan2(CAMERA_OFFSET[0], CAMERA_OFFSET[2]);
  const sun = SUN_FROM.clone().applyAxisAngle(UP, turn);
  const [position, normal, color] = ["position", "normal", "color"].map(
    (name) => geometry.getAttribute(name).array,
  );
  const mesh = { position, index: geometry.index?.array };
  return colored(mesh, view, (out, a, b, c, u, v, w) => {
    const mix = (list: ArrayLike<number>, axis: number) =>
      u * list[a * 3 + axis] + v * list[b * 3 + axis] + w * list[c * 3 + axis];
    const share = sunlight(
      mix(normal, 0) * sun.x + mix(normal, 1) * sun.y + mix(normal, 2) * sun.z,
    );
    out.setRGB(
      mix(color, 0) * (DAY.r + SUNSHINE.r * share),
      mix(color, 1) * (DAY.g + SUNSHINE.g * share),
      mix(color, 2) * (DAY.b + SUNSHINE.b * share),
    );
  });
}
