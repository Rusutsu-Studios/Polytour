import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GOLD, prism } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const MARBLE = "#ffece4";
const MARBLE_SHADE = "#efd2c6";
const PALE = "#fff6f1";
const WINDOW = "#665b69";
const QUARTER = Math.PI / 2;

/** The wide front stands at +z; the body behind it steps down to both sides. */
const FRONT = 0.142;
/** The nave, then its aisles: half their width, wall height and far end. */
const STEPS = [
  { reach: 0.068, height: 0.285, back: -0.13 },
  { reach: 0.138, height: 0.225, back: -0.122 },
  { reach: 0.208, height: 0.165, back: -0.114 },
] as const;
/** The arms of the cross and the great spire. */
const CROSSING = -0.025;
/** The pinnacles of the roof stand before and behind the arms. */
const ROWS = [0.07, -0.1];

/** A flat pointed opening facing +z, standing on y = 0. */
function lancet(width: number, height: number) {
  const half = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(half, height - width * 0.8);
  shape.lineTo(0, height);
  shape.lineTo(-half, height - width * 0.8);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

/** The stepped gable of the front, seen as one slab. */
function gable() {
  const half = [
    [0.222, 0],
    [0.222, 0.185],
    [0.142, 0.222],
    [0.142, 0.248],
    [0.07, 0.284],
    [0.07, 0.308],
    [0, 0.345],
  ];
  const shape = new THREE.Shape();
  shape.moveTo(-half[0][0], half[0][1]);
  for (const [x, y] of half) shape.lineTo(x, y);
  for (const [x, y] of half.slice(1, -1).reverse()) shape.lineTo(-x, y);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.028,
    bevelEnabled: false,
    steps: 1,
  });
}

/** A slender five-sided spire standing on `y`. */
const spire = (
  x: number,
  y: number,
  z: number,
  height: number,
  r = 0.0155,
): Part => ({
  geometry: facet(new THREE.CylinderGeometry(0.002, r, height, 5, 1, true)),
  color: PALE,
  fade: MARBLE,
  position: [x, PLINTH_TOP + y + height / 2, z],
});

