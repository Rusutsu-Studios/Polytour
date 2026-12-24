import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { box, GLASS, GOLD, hipRoof, prism } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const LIME = "#fff7e6";
const LIME_SHADE = "#e6d8bb";
const STRIPE = "#7b9384";
const HOLLOW = "#4b5450";
const ROCK = "#d2c09c";
const ROCK_SHADE = "#a08e70";
const SCRUB = "#86a35c";
const SCRUB_SHADE = "#5f7d45";
const QUARTER = Math.PI / 2;

/** The rock spills over the edge of the base, onto its lower step. */
const STEP = 0.03;
/** The top of the rock and of the bastion on it. */
const CREST = PLINTH_TOP + 0.04;
const TERRACE = CREST + 0.085;
// The church runs along x: its bell tower at +x, its dome at -x.
const TOWER = { x: 0.15, width: 0.125, height: 0.32 };
const BELFRY = { r: 0.048, height: 0.07 };
const NAVE = { x: 0, length: 0.3, depth: 0.15, height: 0.13, rise: 0.065 };
const CROSSING = { x: -0.155, width: 0.17, height: 0.13, depth: 0.2, r: 0.076 };

/** A flat round-headed opening facing +z, standing on y = 0. */
function arch(width: number, height: number) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.absarc(0, height - width / 2, width / 2, 0, Math.PI);
  return new THREE.ShapeGeometry(shape, 3);
}

/** The same opening on a wall `reach` away from the middle of a tower. */
function opening(
  [x, y, z]: Vec3,
  angle: number,
  reach: number,
  [width, height]: readonly [number, number],
  color: string,
): Part {
  return {
    geometry: arch(width, height),
    color,
    position: [x + Math.sin(angle) * reach, y, z + Math.cos(angle) * reach],
    rotation: [0, angle, 0],
  };
}

/** A rock with a flat top, wide enough at its corners to carry a building. */
function rock(width: number, height: number, depth: number) {
  const geometry = new THREE.CylinderGeometry(0.86, 1, height, 11);
  const position = geometry.getAttribute("position");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [x, z] = [position.getX(vertex), position.getZ(vertex)];
    const square = (value: number) => Math.sign(value) * Math.abs(value) ** 0.6;
    position.setX(vertex, (square(x) * width) / 2);
    position.setZ(vertex, (square(z) * depth) / 2);
  }
  return facet(geometry);
}

/** A round wall without lids, for where a roof or a dome covers it. */
const ring = (r: number, height: number) =>
  new THREE.CylinderGeometry(r, r, height, 12, 1, true);

