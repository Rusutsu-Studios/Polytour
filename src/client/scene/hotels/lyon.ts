import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { box, GLASS, GOLD, prism } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const WHITE = "#fffdf6";
const WHITE_SHADE = "#e2dccf";
const CORNICE = "#e9e1d0";
const HOLLOW = "#4b5766";
const GRASS = "#86ad5e";
const GRASS_SHADE = "#5f8a48";
const TREE = "#4f8050";
const QUARTER = Math.PI / 2;

/** The hill spills over the edge of the base, onto its lower step. */
const STEP = 0.03;
/** The top of the hill, of the walls and of the ridge. */
const HILL = PLINTH_TOP + 0.055;
const EAVES = HILL + 0.2;
const RISE = 0.115;
/** The nave runs along x: its porch looks to +x, its apse to -x. */
const NAVE = { x: 0.025, length: 0.42, depth: 0.256 };
const FRONT = NAVE.x + NAVE.length / 2;
const BACK = NAVE.x - NAVE.length / 2;
const TOWER = { r: 0.05, height: 0.3, z: 0.118 };

/** A flat round-headed opening facing +z, standing on y = 0. */
function arch(width: number, height: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.absarc(0, height - width / 2, width / 2, 0, Math.PI);
  return new THREE.ShapeGeometry(shape, 3);
}

/** Facets a drum and drops its underside, which nobody sees. */
function standing(geometry: THREE.CylinderGeometry) {
  const under = geometry.groups[geometry.groups.length - 1];
  geometry.setIndex([...(geometry.index?.array ?? [])].slice(0, under.start));
  return facet(geometry);
}

/** A flat-topped hill, wide enough at its corners to carry the towers. */
function hill(width: number, height: number, depth: number) {
  const geometry = new THREE.CylinderGeometry(0.93, 1, height, 12);
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [x, z] = [position.getX(vertex), position.getZ(vertex)];
    const square = (value: number) => Math.sign(value) * Math.abs(value) ** 0.6;
    position.setX(vertex, (square(x) * width) / 2);
    position.setZ(vertex, (square(z) * depth) / 2);
  }
  return standing(geometry);
}

/** Half a seven-sided wall without lids, its round side toward -x. */
const halfDrum = (top: number, bottom: number, height: number) =>
  facet(
    new THREE.CylinderGeometry(
      top,
      bottom,
      height,
      7,
      1,
      true,
      Math.PI,
      Math.PI,
    ),
  );

/** An eight-sided wall without lids, for the storeys inside a tower. */
const ring = (top: number, bottom: number, height: number) =>
  facet(new THREE.CylinderGeometry(top, bottom, height, 8, 1, true));

/** A corner tower: an eight-sided shaft, a dark gallery and a flared crown. */
function tower(x: number, z: number): Part[] {
  const { r, height } = TOWER;
  const top = HILL + height;
  const turn: Vec3 = [0, Math.PI / 8, 0];
  return [
    {
      geometry: ring(r, r * 1.1, height),
      color: WHITE,
      fade: WHITE_SHADE,
      position: [x, HILL + height / 2, z],
      rotation: turn,
    },
    {
      geometry: ring(r * 1.04, r * 1.18, 0.02),
      color: CORNICE,
      position: [x, HILL + 0.165, z],
      rotation: turn,
    },
    {
      geometry: ring(r * 0.9, r, 0.034),
      color: HOLLOW,
      position: [x, top + 0.017, z],
      rotation: turn,
    },
    {
      geometry: standing(new THREE.CylinderGeometry(r * 1.24, r, 0.034, 8)),
      color: WHITE,
      fade: CORNICE,
      position: [x, top + 0.051, z],
      rotation: turn,
    },
    // The points of the crown, one on each corner.
    ...Array.from({ length: 8 }, (_, corner): Part => {
      const angle = ((corner + 0.5) * Math.PI) / 4;
      return {
        geometry: facet(
          new THREE.CylinderGeometry(0, 0.018, 0.034, 3, 1, true),
        ),
        color: WHITE,
        position: [
          x + Math.sin(angle) * r * 1.02,
          top + 0.084,
          z + Math.cos(angle) * r * 1.02,
        ],
        rotation: [0, angle, 0],
      };
    }),
  ];
}

