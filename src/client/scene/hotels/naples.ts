import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { box, GOLD, hipRoof } from "../models.js";
import { hotelModel, PLINTH_TOP } from "./plinth.js";

const LAVA = "#8f847c";
const LAVA_SHADE = "#675c56";
const TUFF = "#d3b283";
const TUFF_SHADE = "#a98757";
const MARBLE = "#fbf8f1";
const MARBLE_SHADE = "#dcd6ca";
const DARK = "#4b3f3a";

/** The towers' feet stand on the top step and start a little inside it. */
const FOOT = 0.034;

/** A box without the bottom nobody sees. */
function bottomless(width: number, height: number, depth: number) {
  const geometry = box(width, height, depth);
  const index = Array.from(geometry.getIndex()?.array ?? []);
  index.splice(18, 6);
  geometry.setIndex(index);
  return geometry;
}

/** A pipe without lids, for walls whose ends are covered. */
const pipe = (top: number, bottom: number, height: number, segments: number) =>
  new THREE.CylinderGeometry(top, bottom, height, segments, 1, true);

/** A flat round-headed opening standing on y = 0. */
function arch(width: number, height: number) {
  const r = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, height - r);
  shape.absarc(0, height - r, r, 0, Math.PI, false);
  return new THREE.ShapeGeometry(shape, 3);
}

type Tower = {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly top: number;
};

/** A long banner ending in a point, hanging down from y = 0. */
function banner(width: number, height: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(-width / 2, 0.03 - height);
  shape.lineTo(0, -height);
  shape.lineTo(width / 2, 0.03 - height);
  shape.lineTo(width / 2, 0);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.014,
    bevelEnabled: false,
    steps: 1,
  });
}

/**
 * A round tower on a sloped foot, under a wider crown with battlements: one on
 * every second side of the crown.
 */
function tower({ x, z, r, top }: Tower): { body: Part[]; deck: Part } {
  const segments = 8;
  const crown = r * 1.19;
  const side = Math.PI / segments;
  const edge = crown * Math.cos(side) - 0.0125;
  const at = (y: number): Vec3 => [x, y, z];
  const slope = 0.075;
  return {
    body: [
      {
        geometry: pipe(r, r * 1.12, slope, segments),
        color: LAVA_SHADE,
        position: at(FOOT + slope / 2),
      },
      {
        geometry: pipe(r, r, top - 0.06 - FOOT - slope, segments),
        color: LAVA,
        fade: LAVA_SHADE,
        position: at((top - 0.06 + FOOT + slope) / 2),
      },
      {
        geometry: pipe(crown, r, 0.024, segments),
        color: LAVA_SHADE,
        position: at(top - 0.048),
      },
      {
        geometry: pipe(crown, crown, 0.036, segments),
        color: LAVA,
        position: at(top - 0.018),
      },
      ...Array.from({ length: segments / 2 }, (_, index): Part => {
        const angle = side * (1 + index * 4);
        return {
          geometry: bottomless(crown * Math.sin(side) * 2, 0.038, 0.024),
          color: LAVA,
          position: [
            x + Math.sin(angle) * edge,
            top + 0.019,
            z + Math.cos(angle) * edge,
          ],
          rotation: [0, angle, 0],
        };
      }),
    ],
    deck: {
      geometry: new THREE.CircleGeometry(crown, segments).rotateX(-Math.PI / 2),
      color: "#ffffff",
      position: at(top),
    },
  };
}

/** A curtain wall along x with its battlements. */
function curtain(
  x: number,
  z: number,
  width: number,
  height: number,
  merlons: number,
): Part[] {
  return [
    {
      geometry: bottomless(width, height, 0.05),
      color: TUFF,
      fade: TUFF_SHADE,
      position: [x, PLINTH_TOP + height / 2, z],
    },
    ...Array.from(
      { length: merlons },
      (_, index): Part => ({
        geometry: bottomless((width / merlons) * 0.55, 0.03, 0.05),
        color: TUFF,
        position: [
          x + ((index + 0.5) / merlons - 0.5) * width,
          PLINTH_TOP + height + 0.015,
          z,
        ],
      }),
    ),
  ];
}

