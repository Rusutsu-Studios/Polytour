import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import {
  ball,
  block,
  box,
  GOLD,
  hipRoof,
  INK,
  panes,
  prism,
  tube,
} from "../models.js";
import { hotelModel, PLINTH_TOP } from "./plinth.js";

const LIMESTONE = "#e8cf9c";
const LIMESTONE_SHADE = "#c0a06a";
const WHITE = "#fffdf8";
const WHITE_SHADE = "#e9e1d2";
const PASSAGE = "#4f463e";
const TWIGS = "#8a6a45";
const BEAK = "#e8592f";

type Size = { readonly width: number; readonly height: number };

/** A wall on y = 0 with a round-headed passage through its middle. */
export function archway(wall: Size & { readonly depth: number }, arch: Size) {
  const [half, reach] = [wall.width / 2, arch.width / 2];
  const outline = new THREE.Shape();
  outline.moveTo(-half, 0);
  outline.lineTo(-reach, 0);
  outline.absarc(0, arch.height - reach, reach, Math.PI, 0, true);
  outline.lineTo(reach, 0);
  outline.lineTo(half, 0);
  outline.lineTo(half, wall.height);
  outline.lineTo(-half, wall.height);
  outline.closePath();
  return new THREE.ExtrudeGeometry(outline, {
    depth: wall.depth,
    bevelEnabled: false,
    curveSegments: 7,
    steps: 1,
  }).translate(0, 0, -wall.depth / 2);
}

/** A stork facing +x, standing in its nest on `y`. */
function stork(y: number): Part[] {
  return [
    {
      geometry: tube(0.05, 0.026, 0.024, 8),
      color: TWIGS,
      position: [0, y + 0.012, 0],
    },
    {
      geometry: ball(0.026, 7),
      color: WHITE,
      position: [-0.004, y + 0.054, 0],
      rotation: [0, 0, 0.35],
      scale: [1.5, 1, 1],
    },
    {
      geometry: tube(0.022, 0.01, 0.04, 5),
      color: INK,
      position: [-0.043, y + 0.038, 0],
      rotation: [0, 0, -1.15],
    },
    {
      geometry: tube(0.011, 0.015, 0.056, 5),
      color: WHITE,
      position: [0.027, y + 0.088, 0],
      rotation: [0, 0, -0.15],
    },
    {
      geometry: ball(0.016, 6),
      color: WHITE,
      position: [0.033, y + 0.116, 0],
    },
    {
      geometry: tube(0.003, 0.011, 0.06, 4),
      color: BEAK,
      position: [0.071, y + 0.108, 0],
      rotation: [0, 0, -Math.PI / 2 - 0.2],
    },
  ];
}

/** A white gate of the old town, with a stork on its bell turret. */
export function faro(): Model {
  const gate = { width: 0.28, height: 0.255, depth: 0.23 };
  const wing = { x: 0.27, width: 0.27, height: 0.125, depth: 0.19 };
  const cornice = PLINTH_TOP + gate.height;
  const attic = cornice + 0.022;
  const turret = attic + 0.075;
  const dome = turret + 0.1;
  return hotelModel(
    [
      {
        geometry: archway(gate, { width: 0.136, height: 0.195 }),
        color: WHITE,
        fade: WHITE_SHADE,
        position: [0, PLINTH_TOP, 0],
      },
      {
        geometry: box(0.15, 0.196, gate.depth - 0.05),
        color: PASSAGE,
        position: [0, PLINTH_TOP + 0.098, 0],
      },
      // Paired limestone columns on both faces of the gate.
      ...[-1, 1].flatMap((face) =>
        [-0.12, -0.088, 0.088, 0.12].map(
          (x): Part => ({
            geometry: new THREE.CylinderGeometry(
              0.01,
              0.012,
              gate.height,
              6,
              1,
              true,
            ),
            color: LIMESTONE,
            fade: LIMESTONE_SHADE,
            position: [
              x,
              PLINTH_TOP + gate.height / 2,
              face * (gate.depth / 2 + 0.004),
            ],
          }),
        ),
      ),
      {
        geometry: box(gate.width + 0.03, 0.022, gate.depth + 0.05),
        color: LIMESTONE,
        position: [0, cornice + 0.011, 0],
      },
      // The pediment: white between limestone edges.
      block(0.21, 0.03, 0.18, attic),
      {
        geometry: prism(),
        color: LIMESTONE,
        position: [0, attic + 0.03, 0],
        scale: [0.24, 0.065, 0.19],
      },
      {
        geometry: prism(),
        color: WHITE,
        position: [0, attic + 0.03, 0],
        scale: [0.165, 0.042, 0.2],
      },
      // The turret: four posts around a bell, under a small dome.
      ...[-1, 1].flatMap((x) =>
        [-1, 1].map((z) =>
          block(0.024, 0.11, 0.024, turret - 0.02, x * 0.042, z * 0.042),
        ),
      ),
      block(0.108, 0.024, 0.108, turret - 0.03),
      {
        geometry: tube(0.01, 0.03, 0.05, 8),
        color: GOLD,
        position: [0, turret + 0.04, 0],
      },
      {
        geometry: box(0.116, 0.02, 0.116),
        color: LIMESTONE,
        position: [0, dome - 0.01, 0],
      },
      {
        geometry: tube(0.028, 0.05, 0.034, 8),
        color: WHITE,
        fade: WHITE_SHADE,
        position: [0, dome + 0.017, 0],
      },
      ...stork(dome + 0.032),
      ...[-1, 1].flatMap((side): Part[] => [
        block(wing.width, wing.height, wing.depth, PLINTH_TOP, side * wing.x),
        {
          geometry: box(wing.width + 0.01, 0.024, wing.depth + 0.01),
          color: LIMESTONE,
          position: [side * wing.x, PLINTH_TOP + 0.012, 0],
        },
        ...panes({
          ...wing,
          x: side * wing.x,
          rows: [PLINTH_TOP + 0.064],
          front: [-0.25, 0.25],
          side: [0],
          pane: [0.044, 0.056],
        }),
      ]),
    ],
    // The town's steep roofs: every room has a pyramid of its own.
    [-1, 1].flatMap((side) =>
      [-1, 1].map(
        (half): Part => ({
          geometry: hipRoof(0.147, 0.115, wing.depth + 0.03, 0.1),
          color: "#ffffff",
          position: [
            side * wing.x + (half * wing.width) / 4,
            PLINTH_TOP + wing.height,
            0,
          ],
        }),
      ),
    ),
  );
}