/** A white basilica on a green hill, between four crowned towers. */
export function lyon(): Model {
  const flank = NAVE.depth / 2;
  const ridge = EAVES + RISE;
  const apse = { r: 0.088, height: 0.17 };
  return hotelModel(
    [
      {
        geometry: hill(0.64, HILL - STEP, 0.356),
        color: GRASS,
        fade: GRASS_SHADE,
        position: [-0.002, (STEP + HILL) / 2, 0],
      },
      ...(
        [
          [-0.292, 0.085, 0.032],
          [-0.285, -0.09, 0.036],
          [0.296, -0.07, 0.034],
        ] as const
      ).map(
        ([x, z, r]): Part => ({
          geometry: facet(new THREE.IcosahedronGeometry(r, 0)),
          color: TREE,
          fade: "#3b6844",
          position: [x, HILL + r * 0.6, z],
        }),
      ),
      {
        geometry: box(NAVE.length, EAVES - HILL, NAVE.depth),
        color: WHITE,
        fade: WHITE_SHADE,
        position: [NAVE.x, (EAVES + HILL) / 2, 0],
      },
      ...[-1, 1].flatMap((side): Part[] => [
        ...tower(FRONT - 0.02, side * TOWER.z),
        ...tower(BACK + 0.02, side * TOWER.z),
        ...[-0.09, 0, 0.09].map(
          (offset): Part => ({
            geometry: arch(0.046, 0.125),
            color: GLASS,
            position: [NAVE.x + offset, HILL + 0.05, side * (flank + 0.003)],
            rotation: [0, side < 0 ? Math.PI : 0, 0],
          }),
        ),
      ]),
      // The porch: three arches under a gable with a golden figure.
      {
        geometry: box(0.05, 0.125, 0.165),
        color: WHITE,
        fade: WHITE_SHADE,
        position: [FRONT + 0.02, HILL + 0.0625, 0],
      },
      {
        geometry: box(0.062, 0.018, 0.18),
        color: CORNICE,
        position: [FRONT + 0.02, HILL + 0.134, 0],
      },
      ...[-0.053, 0, 0.053].flatMap((z): Part[] => [
        {
          geometry: arch(0.036, 0.095),
          color: HOLLOW,
          position: [FRONT + 0.047, HILL + 0.012, z],
          rotation: [0, QUARTER, 0],
        },
        {
          geometry: arch(0.03, 0.05),
          color: HOLLOW,
          position: [FRONT + 0.003, HILL + 0.15, z],
          rotation: [0, QUARTER, 0],
        },
      ]),
      {
        geometry: prism(),
        color: WHITE,
        position: [FRONT, EAVES, 0],
        rotation: [0, QUARTER, 0],
        scale: [NAVE.depth, RISE + 0.03, 0.03],
      },
      {
        geometry: new THREE.CylinderGeometry(0.009, 0.015, 0.045, 6, 1, true),
        color: GOLD,
        position: [FRONT, ridge + 0.045, 0],
      },
      {
        geometry: facet(new THREE.IcosahedronGeometry(0.016, 0)),
        color: GOLD,
        position: [FRONT, ridge + 0.075, 0],
      },
      // The round apse at the back.
      {
        geometry: halfDrum(apse.r, apse.r, apse.height),
        color: WHITE,
        fade: WHITE_SHADE,
        position: [BACK, HILL + apse.height / 2, 0],
      },
      ...[-1, 0, 1].map((step): Part => {
        const angle = -QUARTER + (step * 2 * Math.PI) / 7;
        const reach = apse.r * Math.cos(Math.PI / 14) + 0.003;
        return {
          geometry: arch(0.03, 0.1),
          color: GLASS,
          position: [
            BACK + Math.sin(angle) * reach,
            HILL + 0.04,
            Math.cos(angle) * reach,
          ],
          rotation: [0, angle, 0],
        };
      }),
    ],
    [
      {
        geometry: prism(),
        color: "#ffffff",
        position: [NAVE.x - 0.008, EAVES, 0],
        rotation: [0, QUARTER, 0],
        scale: [NAVE.depth + 0.03, RISE, NAVE.length + 0.012],
      },
      {
        geometry: halfDrum(0.006, apse.r * 1.12, 0.07),
        color: "#ffffff",
        position: [BACK, HILL + apse.height + 0.035, 0],
      },
    ],
  );
}