/** A standing figure in a long robe. */
function figure() {
  const outline = [
    [0.025, 0],
    [0.015, 0.045],
    [0.022, 0.072],
    [0.009, 0.09],
    [0.018, 0.11],
    [0.003, 0.132],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  return new THREE.LatheGeometry(outline, 6);
}

/** A pale block on the terrace with courses of green stone. */
function striped(
  x: number,
  [width, height, depth]: Vec3,
  stripes: readonly number[],
): Part[] {
  return [
    {
      geometry: box(width, height, depth),
      color: LIME,
      fade: LIME_SHADE,
      position: [x, TERRACE + height / 2, 0],
    },
    ...stripes.map(
      (y): Part => ({
        geometry: box(width + 0.005, 0.02, depth + 0.005),
        color: STRIPE,
        position: [x, TERRACE + y, 0],
      }),
    ),
  ];
}

/** A striped basilica on a rock, its bell tower under a golden figure. */
export function marseille(): Model {
  const top = TERRACE + TOWER.height;
  const lantern = top + BELFRY.height;
  const eaves = TERRACE + CROSSING.height;
  const courses = [0.03, 0.072, 0.114];
  const sides = [0, 1, 2, 3].map((side) => side * QUARTER);
  return hotelModel(
    [
      {
        geometry: rock(0.68, CREST - STEP, 0.35),
        color: ROCK,
        fade: ROCK_SHADE,
        position: [0, (STEP + CREST) / 2, 0],
      },
      ...(
        [
          [-0.3, 0.055, 0.032],
          [0.3, 0.07, 0.034],
        ] as const
      ).map(
        ([x, z, r]): Part => ({
          geometry: facet(new THREE.IcosahedronGeometry(r, 0)),
          color: SCRUB,
          fade: SCRUB_SHADE,
          position: [x, CREST + r * 0.3, z],
        }),
      ),
      // The bastion: leaning walls under a parapet.
      {
        geometry: hipRoof(0.53, TERRACE - CREST, 0.27, 0.92),
        color: LIME_SHADE,
        fade: ROCK,
        position: [0, CREST, 0],
      },
      {
        geometry: box(0.51, 0.02, 0.26),
        color: LIME,
        position: [0, TERRACE - 0.006, 0],
      },
      // A gate in each long wall of the bastion.
      ...[0, Math.PI].map(
        (angle): Part => ({
          geometry: arch(0.04, 0.056).rotateX(-0.127),
          color: HOLLOW,
          position: [0.02, CREST, Math.cos(angle) * 0.138],
          rotation: [0, angle, 0],
        }),
      ),
      ...striped(NAVE.x, [NAVE.length, NAVE.height, NAVE.depth], courses),
      ...striped(
        CROSSING.x,
        [CROSSING.width, CROSSING.height, CROSSING.depth],
        courses,
      ),
      ...striped(
        TOWER.x,
        [TOWER.width, TOWER.height, TOWER.width],
        [...courses, 0.156, 0.198],
      ),
      {
        geometry: box(TOWER.width + 0.02, 0.02, TOWER.width + 0.02),
        color: LIME,
        position: [TOWER.x, top - 0.004, 0],
      },
      ...sides.map((angle) =>
        opening(
          [TOWER.x, TERRACE + 0.222, 0],
          angle,
          TOWER.width / 2 + 0.003,
          [0.056, 0.078],
          HOLLOW,
        ),
      ),
      // The round belfry carries the golden figure.
      {
        geometry: ring(BELFRY.r, BELFRY.height),
        color: LIME,
        fade: LIME_SHADE,
        position: [TOWER.x, top + BELFRY.height / 2, 0],
      },
      ...[...sides, ...sides.map((angle) => angle + QUARTER / 2)].map((angle) =>
        opening(
          [TOWER.x, top + 0.014, 0],
          angle,
          BELFRY.r + 0.001,
          [0.02, 0.046],
          HOLLOW,
        ),
      ),
      {
        geometry: new THREE.CylinderGeometry(0.02, 0.056, 0.03, 12, 1, true),
        color: LIME,
        position: [TOWER.x, lantern + 0.013, 0],
      },
      {
        geometry: figure(),
        color: GOLD,
        position: [TOWER.x, lantern + 0.024, 0],
      },
      {
        geometry: ring(CROSSING.r, 0.045),
        color: LIME,
        fade: STRIPE,
        position: [CROSSING.x, eaves + 0.045, 0],
      },
      // A door in the tower, a round window on each arm of the crossing.
      opening(
        [TOWER.x, TERRACE, 0],
        QUARTER,
        TOWER.width / 2 + 0.005,
        [0.052, 0.084],
        HOLLOW,
      ),
      ...[0, Math.PI, -QUARTER].map((angle) =>
        opening(
          [CROSSING.x, TERRACE + 0.022, 0],
          angle,
          (angle === -QUARTER ? CROSSING.width : CROSSING.depth) / 2 + 0.005,
          [0.05, 0.084],
          GLASS,
        ),
      ),
    ],
    [
      {
        geometry: prism(),
        color: "#ffffff",
        position: [NAVE.x, TERRACE + NAVE.height, 0],
        rotation: [0, QUARTER, 0],
        scale: [NAVE.depth + 0.03, NAVE.rise, NAVE.length],
      },
      {
        geometry: hipRoof(
          CROSSING.width + 0.026,
          0.036,
          CROSSING.depth + 0.026,
          0.72,
        ),
        color: "#ffffff",
        position: [CROSSING.x, eaves, 0],
      },
      {
        geometry: new THREE.SphereGeometry(
          CROSSING.r * 1.06,
          12,
          4,
          0,
          Math.PI * 2,
          0,
          QUARTER,
        ),
        color: "#ffffff",
        position: [CROSSING.x, eaves + 0.066, 0],
        scale: [1, 1.05, 1],
      },
    ],
  );
}
