import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { ball, block, GLASS, GOLD, hipRoof, panes, tube } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const STEEL = "#dcebf6";
const STEEL_SHADE = "#a9c6dc";
const WHITE = "#fbfdff";

/** Height of the shaft, and its radius from the foot (0) to the top (1). */
const SHAFT = 0.53;
const radius = (rise: number) => 0.04 + 0.1 * (1 - rise) ** 2.6;

/** A tapering shaft: a triangle at the foot, turning round on its way up. */
function shaft() {
  const geometry = new THREE.CylinderGeometry(1, 1, SHAFT, 12, 6).translate(
    0,
    SHAFT / 2,
    0,
  );
  const position = geometry.getAttribute("position");
  const third = (Math.PI * 2) / 3;
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [x, y, z] = [
      position.getX(vertex),
      position.getY(vertex),
      position.getZ(vertex),
    ];
    const rise = y / SHAFT;
    // How far the triangle's edge is from the middle, one corner toward +z.
    const angle = Math.atan2(x, z) + Math.PI * 2;
    const edge = 0.5 / Math.cos((angle % third) - third / 2);
    const round = THREE.MathUtils.smoothstep(rise, 0, 0.6);
    const reach = radius(rise) * THREE.MathUtils.lerp(edge, 1, round);
    position.setXYZ(vertex, x * reach, y, z * reach);
  }
  return facet(geometry);
}

/** A straight bar between two points. */
function bar(from: THREE.Vector3, to: THREE.Vector3, thickness: number): Part {
  const along = to.clone().sub(from);
  return {
    geometry: tube(thickness * 0.8, thickness, along.length(), 6),
    color: WHITE,
    fade: STEEL_SHADE,
    matrix: new THREE.Matrix4().compose(
      from.clone().add(to).multiplyScalar(0.5),
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        along.normalize(),
      ),
      new THREE.Vector3(1, 1, 1),
    ),
  };
}

/** A round deck: a flared foot, a ring of glass and a roof; its band is trim. */
function deck(y: number, r: number): { body: Part[]; band: Part } {
  return {
    body: [
      {
        geometry: tube(r, r * 0.55, 0.026, 12),
        color: STEEL,
        fade: STEEL_SHADE,
        position: [0, y - 0.013, 0],
      },
      {
        geometry: tube(r * 0.96, r * 0.96, 0.018, 12),
        color: GLASS,
        position: [0, y + 0.009, 0],
      },
      {
        geometry: tube(r * 0.5, r * 0.94, 0.016, 12),
        color: WHITE,
        position: [0, y + 0.054, 0],
      },
    ],
    band: {
      geometry: tube(r * 1.06, r * 1.06, 0.028, 12),
      color: "#ffffff",
      position: [0, y + 0.032, 0],
    },
  };
}

/** A pale broadcasting tower with two decks, between two low halls. */
export function tokyo(): Model {
  const hall = { x: 0.285, width: 0.19, height: 0.075, depth: 0.23 };
  const lower = deck(0.41, 0.09);
  const upper = deck(0.55, 0.066);
  return hotelModel(
    [
      ...[-1, 1].flatMap((side): Part[] => [
        block(hall.width, hall.height, hall.depth, PLINTH_TOP, side * hall.x),
        ...panes({
          ...hall,
          x: side * hall.x,
          rows: [PLINTH_TOP + 0.036],
          front: [0],
          side: [0],
          pane: [0.14, 0.036],
        }),
      ]),
      {
        geometry: shaft(),
        color: STEEL,
        fade: STEEL_SHADE,
        position: [0, PLINTH_TOP, 0],
      },
      // One brace leans on each corner of the foot.
      ...[0, 1, 2].map((corner) => {
        const angle = (corner * Math.PI * 2) / 3;
        const at = (reach: number, y: number) =>
          new THREE.Vector3(
            Math.sin(angle) * reach,
            y,
            Math.cos(angle) * reach,
          );
        return bar(at(0.2, PLINTH_TOP), at(0.048, 0.35), 0.018);
      }),
      ...lower.body,
      ...upper.body,
      {
        geometry: tube(0.014, 0.02, 0.1, 8),
        color: WHITE,
        position: [0, 0.66, 0],
      },
      {
        geometry: tube(0.009, 0.01, 0.07, 6),
        color: STEEL,
        position: [0, 0.74, 0],
      },
      {
        geometry: ball(0.015, 6),
        color: GOLD,
        position: [0, 0.775, 0],
      },
    ],
    [
      ...[-1, 1].map(
        (side): Part => ({
          geometry: hipRoof(hall.width + 0.03, 0.045, hall.depth + 0.04, 0.55),
          color: "#ffffff",
          position: [side * hall.x, PLINTH_TOP + hall.height, 0],
        }),
      ),
      lower.band,
      upper.band,
    ],
  );
}
