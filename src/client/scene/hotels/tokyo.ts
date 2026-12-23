import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { ball, box, GLASS, GOLD, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const WHITE = "#fbfdff";
const STEEL = "#cfe2f0";
const WEB = "#b4d1e6";
const WEB_SHADE = "#7fa9c8";
const LAWN = "#86b35c";
const PAVING = "#e6ddcb";
const PAVING_SHADE = "#c2b69f";
const BARK = "#6f4a3a";
const BLOSSOM = "#f7b3c6";
const BLOSSOM_SHADE = "#dd809f";

/** The foot is a tripod: how far its three ribs stand from the axis, by height. */
const RIB = [
  [PLINTH_TOP, 0.142],
  [0.13, 0.104],
  [0.215, 0.076],
  [0.3, 0.056],
  [0.41, 0.036],
] as const;
const THIRD = (Math.PI * 2) / 3;

/** A three-sided piece between two heights of the tripod, just inside its ribs. */
function storey(from: number, to: number) {
  const [low, high] = [RIB[from], RIB[to]];
  const height = high[0] - low[0];
  return facet(
    new THREE.CylinderGeometry(high[1], low[1], height, 3, 1, true).translate(
      0,
      low[0] + height / 2,
      0,
    ),
  );
}

/** A round wall without lids, for rings whose ends are hidden. */
const ring = (top: number, bottom: number, height: number, segments = 12) =>
  new THREE.CylinderGeometry(top, bottom, height, segments, 1, true);

/** One rib of the tripod, bending up toward the shaft. */
function rib(turn: number) {
  const steps = RIB.length - 1;
  const geometry = new THREE.CylinderGeometry(1, 1, 1, 5, steps, true);
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const step = Math.round((position.getY(vertex) + 0.5) * steps);
    const [y, away] = RIB[step];
    const thick = 0.0155 - step * 0.0015;
    position.setXYZ(
      vertex,
      position.getX(vertex) * thick,
      y,
      position.getZ(vertex) * thick + away,
    );
  }
  geometry.computeVertexNormals();
  return geometry.rotateY(turn);
}

/**
 * A round deck: a flared underside and a ring of glass below an owner's roof,
 * which closes around a `neck`: a little less than what rises through it.
 */
function deck(
  y: number,
  r: number,
  neck: number,
): { body: Part[]; roof: Part[] } {
  return {
    body: [
      {
        geometry: ring(r, r * 0.5, 0.034),
        color: WHITE,
        fade: WEB_SHADE,
        position: [0, y - 0.017, 0],
      },
      {
        geometry: ring(r * 0.95, r * 0.95, 0.022),
        color: GLASS,
        position: [0, y + 0.011, 0],
      },
    ],
    roof: [
      {
        geometry: ring(r * 1.05, r * 1.05, 0.02),
        color: "#ffffff",
        position: [0, y + 0.032, 0],
      },
      {
        geometry: ring(neck, r * 1.05, 0.02),
        color: "#ffffff",
        position: [0, y + 0.052, 0],
      },
    ],
  };
}

/** A cherry tree in bloom. */
function cherry(x: number, z: number, scale: number): Part[] {
  const at = PLINTH_TOP + 0.01;
  return [
    {
      geometry: ring(0.009, 0.012, 0.05 * scale, 5),
      color: BARK,
      position: [x, at + 0.025 * scale, z],
    },
    ...[
      [0, 0.075, 0, 0.042],
      [0.03, 0.066, -0.022, 0.029],
    ].map(
      ([dx, y, dz, r]): Part => ({
        geometry: new THREE.IcosahedronGeometry(r * scale, 0),
        color: BLOSSOM,
        fade: BLOSSOM_SHADE,
        position: [x + dx * scale, at + y * scale, z + dz * scale],
      }),
    ),
  ];
}

/** A gate's top beam, whose ends sweep up. */
function sweptBeam(width: number, height: number, depth: number, lift: number) {
  const beam = new THREE.BoxGeometry(width, height, depth, 4, 1, 1);
  const position = beam.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const along = (position.getX(vertex) / width) * 2;
    position.setY(vertex, position.getY(vertex) + along * along * lift);
  }
  return facet(beam);
}

/** A shrine gate in the owner's colour: two posts under two beams. */
function gate(x: number): Part[] {
  const color = "#ffffff";
  return [
    ...[-0.065, 0.065].map(
      (side): Part => ({
        geometry: facet(ring(0.017, 0.019, 0.2, 4)).rotateY(Math.PI / 4),
        color,
        position: [x + side, PLINTH_TOP + 0.1, 0],
      }),
    ),
    {
      geometry: box(0.184, 0.02, 0.022),
      color,
      position: [x, PLINTH_TOP + 0.148, 0],
    },
    {
      geometry: sweptBeam(0.21, 0.028, 0.04, 0.012),
      color,
      position: [x, PLINTH_TOP + 0.208, 0],
    },
  ];
}

/** A pale tower with two decks on a tripod, between a gate and cherry trees. */
export function tokyo(): Model {
  const gateX = 0.27;
  const lower = deck(0.43, 0.08, 0.03);
  const upper = deck(0.565, 0.058, 0.022);
  return hotelModel(
    [
      {
        geometry: box(0.2, 0.012, 0.24),
        color: PAVING,
        fade: PAVING_SHADE,
        position: [gateX, PLINTH_TOP + 0.006, 0],
      },
      {
        geometry: box(0.19, 0.012, 0.24),
        color: LAWN,
        position: [-0.27, PLINTH_TOP + 0.006, 0],
      },
      ...cherry(-0.33, -0.06, 1),
      ...cherry(-0.215, -0.05, 1.1),
      ...cherry(-0.26, 0.08, 0.9),
      // Three storeys of pale steel between the ribs, tied by white beams.
      ...[0, 1, 2].flatMap((floor): Part[] => [
        { geometry: storey(floor, floor + 1), color: WEB, fade: WEB_SHADE },
        {
          geometry: facet(
            tube(RIB[floor + 1][1] + 0.008, RIB[floor + 1][1] + 0.01, 0.018, 3),
          ),
          color: WHITE,
          position: [0, RIB[floor + 1][0], 0],
        },
      ]),
      ...[0, 1, 2].map(
        (corner): Part => ({
          geometry: rib(corner * THIRD),
          color: WHITE,
          fade: STEEL,
        }),
      ),
      {
        geometry: ring(0.034, 0.027, 0.3),
        color: WHITE,
        fade: WEB,
        position: [0, 0.45, 0],
      },
      ...lower.body,
      ...upper.body,
      {
        geometry: tube(0.014, 0.027, 0.09, 7),
        color: WHITE,
        position: [0, 0.665, 0],
      },
      {
        geometry: ring(0.0095, 0.0105, 0.075, 6),
        color: STEEL,
        position: [0, 0.74, 0],
      },
      {
        geometry: ball(0.014, 5),
        color: GOLD,
        position: [0, 0.776, 0],
      },
    ],
    [...gate(gateX), ...lower.roof, ...upper.roof],
  );
}
