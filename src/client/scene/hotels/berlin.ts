import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { ball, box, GOLD, prism, tube } from "../models.js";
import { hotelModel, PLINTH_TOP } from "./plinth.js";

const SANDSTONE = "#f0dcb2";
const SANDSTONE_SHADE = "#cdb07a";
const INSIDE = "#a58657";
const DOOR = "#6b573b";
const COPPER = "#58b496";
const COPPER_SHADE = "#2f7561";

const FLOOR = PLINTH_TOP + 0.012;
const COLUMN = 0.225;
/** Six pairs of columns: the passage in the middle is the widest. */
const PAIRS = [-0.268, -0.17, -0.072, 0.072, 0.17, 0.268] as const;

/** A sandstone slab lying on `y`. */
const slab = (
  width: number,
  height: number,
  depth: number,
  y: number,
  x = 0,
): Part => ({
  geometry: box(width, height, depth),
  color: SANDSTONE,
  position: [x, y + height / 2, 0],
});

/** A trotting horse from the side: hooves at y = 0, head toward +x. */
const HORSE = [
  [-0.045, 0],
  [-0.027, 0],
  [-0.018, 0.036],
  [0.014, 0.038],
  [0.036, 0.014],
  [0.045, 0.027],
  [0.031, 0.059],
  [0.059, 0.072],
  [0.054, 0.088],
  [0.029, 0.101],
  [0.005, 0.067],
  [-0.041, 0.067],
] as const;
/** The driver's two wings from behind, joined at her back. */
const WINGS = [
  [0, 0],
  [0.028, 0.008],
  [0.056, 0.05],
  [0.062, 0.092],
  [0.034, 0.078],
  [0, 0.042],
  [-0.034, 0.078],
  [-0.062, 0.092],
  [-0.056, 0.05],
  [-0.028, 0.008],
] as const;

/** A flat figure cut from a board, centered on z. */
export function cutout(
  outline: readonly (readonly [number, number])[],
  thickness: number,
) {
  return new THREE.ExtrudeGeometry(
    new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y))),
    { depth: thickness, bevelEnabled: false, steps: 1 },
  ).translate(0, 0, -thickness / 2);
}

/** The copper chariot of the gate, drawn by four horses toward +z. */
function chariot(y: number): Part[] {
  const copper = (part: Omit<Part, "color">): Part => ({
    color: COPPER,
    ...part,
  });
  return [
    ...[-0.072, -0.024, 0.024, 0.072].map((x) =>
      copper({
        geometry: cutout(HORSE, 0.022).rotateY(-Math.PI / 2),
        fade: COPPER_SHADE,
        position: [x, y, 0.028],
      }),
    ),
    copper({
      geometry: box(0.09, 0.05, 0.036),
      fade: COPPER_SHADE,
      position: [0, y + 0.025, -0.045],
    }),
    // The driver spreads her wings and holds up a golden staff.
    copper({
      geometry: tube(0.012, 0.022, 0.08, 6),
      position: [0, y + 0.085, -0.045],
    }),
    copper({ geometry: ball(0.016, 5), position: [0, y + 0.138, -0.045] }),
    copper({
      geometry: cutout(WINGS, 0.018),
      position: [0, y + 0.07, -0.068],
    }),
    {
      geometry: tube(0.007, 0.007, 0.12, 5),
      color: GOLD,
      position: [0.022, y + 0.1, -0.034],
    },
    {
      geometry: ball(0.015, 5),
      color: GOLD,
      position: [0.022, y + 0.165, -0.034],
    },
  ];
}

/** A sandstone gate of six column pairs, under a copper chariot. */
export function berlin(): Model {
  const beam = FLOOR + COLUMN;
  const attic = beam + 0.062;
  const top = attic + 0.04;
  const lodge = { x: 0.365, width: 0.11, height: 0.11, depth: 0.22 };
  return hotelModel(
    [
      slab(0.6, 0.012, 0.22, PLINTH_TOP),
      ...PAIRS.flatMap((x): Part[] => [
        ...[-0.07, 0.07].map(
          (z): Part => ({
            geometry: new THREE.CylinderGeometry(
              0.017,
              0.021,
              COLUMN,
              6,
              1,
              true,
            ),
            color: SANDSTONE,
            fade: SANDSTONE_SHADE,
            position: [x, FLOOR + COLUMN / 2, z],
          }),
        ),
        {
          geometry: box(0.022, COLUMN, 0.12),
          color: INSIDE,
          position: [x, FLOOR + COLUMN / 2, 0],
        },
        slab(0.048, 0.016, 0.186, beam - 0.016, x),
      ]),
      slab(0.6, 0.048, 0.18, beam),
      slab(0.626, 0.014, 0.206, beam + 0.048),
      slab(0.21, 0.022, 0.15, top),
      ...chariot(top + 0.022),
      ...[-1, 1].flatMap((side): Part[] => [
        {
          geometry: box(lodge.width, lodge.height, lodge.depth),
          color: SANDSTONE,
          fade: SANDSTONE_SHADE,
          position: [side * lodge.x, PLINTH_TOP + lodge.height / 2, 0],
        },
        ...[-1, 1].flatMap((face) =>
          [-0.026, 0.026].map(
            (x): Part => ({
              geometry: new THREE.PlaneGeometry(0.026, 0.08),
              color: DOOR,
              position: [
                side * lodge.x + x,
                PLINTH_TOP + 0.045,
                face * (lodge.depth / 2 + 0.003),
              ],
              rotation: [0, face < 0 ? Math.PI : 0, 0],
            }),
          ),
        ),
        ...[-0.065, 0, 0.065].map(
          (z): Part => ({
            geometry: new THREE.PlaneGeometry(0.03, 0.055),
            color: DOOR,
            position: [
              side * (lodge.x + lodge.width / 2 + 0.003),
              PLINTH_TOP + 0.055,
              z,
            ],
            rotation: [0, (side * Math.PI) / 2, 0],
          }),
        ),
      ]),
    ],
    [
      {
        geometry: box(0.608, 0.034, 0.188),
        color: "#ffffff",
        position: [0, beam + 0.029, 0],
      },
      // The wide step under the chariot is the largest face the board sees.
      {
        geometry: box(0.42, 0.04, 0.15),
        color: "#ffffff",
        position: [0, attic + 0.02, 0],
      },
      ...[-1, 1].map(
        (side): Part => ({
          geometry: prism(),
          color: "#ffffff",
          position: [side * lodge.x, PLINTH_TOP + lodge.height, 0],
          scale: [lodge.width + 0.04, 0.06, lodge.depth + 0.05],
        }),
      ),
    ],
  );
}