/** A marble cathedral under a forest of spires. */
export function milan(): Model {
  const body: Part[] = [];
  const trim: Part[] = [];
  const block = (
    [x, z]: readonly [number, number],
    width: number,
    height: number,
    depth: number,
  ): Part => ({
    geometry: box(width, height, depth),
    color: MARBLE,
    fade: MARBLE_SHADE,
    position: [x, PLINTH_TOP + height / 2, z],
  });
  const window = (
    [x, y, z]: readonly [number, number, number],
    angle: number,
    width: number,
    height: number,
  ): Part => ({
    geometry: lancet(width, height),
    color: WINDOW,
    position: [x, PLINTH_TOP + y, z],
    rotation: [0, angle, 0],
  });

  // The nave and two aisles on each side, every roof in the owner's colour.
  STEPS.forEach(({ reach, height, back }, step) => {
    const depth = FRONT - back;
    const middle = (FRONT + back) / 2;
    body.push(block([0, middle], reach * 2, height, depth));
    if (step)
      for (const side of [-1, 1])
        trim.push({
          geometry: box(0.068, 0.018, depth),
          color: "#ffffff",
          position: [
            side * (reach - 0.032),
            PLINTH_TOP + height + 0.006,
            middle - 0.008,
          ],
          rotation: [0, 0, side * -0.16],
        });
    for (const side of [-1, 1])
      for (const z of ROWS)
        body.push(spire(side * (reach - 0.006), height, z, 0.1));
  });
  trim.push({
    geometry: prism(),
    color: "#ffffff",
    position: [0, PLINTH_TOP + STEPS[0].height, 0],
    scale: [STEPS[0].reach * 2 + 0.014, 0.045, 0.28],
  });

  // The front: five bays between six piers, each pier under its own spire.
  body.push({
    geometry: gable(),
    color: MARBLE,
    fade: MARBLE_SHADE,
    position: [0, PLINTH_TOP, FRONT - 0.014],
  });
  for (const [x, height] of [
    [0.216, 0.205],
    [0.142, 0.262],
    [0.07, 0.318],
  ])
    for (const side of [-1, 1])
      body.push(
        {
          geometry: box(0.024, height, 0.048),
          color: PALE,
          fade: MARBLE_SHADE,
          position: [side * x, PLINTH_TOP + height / 2, FRONT + 0.004],
        },
        spire(side * x, height, FRONT + 0.004, 0.1),
      );
  body.push(spire(0, 0.335, FRONT, 0.09));
  const face = FRONT + 0.0165;
  body.push(
    window([0, 0, face], 0, 0.06, 0.115),
    window([0, 0.15, face], 0, 0.056, 0.115),
  );
  for (const side of [-1, 1])
    body.push(
      window([side * 0.106, 0, face], 0, 0.036, 0.085),
      window([side * 0.106, 0.12, face], 0, 0.034, 0.085),
      window([side * 0.179, 0, face], 0, 0.036, 0.075),
      window([side * 0.179, 0.1, face], 0, 0.028, 0.06),
    );

  // The arms of the cross.
  const arm = { reach: 0.262, width: 0.088, height: 0.225 };
  body.push(block([0, CROSSING], arm.reach * 2, arm.height, arm.width));
  trim.push({
    geometry: prism(),
    color: "#ffffff",
    position: [0, PLINTH_TOP + arm.height, CROSSING],
    rotation: [0, QUARTER, 0],
    scale: [arm.width + 0.016, 0.05, arm.reach * 2 + 0.012],
  });
  for (const side of [-1, 1]) {
    body.push(
      window(
        [side * (arm.reach + 0.002), 0.03, CROSSING],
        side * QUARTER,
        0.044,
        0.16,
      ),
      ...[-1, 1].map((end) =>
        spire(
          side * (arm.reach - 0.01),
          arm.height,
          CROSSING + (end * arm.width) / 2,
          0.09,
        ),
      ),
      window([side * 0.2105, 0.035, 0.07], side * QUARTER, 0.04, 0.115),
      window([side * 0.1, 0.035, -0.1245], Math.PI, 0.034, 0.16),
      window([side * 0.174, 0.035, -0.1165], Math.PI, 0.034, 0.11),
    );
  }

  // The rounded east end, on marble steps like the whole church.
  const apse = { z: -0.118, r: 0.06, height: 0.2 };
  const half = (top: number, bottom: number, height: number) =>
    facet(
      new THREE.CylinderGeometry(
        top,
        bottom,
        height,
        5,
        1,
        true,
        QUARTER,
        Math.PI,
      ),
    );
  body.push(
    {
      geometry: half(apse.r, apse.r, apse.height),
      color: MARBLE,
      fade: MARBLE_SHADE,
      position: [0, PLINTH_TOP + apse.height / 2, apse.z],
    },
    ...[-1, 0, 1].map((step) => {
      const angle = Math.PI + (step * Math.PI) / 5;
      const reach = apse.r * Math.cos(Math.PI / 10) + 0.003;
      return window(
        [Math.sin(angle) * reach, 0.035, apse.z + Math.cos(angle) * reach],
        angle,
        0.025,
        0.14,
      );
    }),
    {
      geometry: box(0.56, PLINTH_TOP - 0.018, 0.354),
      color: PALE,
      fade: MARBLE_SHADE,
      position: [0, 0.03 + (PLINTH_TOP - 0.018) / 2, 0],
    },
  );
  trim.push({
    geometry: half(0.004, apse.r * 1.14, 0.07),
    color: "#ffffff",
    position: [0, PLINTH_TOP + apse.height + 0.035, apse.z],
  });

  // The lantern over the crossing and the great spire with its golden figure.
  const lantern = [
    [0.054, 0],
    [0.054, 0.075],
    [0.03, 0.1],
    [0.019, 0.16],
    [0.009, 0.34],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  body.push({
    geometry: facet(new THREE.LatheGeometry(lantern, 8, Math.PI / 8)),
    color: PALE,
    fade: MARBLE,
    position: [0, PLINTH_TOP + 0.315, CROSSING],
  });
  for (const x of [-1, 1])
    for (const z of [-1, 1])
      body.push(spire(x * 0.044, 0.37, CROSSING + z * 0.044, 0.09, 0.014));
  body.push({
    geometry: facet(new THREE.CylinderGeometry(0.007, 0.018, 0.05, 6)),
    color: GOLD,
    position: [0, PLINTH_TOP + 0.675, CROSSING],
  });
  return hotelModel(body, trim);
}
