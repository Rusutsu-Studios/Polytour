import * as THREE from "three";
import { bake, type Part } from "../bake.js";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";

// The bungalow of a bought beach. It stands beside the parasol, on either side
// of it, so it keeps to half a lot. It has its own few shapes because models.ts
// imports this file.

export const BUNGALOW_LIMITS = {
  /** Half its width: the parasol begins just beyond. */
  reach: 0.28,
  depth: 0.27,
  top: 0.42,
  triangles: 420,
  /** Smallest part of its picture in the owner's colour. */
  owner: 0.4,
} as const;

const WALL = "#fff0cf";
const WALL_SHADE = "#ecd0a0";
const PLANK = "#d9a866";
const PLANK_SHADE = "#a87443";
const POST = "#8a5a36";
const DOOR = "#7d4c2e";
const GLASS = "#3d6584";
const FRAME = "#fffaf0";
const STRAW = "#f0c869";
const STRAW_SHADE = "#c08f3c";
const FOAM = "#f4fbf3";
const SHALLOW = "#7fe0dc";
const DEEP = "#1fa8bf";

/** The floor of the villa, and the foot of its roof. */
const DECK = 0.092;
const EAVES = 0.218;

/** A block on y = 0 whose top may be narrower or wider than its foot. */
function taper(
  [width, height, depth]: Vec3,
  [topWidth, topDepth] = [width, depth],
) {
  const shape = new THREE.BoxGeometry(1, height, 1)
    .translate(0, height / 2, 0)
    .toNonIndexed();
  const position = shape.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const high = position.getY(vertex) > height / 2;
    position.setX(vertex, position.getX(vertex) * (high ? topWidth : width));
    position.setZ(vertex, position.getZ(vertex) * (high ? topDepth : depth));
  }
  shape.computeVertexNormals();
  return shape;
}

/** Still water with a soft shoreline, darker toward its middle. */
function water(width: number, depth: number, middle: string, edge: string) {
  const shape = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);
  const position = shape.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [x, z] = [position.getX(vertex), position.getZ(vertex)];
    color.set(vertex === 0 ? middle : edge).toArray(colors, vertex * 3);
    // Fuller than an ellipse, so all the stilts stand in it.
    const full = Math.hypot(x, z) && 1 / (x ** 4 + z ** 4) ** 0.25;
    position.setX(vertex, (x * full * width) / 2);
    position.setZ(vertex, (z * full * depth) / 2);
  }
  shape.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return shape;
}

const pane = (
  size: [number, number],
  position: Vec3,
  turn: number,
  color = GLASS,
): Part => ({
  geometry: new THREE.PlaneGeometry(...size),
  color,
  position,
  rotation: [0, turn, 0],
});

/** The surfboard, or a stripe along it, leaning back on the terrace. */
const board = (width: number, length: number, thickness: number): Part => ({
  geometry: new THREE.SphereGeometry(1, 8, 6),
  position: [0.165, 0.112, 0.165],
  rotation: [-0.12, 0, 0],
  scale: [width, length, thickness],
});

/** A villa on stilts over a small lagoon, under its owner's roof. */
export function bungalow(): Model {
  const cabin = { width: 0.33, depth: 0.23, z: -0.04 };
  const front = cabin.z + cabin.depth / 2 + 0.003;
  const back = cabin.z - cabin.depth / 2 - 0.003;
  const side = cabin.width / 2 + 0.003;
  const row = DECK + 0.047;
  return {
    body: bake([
      {
        geometry: water(0.515, 0.455, FOAM, FOAM),
        position: [0, 0.008, 0.02],
      },
      {
        geometry: water(0.48, 0.42, DEEP, SHALLOW),
        position: [0, 0.012, 0.02],
      },
      ...[-1, 0, 1].flatMap((x) =>
        [-0.14, 0.12].map(
          (z): Part => ({
            geometry: new THREE.CylinderGeometry(
              0.013,
              0.013,
              DECK,
              6,
              1,
              true,
            ),
            color: POST,
            position: [x * 0.18, DECK / 2, z],
          }),
        ),
      ),
      {
        geometry: taper([0.42, 0.022, 0.34]),
        color: PLANK,
        fade: PLANK_SHADE,
        position: [0, DECK - 0.022, -0.015],
      },
      // Three steps from the terrace down to the water.
      ...[0, 1, 2].map(
        (step): Part => ({
          geometry: taper([0.09, 0.02, 0.034]),
          color: PLANK,
          fade: PLANK_SHADE,
          position: [-0.085, DECK - 0.044 - step * 0.017, 0.168 + step * 0.028],
        }),
      ),
      {
        geometry: taper([cabin.width, EAVES - DECK, cabin.depth]),
        color: WALL,
        fade: WALL_SHADE,
        position: [0, DECK, cabin.z],
      },
      pane([0.062, 0.088], [-0.085, DECK + 0.044, front], 0, DOOR),
      pane([0.16, 0.074], [0.055, row, front], 0, FRAME),
      pane([0.136, 0.05], [0.055, row, front + 0.002], 0),
      pane([0.1, 0.05], [0, row, back], Math.PI),
      pane([0.08, 0.05], [side, row, cabin.z], Math.PI / 2),
      pane([0.08, 0.05], [-side, row, cabin.z], -Math.PI / 2),
      // A fringe of straw hangs out under the roof, and a cap closes its ridge.
      {
        geometry: taper([0.444, 0.024, 0.364], [0.43, 0.35]),
        color: STRAW,
        fade: STRAW_SHADE,
        position: [0, EAVES - 0.012, -0.04],
      },
      {
        geometry: taper([0.148, 0.022, 0.046], [0.13, 0.022]),
        color: STRAW,
        fade: STRAW_SHADE,
        position: [0, EAVES + 0.174, -0.04],
      },
      // The stripe of the surfboard.
      { ...board(0.014, 0.096, 0.0142), color: FRAME },
    ]),
    trim: bake([
      {
        geometry: taper([0.43, 0.075, 0.35], [0.255, 0.185]),
        color: "#ffffff",
        position: [0, EAVES + 0.01, -0.04],
      },
      {
        geometry: taper([0.285, 0.097, 0.215], [0.13, 0.03]),
        color: "#ececec",
        position: [0, EAVES + 0.08, -0.04],
      },
      // A surfboard leans on the terrace.
      { ...board(0.034, 0.108, 0.012), color: "#ffffff" },
    ]),
  };
}
