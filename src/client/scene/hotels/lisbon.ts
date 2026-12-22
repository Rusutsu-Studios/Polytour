import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { box, GOLD } from "../models.js";
import { facet, hotelModel, PLINTH_TOP } from "./plinth.js";

const LIME = "#f8efda";
const LIME_SHADE = "#cdb78f";
const LEDGE = "#fffaf0";
const DARK = "#5b4a3f";
const RIVER = "#57b9c9";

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

/** A flat shape on a wall that faces `turn`, `reach` away from (x, z). */
const onWall = (
  geometry: THREE.BufferGeometry,
  color: string,
  [x, y, z]: Vec3,
  turn: number,
  reach: number,
): Part => ({
  geometry,
  color,
  position: [x + Math.sin(turn) * reach, y, z + Math.cos(turn) * reach],
  rotation: [0, turn, 0],
});

const FOUR = [0, 1, 2, 3].map((side) => (side * Math.PI) / 2);
const [FRONT, RIGHT, BACK, LEFT] = FOUR;

/** The bastion's outline as [x, z]: a blunt bow toward -x, into the river. */
const BOW = -0.35;
const SHOULDER = -0.25;
const STERN = 0.28;
const BEAM = 0.125;
const TIP = 0.066;

/** The outline, `grow` wider all round, cut off at `stern`. */
const outline = (grow: number, stern = STERN + grow) =>
  new THREE.Shape(
    [
      [BOW - grow, TIP + grow / 2],
      [BOW - grow, -TIP - grow / 2],
      [SHOULDER - grow / 2, -BEAM - grow],
      [stern, -BEAM - grow],
      [stern, BEAM + grow],
      [SHOULDER - grow / 2, BEAM + grow],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  );

/** The outline as a solid of some height. */
const hull = (height: number, grow: number) =>
  new THREE.ExtrudeGeometry(outline(grow), {
    depth: height,
    bevelEnabled: false,
    steps: 1,
  }).rotateX(-Math.PI / 2);

/** A sentry turret with a ribbed dome; `hanging` ones need a foot. */
function turret(
  x: number,
  y: number,
  z: number,
  r: number,
  hanging: boolean,
): { body: Part[]; dome: Part[] } {
  const height = 0.075;
  const rib = 0.024;
  return {
    body: [
      ...(hanging
        ? [
            {
              geometry: pipe(r, r * 0.35, 0.036, 6),
              color: LIME_SHADE,
              position: [x, y - 0.018, z] as const,
            },
          ]
        : []),
      {
        geometry: pipe(r, r, height, 6),
        color: LEDGE,
        fade: LIME_SHADE,
        position: [x, y + height / 2, z],
      },
    ],
    dome: [
      {
        geometry: facet(pipe(r * 0.92, r * 1.2, rib, 6)),
        color: "#ffffff",
        position: [x, y + height + rib / 2, z],
      },
      {
        geometry: facet(pipe(0, r * 0.92, 0.034, 6)),
        color: "#ffffff",
        position: [x, y + height + rib + 0.017, z],
      },
    ],
  };
}

/** A white river tower standing on a low bastion that points downstream. */
export function lisbon(): Model {
  const deck = PLINTH_TOP + 0.115;
  const tower = { x: 0.15, half: 0.095, top: 0.44 };
  const keep = { half: 0.06, top: 0.555 };
  const { x } = tower;
  const turrets = [
    ...[-1, 1].flatMap((side) => [
      turret(BOW + 0.02, deck, side * (TIP - 0.012), 0.026, false),
      turret(STERN - 0.018, deck, side * (BEAM - 0.018), 0.026, false),
    ]),
    ...[-1, 1].flatMap((side) =>
      [-1, 1].map((end) =>
        turret(
          x + end * tower.half,
          tower.top - 0.035,
          side * tower.half,
          0.027,
          true,
        ),
      ),
    ),
  ];
  const merlon = (width: number, at: Vec3, turn: number): Part => ({
    geometry: bottomless(width, 0.036, 0.02),
    color: LEDGE,
    position: [at[0], at[1] + 0.018, at[2]],
    rotation: [0, turn, 0],
  });
  return hotelModel(
    [
      {
        geometry: new THREE.PlaneGeometry(0.75, 0.27).rotateX(-Math.PI / 2),
        color: RIVER,
        position: [0, PLINTH_TOP + 0.004, 0],
      },
      {
        geometry: hull(deck - PLINTH_TOP, 0),
        color: LIME,
        fade: LIME_SHADE,
        position: [0, PLINTH_TOP, 0],
      },
      {
        geometry: hull(0.018, 0.008),
        color: LEDGE,
        position: [0, deck - 0.012, 0],
      },
      ...[FRONT, BACK].flatMap((turn) =>
        [-0.18, -0.045, 0.09].map((along) =>
          onWall(
            arch(0.04, 0.056),
            DARK,
            [along, PLINTH_TOP + 0.03, 0],
            turn,
            BEAM + 0.003,
          ),
        ),
      ),
      {
        geometry: bottomless(tower.half * 2, tower.top - deck, tower.half * 2),
        color: LIME,
        fade: LIME_SHADE,
        position: [x, (tower.top + deck) / 2, 0],
      },
      {
        geometry: bottomless(
          tower.half * 2 + 0.026,
          0.022,
          tower.half * 2 + 0.026,
        ),
        color: LEDGE,
        // Its top lies above that of the wall: on one plane the two flicker.
        position: [x, tower.top - 0.008, 0],
      },
      // A covered balcony looks over the bastion; the other sides have bays.
      ...[-0.045, -0.015, 0.015, 0.045].map((along) =>
        onWall(
          arch(0.024, 0.062),
          DARK,
          [x, deck + 0.125, along],
          LEFT,
          tower.half + 0.019,
        ),
      ),
      {
        geometry: bottomless(0.03, 0.09, 0.135),
        color: LEDGE,
        fade: LIME_SHADE,
        position: [x - tower.half, deck + 0.15, 0],
      },
      ...[FRONT, RIGHT, BACK].flatMap((turn) => [
        ...[-0.024, 0.024].map((along) =>
          onWall(
            arch(0.032, 0.07).translate(along, 0, 0),
            DARK,
            [x, deck + 0.125, 0],
            turn,
            tower.half + 0.003,
          ),
        ),
        onWall(
          bottomless(0.11, 0.02, 0.03),
          LEDGE,
          [x, deck + 0.112, 0],
          turn,
          tower.half + 0.01,
        ),
      ]),
      {
        geometry: bottomless(
          keep.half * 2,
          keep.top - tower.top,
          keep.half * 2,
        ),
        color: LIME,
        fade: LIME_SHADE,
        position: [x, (keep.top + tower.top) / 2, 0],
      },
      ...FOUR.map((turn) =>
        onWall(
          arch(0.036, 0.06),
          DARK,
          [x, tower.top + 0.022, 0],
          turn,
          keep.half + 0.003,
        ),
      ),
      {
        geometry: bottomless(
          keep.half * 2 + 0.024,
          0.02,
          keep.half * 2 + 0.024,
        ),
        color: LEDGE,
        position: [x, keep.top, 0],
      },
      ...turrets.flatMap(({ body }) => body),
      ...[-1, 1].flatMap((side) => [
        ...[-0.195, -0.085, 0.025, 0.135].map((along) =>
          merlon(0.062, [along, deck + 0.006, side * (BEAM - 0.006)], 0),
        ),
        merlon(
          0.05,
          [
            (BOW + SHOULDER) / 2 + 0.004,
            deck + 0.006,
            side * ((TIP + BEAM) / 2 - 0.004),
          ],
          side * -0.53,
        ),
      ]),
      merlon(0.055, [BOW + 0.008, deck + 0.006, 0], Math.PI / 2),
      {
        geometry: pipe(0.009, 0.01, 0.13, 5),
        color: GOLD,
        position: [x, keep.top + 0.07, 0],
      },
    ],
    [
      ...turrets.flatMap(({ dome }) => dome),
      // Carpets on the bastion and on top of the tower.
      {
        geometry: new THREE.ShapeGeometry(outline(-0.03, x)).rotateX(
          -Math.PI / 2,
        ),
        color: "#ffffff",
        position: [0, deck + 0.01, 0],
      },
      {
        geometry: new THREE.PlaneGeometry(0.1, 0.1).rotateX(-Math.PI / 2),
        color: "#ffffff",
        position: [x, keep.top + 0.014, 0],
      },
      // Shields in the owner's colour are the battlements of the tower.
      ...FOUR.map((turn) =>
        onWall(
          bottomless(0.07, 0.04, 0.022),
          "#ffffff",
          [x, tower.top + 0.02, 0],
          turn,
          tower.half,
        ),
      ),
      {
        geometry: box(0.1, 0.055, 0.014),
        color: "#ffffff",
        position: [x + 0.055, keep.top + 0.105, 0],
      },
    ],
  );
}
