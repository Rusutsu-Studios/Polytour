import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { ball, box, GOLD, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const IRON = "#bf9c82";
const IRON_SHADE = "#936e57";
const IRON_DARK = "#64483a";
const STONE = "#e3d6bf";
const LAWN = "#7fae58";
const HEDGE = "#4c8447";
const HEDGE_SHADE = "#34633a";

/** The tower's two platforms: their middle height and width. */
const LOWER = { y: 0.205, width: 0.176 };
const UPPER = { y: 0.36, width: 0.108 };
const CABIN = 0.645;

/** Where a post passes: its height, its distance from the middle, its half width. */
type Station = readonly [y: number, away: number, half: number];

/** A square post through several stations, open at both ends, leaning to a corner. */
function post(
  stations: readonly Station[],
  sideX = 0,
  sideZ = 0,
): THREE.BufferGeometry {
  const steps = stations.length - 1;
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 4, steps, true).rotateY(
    Math.PI / 4,
  );
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [y, away, half] =
      stations[Math.round((position.getY(vertex) + 0.5) * steps)];
    position.setXYZ(
      vertex,
      sideX * away + Math.sign(position.getX(vertex)) * half,
      y,
      sideZ * away + Math.sign(position.getZ(vertex)) * half,
    );
  }
  return facet(geometry);
}

/** The web between two legs: a panel with a wide round arch cut out of it. */
function arch(width: number, height: number, thickness: number) {
  const panel = new THREE.Shape();
  panel.moveTo(-width / 2, 0);
  panel.lineTo(-width / 2, height);
  panel.lineTo(width / 2, height);
  panel.lineTo(width / 2, 0);
  panel.absellipse(
    0,
    0,
    width / 2 - 0.012,
    height - 0.048,
    0,
    Math.PI,
    false,
    0,
  );
  panel.closePath();
  return new THREE.ExtrudeGeometry(panel, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 3,
  }).translate(0, 0, -thickness / 2);
}

/** An iron tower on four splayed legs, between two clipped gardens. */
export function paris(): Model {
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  return hotelModel(
    [
      ...corners.flatMap(([x, z]): Part[] => [
        {
          geometry: box(0.068, 0.022, 0.068),
          color: STONE,
          position: [x * 0.106, PLINTH_TOP + 0.011, z * 0.106],
        },
        {
          geometry: post(
            [
              [PLINTH_TOP + 0.02, 0.106, 0.026],
              [0.12, 0.079, 0.022],
              [LOWER.y, 0.06, 0.019],
            ],
            x,
            z,
          ),
          color: IRON,
          fade: IRON_SHADE,
        },
        {
          geometry: post(
            [
              [LOWER.y, 0.054, 0.018],
              [0.28, 0.039, 0.0155],
              [UPPER.y, 0.029, 0.0135],
            ],
            x,
            z,
          ),
          color: IRON,
          fade: IRON_SHADE,
        },
        {
          geometry: post(
            [
              [UPPER.y, 0.027, 0.0125],
              [0.44, 0.0165, 0.0105],
              [0.52, 0.011, 0.0095],
            ],
            x,
            z,
          ),
          color: IRON,
          fade: IRON_SHADE,
        },
      ]),
      // Between the legs: an arch below the first platform, leaning with them.
      ...[0, 1, 2, 3].map(
        (side): Part => ({
          geometry: arch(0.142, 0.105, 0.018)
            .rotateX(-0.2)
            .translate(0, 0, 0.094),
          color: IRON_SHADE,
          position: [0, LOWER.y - 0.11, 0],
          rotation: [0, (side * Math.PI) / 2, 0],
        }),
      ),
      // The upper legs close in on a dark core, then become one shaft.
      {
        geometry: post([
          [UPPER.y, 0, 0.032],
          [0.44, 0, 0.021],
          [0.52, 0, 0.015],
        ]),
        color: IRON_DARK,
      },
      {
        geometry: post([
          [0.515, 0, 0.0205],
          [0.58, 0, 0.0155],
          [CABIN, 0, 0.012],
        ]),
        color: IRON,
      },
      // The cabin below the mast.
      {
        geometry: box(0.046, 0.026, 0.046),
        color: IRON_DARK,
        position: [0, CABIN + 0.012, 0],
      },
      {
        geometry: tube(0.009, 0.011, 0.1, 5),
        color: IRON_SHADE,
        position: [0, 0.73, 0],
      },
      {
        geometry: ball(0.013, 5),
        color: GOLD,
        position: [0, 0.777, 0],
      },
      // Lawns and clipped trees on both sides.
      ...[-1, 1].flatMap((side): Part[] => [
        {
          geometry: box(0.17, 0.012, 0.23),
          color: LAWN,
          position: [side * 0.28, PLINTH_TOP + 0.006, 0],
        },
        ...[-1, 1].flatMap((row) =>
          [0.235, 0.325].map(
            (x): Part => ({
              geometry: new THREE.IcosahedronGeometry(0.034, 0),
              color: HEDGE,
              fade: HEDGE_SHADE,
              position: [side * x, PLINTH_TOP + 0.036, row * 0.078],
            }),
          ),
        ),
      ]),
    ],
    [
      {
        geometry: box(LOWER.width, 0.03, LOWER.width),
        color: "#ffffff",
        position: [0, LOWER.y, 0],
      },
      {
        geometry: box(UPPER.width, 0.026, UPPER.width),
        color: "#ffffff",
        position: [0, UPPER.y, 0],
      },
      {
        geometry: box(0.058, 0.014, 0.058),
        color: "#ffffff",
        position: [0, CABIN + 0.032, 0],
      },
      {
        geometry: box(0.1, 0.056, 0.018).translate(0.055, 0, 0),
        color: "#ffffff",
        position: [0, 0.738, 0],
      },
    ],
  );
}
