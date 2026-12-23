import * as THREE from "three";
import type { Model } from "../model.js";
import { ball, block, box, GOLD, hipRoof, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const LAKE = "#54bccb";
const LAKE_SHADE = "#2a93a8";
const FOAM = "#eefaff";
const SPRAY = "#eef8ff";
const SPRAY_SHADE = "#a9daee";
const MIST = "#7fcbe6";
const STONE = "#d8cdb9";
const STONE_SHADE = "#b3a78f";
const WHITE = "#fdfbf6";
const WHITE_SHADE = "#cdd3d4";
const COPPER = "#4fa08a";
const LAMP = "#ffe39a";
const HULL = "#7a4c30";

/** The level of the lake. */
const WATER = PLINTH_TOP + 0.012;

/** A cross-section of water: its height, how far it drifts, its half widths. */
type Section = readonly [y: number, drift: number, wide: number, deep: number];

/** A wall between two rings, without lids: other parts hide both ends. */
const ring = (top: number, bottom: number, height: number) =>
  new THREE.CylinderGeometry(top, bottom, height, 8, 1, true);

/** Water shaped through oval sections, listed from the lowest to the highest. */
function plume(sections: readonly Section[]) {
  const steps = sections.length - 1;
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 8, steps, true);
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [y, drift, wide, deep] =
      sections[Math.round((position.getY(vertex) + 0.5) * steps)];
    position.setXYZ(
      vertex,
      drift + position.getX(vertex) * wide,
      y,
      position.getZ(vertex) * deep,
    );
  }
  geometry.computeVertexNormals();
  // Spray glows with the light it catches from above: lit like a wall, it would
  // look like grey stone.
  const normal = geometry.getAttribute("normal");
  const facing = new THREE.Vector3();
  for (let vertex = 0; vertex < normal.count; vertex++) {
    facing.fromBufferAttribute(normal, vertex);
    facing.y += 0.7;
    facing.normalize();
    normal.setXYZ(vertex, facing.x, facing.y, facing.z);
  }
  return geometry;
}

/** The veil of spray that falls beside the jet, widening down to the lake. */
const VEIL: readonly Section[] = [
  [WATER, -0.135, 0.062, 0.012],
  [0.2, -0.128, 0.056, 0.014],
  [0.36, -0.112, 0.05, 0.018],
  [0.52, -0.09, 0.044, 0.022],
  [0.65, -0.064, 0.038, 0.026],
  [0.74, -0.038, 0.024, 0.022],
];

/** A boat's hull: pointed at both ends and narrower at the keel. */
function hull(length: number, height: number, width: number) {
  const geometry = new THREE.BoxGeometry(length, height, width, 4, 1, 1);
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const along = (position.getX(vertex) / length) * 2;
    const deck = position.getY(vertex) > 0;
    position.setXYZ(
      vertex,
      position.getX(vertex) * (deck ? 1 : 0.8),
      position.getY(vertex) + (deck ? along * along * height * 0.5 : 0),
      position.getZ(vertex) * (1 - along * along * 0.85) * (deck ? 1 : 0.7),
    );
  }
  return facet(geometry);
}

/** A three-cornered sail in the x/y plane. */
function sail(corners: readonly (readonly [number, number])[]) {
  return new THREE.ExtrudeGeometry(
    new THREE.Shape(corners.map(([x, y]) => new THREE.Vector2(x, y))),
    { depth: 0.018, bevelEnabled: false },
  ).translate(0, 0, -0.009);
}

/** A tall water jet on a lake, with a white lighthouse and a sailing barge. */
export function geneva(): Model {
  const jet = { x: -0.13, z: -0.03 };
  const light = { x: 0.26, z: -0.03, foot: PLINTH_TOP + 0.035 };
  const boat = { x: 0.07, z: 0.07 };
  const atJet = (y: number, x = 0) => [jet.x + x, y, jet.z] as const;
  const atLight = (y: number) => [light.x, y, light.z] as const;
  return hotelModel(
    [
      {
        geometry: box(0.71, 0.014, 0.24),
        color: LAKE,
        fade: LAKE_SHADE,
        position: [0, WATER - 0.007, 0],
      },
      // Foam where the jet leaves the lake and where the wind drops it.
      {
        geometry: tube(0.03, 0.036, 0.012, 9),
        color: FOAM,
        position: atJet(WATER + 0.004),
      },
      {
        geometry: tube(1, 1.1, 0.008, 10),
        color: FOAM,
        position: atJet(WATER + 0.002, -0.135),
        scale: [0.08, 1, 0.034],
      },
      // A column shot straight up, bursting at the top, and the veil of spray
      // that the wind carries down on one side.
      {
        geometry: plume([
          [WATER, 0, 0.014, 0.014],
          [0.3, 0, 0.018, 0.018],
          [0.5, -0.004, 0.026, 0.025],
          [0.64, -0.013, 0.039, 0.035],
          [0.715, -0.027, 0.044, 0.038],
          [0.762, -0.041, 0.028, 0.025],
          [0.788, -0.052, 0.001, 0.001],
        ]),
        color: SPRAY,
        fade: SPRAY_SHADE,
        position: atJet(0),
      },
      {
        geometry: plume(VEIL),
        color: SPRAY,
        fade: MIST,
        position: atJet(0),
      },
      // The lighthouse at the end of its stone jetty.
      {
        geometry: box(0.17, 0.035, 0.17),
        color: STONE,
        fade: STONE_SHADE,
        position: atLight(PLINTH_TOP + 0.0175),
      },
      {
        geometry: box(0.24, 0.026, 0.05),
        color: STONE,
        fade: STONE_SHADE,
        position: [light.x - 0.2, PLINTH_TOP + 0.013, light.z - 0.05],
      },
      block(0.12, 0.06, 0.12, light.foot, light.x, light.z),
      {
        geometry: facet(ring(0.034, 0.042, 0.22)),
        color: WHITE,
        fade: WHITE_SHADE,
        position: atLight(light.foot + 0.17),
      },
      {
        geometry: facet(tube(0.052, 0.04, 0.02, 8)),
        color: COPPER,
        position: atLight(light.foot + 0.288),
      },
      {
        geometry: facet(ring(0.029, 0.029, 0.044)),
        color: LAMP,
        position: atLight(light.foot + 0.32),
      },
      {
        geometry: ball(0.013, 5),
        color: GOLD,
        position: atLight(light.foot + 0.396),
      },
      // The barge.
      {
        geometry: hull(0.15, 0.03, 0.05),
        color: HULL,
        position: [boat.x, WATER + 0.013, boat.z],
      },
    ],
    [
      {
        geometry: hipRoof(0.142, 0.04, 0.142, 0.4),
        color: "#ffffff",
        position: atLight(light.foot + 0.06),
      },
      {
        geometry: facet(tube(0.006, 0.044, 0.045, 8)),
        color: "#ffffff",
        position: atLight(light.foot + 0.364),
      },
      {
        geometry: sail([
          [-0.01, 0.03],
          [-0.094, 0.046],
          [0.014, 0.21],
        ]),
        color: "#ffffff",
        position: [boat.x, WATER, boat.z],
      },
      {
        geometry: sail([
          [0.018, 0.03],
          [0.098, 0.052],
          [0.024, 0.185],
        ]),
        color: "#ffffff",
        position: [boat.x, WATER, boat.z],
      },
    ],
  );
}
