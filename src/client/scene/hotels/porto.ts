import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import {
  box,
  GLASS,
  GOLD,
  hipRoof,
  panes,
  prism,
  tube,
  WOOD,
} from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const ARCH = "#c2def1";
const ARCH_SHADE = "#8ab1cd";
const STEEL = "#9abbd1";
const STEEL_SHADE = "#6a8fa9";
const STEEL_DARK = "#48677f";
const GRANITE = "#f0e2c6";
const GRANITE_SHADE = "#c3ab88";
const RIVER = "#54bccb";
const RIPPLE = "#a9e2e6";
const ROAD = "#dde5e6";
const TRAM = "#fdfbf5";
const PORTAL = "#5d4c3f";
const OCHRE = "#f0b45c";

/** Tops of the water, the lower road, the quays and the upper road. */
const WATER = PLINTH_TOP + 0.012;
const LOWER = 0.135;
const QUAY = 0.105;
const UPPER = 0.45;
/** The bridge stands behind the boat. */
const BRIDGE_Z = -0.05;
const BRIDGE_DEPTH = 0.1;
/** Middle of the stone pier on each bank. */
const PIER_X = 0.343;
/** Where stone gives way to steel. */
const PIER_TOP = 0.215;
/** Half the span of the arch, at its outer and at its inner edge. */
const SPAN = [0.318, 0.232] as const;

/**
 * The arch from bank (-1) to bank (1), between its outer (0) and inner (1)
 * edge: broad where it springs from the banks, slender under the upper road.
 */
function archPoint(along: number, inward: number) {
  const rise = 1 - Math.abs(along) ** 2.2;
  return [
    along * THREE.MathUtils.lerp(...SPAN, inward),
    WATER + rise * THREE.MathUtils.lerp(0.358, 0.3, inward),
  ] as const;
}

/** Height of the arch's back at a distance from its middle. */
const archTop = (x: number) => archPoint(x / SPAN[0], 0)[1];

/** A closed band of the arch, from one inward share to another. */
function arch(from: number, to: number, depth: number, steps = 12) {
  const corners: number[] = [];
  const front = depth / 2;
  const quad = (...points: (readonly [number, number, number])[]) => {
    const [a, b, c, d] = points;
    corners.push(...a, ...b, ...c, ...a, ...c, ...d);
  };
  for (let step = 0; step < steps; step++) {
    const left = (step / steps) * 2 - 1;
    const right = left + 2 / steps;
    const [a, b] = [archPoint(left, from), archPoint(right, from)];
    const [c, d] = [archPoint(right, to), archPoint(left, to)];
    quad([...d, front], [...c, front], [...b, front], [...a, front]);
    quad([...a, -front], [...b, -front], [...c, -front], [...d, -front]);
    // Between the chords, the web has neither a back nor an underside to see.
    if (from > 0 && to < 1) continue;
    quad([...a, front], [...b, front], [...b, -front], [...a, -front]);
    quad([...d, -front], [...c, -front], [...c, front], [...d, front]);
  }
  const band = new THREE.BufferGeometry();
  band.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
  return facet(band.translate(0, 0, BRIDGE_Z));
}

/** A round-headed gate, standing on y = 0. */
function gate(width: number, height: number) {
  const opening = new THREE.Shape();
  opening.moveTo(-width / 2, 0);
  opening.lineTo(width / 2, 0);
  opening.lineTo(width / 2, height - width / 2);
  opening.absarc(0, height - width / 2, width / 2, 0, Math.PI, false);
  opening.closePath();
  return new THREE.ShapeGeometry(opening, 5);
}

/** A cargo boat with a raised bow and stern, along x. */
function hull(length: number, width: number, height: number) {
  const side = new THREE.Shape();
  side.moveTo(-length * 0.36, 0);
  side.lineTo(length * 0.34, 0);
  side.lineTo(length * 0.5, height * 1.6);
  side.lineTo(length * 0.28, height);
  side.lineTo(-length * 0.28, height);
  side.lineTo(-length * 0.5, height * 1.6);
  side.closePath();
  return facet(
    new THREE.ExtrudeGeometry(side, {
      depth: width,
      bevelEnabled: false,
      steps: 1,
    }).translate(0, 0, -width / 2),
  );
}

/** A square sail filled by the wind, its belly toward +z. */
function sail(width: number, height: number) {
  const cloth = new THREE.BoxGeometry(width, height, 0.018, 4, 1, 1);
  const position = cloth.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const across = position.getX(vertex) / width;
    position.setZ(
      vertex,
      position.getZ(vertex) + 0.03 * Math.cos(across * Math.PI),
    );
  }
  return facet(cloth);
}