/** The tall white gate squeezed between two dark towers. */
function gate(x: number, z: number): Part[] {
  const front = z + 0.038;
  const tier = (width: number, y: number, height: number): Part => ({
    geometry: bottomless(width, height, 0.07),
    color: MARBLE,
    fade: MARBLE_SHADE,
    position: [x, y + height / 2, z],
  });
  const ledge = (width: number, y: number): Part => ({
    geometry: box(width, 0.02, 0.092),
    color: MARBLE,
    position: [x, y, z],
  });
  return [
    tier(0.156, PLINTH_TOP, 0.175),
    ledge(0.18, 0.234),
    tier(0.146, 0.242, 0.13),
    ledge(0.17, 0.38),
    // A round gable closes the top.
    {
      geometry: new THREE.CylinderGeometry(
        0.07,
        0.07,
        0.066,
        8,
        1,
        false,
        -Math.PI / 2,
        Math.PI,
      ).rotateX(-Math.PI / 2),
      color: MARBLE,
      position: [x, 0.388, z],
    },
    {
      geometry: new THREE.OctahedronGeometry(0.022).scale(1, 1.4, 1),
      color: GOLD,
      position: [x, 0.48, z],
    },
    {
      geometry: arch(0.088, 0.14),
      color: DARK,
      position: [x, PLINTH_TOP, front],
    },
    {
      geometry: arch(0.074, 0.1),
      color: "#a3978b",
      position: [x, 0.252, front],
    },
  ];
}

/** A dark castle of round towers around a white marble gate. */
export function naples(): Model {
  const front = 0.052;
  const r = 0.074;
  const top = 0.43;
  const [left, middle, right] = [-0.302, 0, 0.3];
  const towers = [
    { x: left, z: front, r, top },
    { x: middle, z: front, r, top },
    { x: right, z: front, r, top },
    { x: right, z: -0.08, r: 0.058, top: 0.38 },
  ].map(tower);
  // The hall and its roof end inside the back tower: no corner shows past it.
  const hall = { x: -0.015, z: -0.065, width: 0.63, height: 0.23, depth: 0.13 };
  const eaves = 0.015;
  return hotelModel(
    [
      ...towers.flatMap(({ body }) => body),
      ...curtain((middle + right) / 2, front, 0.18, 0.22, 3),
      {
        geometry: bottomless(hall.width, hall.height, hall.depth),
        color: TUFF,
        fade: TUFF_SHADE,
        position: [hall.x, PLINTH_TOP + hall.height / 2, hall.z],
      },
      ...[-0.195, -0.045, 0.105].map(
        (x): Part => ({
          geometry: arch(0.05, 0.1),
          color: DARK,
          position: [x, 0.13, hall.z - hall.depth / 2 - 0.003],
          rotation: [0, Math.PI, 0],
        }),
      ),
      {
        geometry: arch(0.05, 0.1),
        color: DARK,
        position: [hall.x - hall.width / 2 - 0.003, 0.13, hall.z - 0.01],
        rotation: [0, -Math.PI / 2, 0],
      },
      ...gate((left + middle) / 2, front + 0.045),
      ...[left, right].map(
        (x): Part => ({
          geometry: pipe(0.009, 0.011, 0.16, 5),
          color: MARBLE,
          position: [x, top + 0.08, front],
        }),
      ),
    ],
    [
      ...towers.map(({ deck }) => deck),
      {
        geometry: hipRoof(
          hall.width + eaves,
          0.09,
          hall.depth + eaves * 2,
          0.6,
        ),
        color: "#ffffff",
        position: [hall.x - eaves / 2, PLINTH_TOP + hall.height, hall.z],
      },
      ...[left, middle, right].map(
        (x): Part => ({
          geometry: banner(0.064, 0.2),
          color: "#ffffff",
          position: [x, 0.35, front + r - 0.006],
        }),
      ),
      ...[left, right].map(
        (x): Part => ({
          geometry: box(0.1, 0.055, 0.014),
          color: "#ffffff",
          position: [x + 0.055, top + 0.13, front],
        }),
      ),
    ],
  );
}