/** A steel arch bridge carrying two roads over a river, and a cargo boat. */
export function porto(): Model {
  const boat = { x: 0, z: 0.095 };
  const tram = { x: -0.06, length: 0.24, height: 0.05 };
  return hotelModel(
    [
      {
        geometry: box(0.75, WATER - PLINTH_TOP, 0.27),
        color: RIVER,
        position: [0, (WATER + PLINTH_TOP) / 2, 0],
      },
      ...[
        [-0.17, 0.11, 0.12],
        [0.18, 0.06, 0.1],
        [-0.02, -0.12, 0.14],
      ].map(
        ([x, z, length]): Part => ({
          geometry: box(length, 0.004, 0.018),
          color: RIPPLE,
          position: [x, WATER + 0.002, z],
        }),
      ),
      // The arch: a dark web between two bright chords.
      {
        geometry: arch(0, 0.36, BRIDGE_DEPTH),
        color: ARCH,
        fade: ARCH_SHADE,
      },
      { geometry: arch(0.3, 0.7, BRIDGE_DEPTH - 0.024), color: STEEL_DARK },
      {
        geometry: arch(0.64, 1, BRIDGE_DEPTH),
        color: ARCH,
        fade: ARCH_SHADE,
      },
      // Posts carry the upper road, and tapering pylons do at the banks.
      ...[-0.225, -0.13, 0.13, 0.225].map((x): Part => {
        const foot = archTop(Math.abs(x) + 0.01) - 0.005;
        const top = UPPER - 0.026;
        return {
          geometry: box(0.02, top - foot, BRIDGE_DEPTH - 0.024),
          color: STEEL,
          fade: STEEL_SHADE,
          position: [x, (top + foot) / 2, BRIDGE_Z],
        };
      }),
      {
        geometry: box(0.62, 0.02, BRIDGE_DEPTH - 0.024),
        color: STEEL_DARK,
        position: [0, LOWER - 0.018, BRIDGE_Z],
      },
      {
        geometry: box(0.62, 0.012, BRIDGE_DEPTH - 0.03),
        color: ROAD,
        position: [0, LOWER - 0.004, BRIDGE_Z],
      },
      ...[-1, 1].flatMap((side): Part[] => [
        {
          geometry: box(0.1, QUAY - PLINTH_TOP, 0.26),
          color: GRANITE,
          fade: GRANITE_SHADE,
          position: [side * 0.333, (QUAY + PLINTH_TOP) / 2, 0],
        },
        {
          geometry: box(0.08, PIER_TOP - QUAY, BRIDGE_DEPTH + 0.03),
          color: GRANITE,
          fade: GRANITE_SHADE,
          position: [side * PIER_X, (PIER_TOP + QUAY) / 2, BRIDGE_Z],
        },
        {
          geometry: hipRoof(0.07, UPPER - 0.026 - PIER_TOP, 0.094, 0.72),
          color: STEEL,
          fade: STEEL_SHADE,
          position: [side * PIER_X, PIER_TOP, BRIDGE_Z],
        },
        // The lower road leaves through a gate in each pier.
        {
          geometry: gate(0.056, 0.082),
          color: PORTAL,
          position: [side * (PIER_X + 0.0425), QUAY, BRIDGE_Z],
          rotation: [0, (side * Math.PI) / 2, 0],
        },
        // A narrow house on each quay.
        {
          geometry: box(0.066, 0.085, 0.07),
          color: OCHRE,
          fade: "#d98f4a",
          position: [side * 0.335, QUAY + 0.0425, 0.075],
        },
        ...panes({
          x: side * 0.335,
          width: 0.066,
          depth: 0.07,
          rows: [QUAY + 0.05],
          front: [0],
          side: [0],
          pane: [0.03, 0.036],
        }).map((pane) => ({
          ...pane,
          position: [
            pane.position?.[0] ?? 0,
            pane.position?.[1] ?? 0,
            (pane.position?.[2] ?? 0) + 0.075,
          ] as const,
        })),
      ]),
      // A white tram on the upper road.
      {
        geometry: box(tram.length, tram.height, 0.046),
        color: TRAM,
        position: [tram.x, UPPER + tram.height / 2, BRIDGE_Z],
      },
      {
        geometry: box(tram.length + 0.004, 0.022, 0.05),
        color: GLASS,
        position: [tram.x, UPPER + tram.height * 0.6, BRIDGE_Z],
      },
      // The boat: hull, mast and barrels.
      {
        geometry: hull(0.21, 0.06, 0.03),
        color: WOOD,
        position: [boat.x, WATER, boat.z],
      },
      {
        geometry: tube(0.0095, 0.0095, 0.17, 4),
        color: "#6b4630",
        position: [boat.x, WATER + 0.1, boat.z],
      },
      ...[-0.055, 0.05].map(
        (x): Part => ({
          geometry: tube(0.019, 0.019, 0.042, 6),
          color: "#d39a5a",
          position: [boat.x + x, WATER + 0.042, boat.z],
          rotation: [Math.PI / 2, 0, 0],
        }),
      ),
      {
        geometry: tube(0.013, 0.013, 0.022, 4),
        color: GOLD,
        position: [boat.x, WATER + 0.19, boat.z],
      },
    ],
    [
      {
        geometry: box(0.87, 0.026, BRIDGE_DEPTH),
        color: "#e4e4e4",
        position: [0, UPPER - 0.013, BRIDGE_Z],
      },
      ...[-1, 1].map(
        (side): Part => ({
          geometry: box(0.88, 0.044, 0.018),
          color: "#ffffff",
          position: [0, UPPER - 0.008, BRIDGE_Z + (side * BRIDGE_DEPTH) / 2],
        }),
      ),
      ...[-1, 1].map(
        (side): Part => ({
          geometry: prism(),
          color: "#ffffff",
          position: [side * 0.335, QUAY + 0.085, 0.075],
          scale: [0.084, 0.045, 0.082],
        }),
      ),
      // The belly of the sail rests on the mast.
      {
        geometry: sail(0.12, 0.095),
        color: "#ffffff",
        position: [boat.x, WATER + 0.118, boat.z - 0.014],
      },
    ],
  );
}
