import * as THREE from "three";
import type { Part } from "../bake.js";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { GOLD } from "../models.js";
import { hotelModel } from "./plinth.js";

const STONE = "#ecd2a2";
const STONE_SHADE = "#c39c66";
const BRICK = "#c8946a";
/** The slopes that hold up the broken ends are of later masonry. */
const PATCH = "#e8c496";
const PATCH_SHADE = "#bd9062";
const SEATS = "#f3e2c0";
const SEATS_SHADE = "#bf9d72";
const DARK = "#5c4030";
const PINE = "#5d8a4a";
const PINE_SHADE = "#3f6638";

/** The walls stand on the first step: they are wider than the second. */
const FOOT = 0.032;
const STOREY = 0.085;
const LOW = FOOT + STOREY * 2 + 0.012;
const HIGH = FOOT + STOREY * 3 + 0.083;
const FLOOR = 0.115;

/** Half the length and half the depth of an oval. */
type Oval = readonly [length: number, depth: number];
const OUTER: Oval = [0.352, 0.18];
const OUTER_BACK: Oval = [0.326, 0.154];
const INNER: Oval = [0.32, 0.148];
const INNER_BACK: Oval = [0.296, 0.128];
const ARENA: Oval = [0.18, 0.066];
const SAIL: Oval = [0.212, 0.072];

const BAYS = 20;
/** Bays from the middle of the back to where the high wall breaks off. */
const WHOLE = 6;
const BROKEN = 8;

/** Turns between the bays, from the back (0) over +x, all equally wide. */
const TURNS = (() => {
  const steps = 1440;
  const lengths = [0];
  const at = (step: number) => {
    const turn = (step / steps) * Math.PI * 2;
    return [OUTER[0] * Math.sin(turn), OUTER[1] * Math.cos(turn)];
  };
  for (let step = 1; step <= steps; step++) {
    const [[x, z], [fromX, fromZ]] = [at(step), at(step - 1)];
    lengths.push(lengths[step - 1] + Math.hypot(x - fromX, z - fromZ));
  }
  return Array.from({ length: BAYS + 1 }, (_, bay) => {
    const length = (bay / BAYS) * lengths[steps];
    const step = lengths.findIndex((value) => value >= length - 1e-9);
    return (step / steps) * Math.PI * 2;
  });
})();

/** The corner before bay `bay`, counted from the back; negative toward -x. */
function corner([length, depth]: Oval, bay: number, y: number): Vec3 {
  const turn = TURNS[(bay + BAYS) % BAYS];
  return [length * Math.sin(turn), y, -depth * Math.cos(turn)];
}

/** Flat four-cornered faces; each lists its corners counterclockwise. */
function faces(list: readonly (readonly [Vec3, Vec3, Vec3, Vec3])[]) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      list.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flat()),
      3,
    ),
  );
  geometry.computeVertexNormals();
  return geometry;
}

const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => from + index);

/** A strip between two ovals over some bays, facing out or up. */
const strip = (
  bays: readonly number[],
  low: Oval,
  lowY: (bay: number) => number,
  high: Oval,
  highY: (bay: number) => number,
) =>
  faces(
    bays.map((bay) => [
      corner(low, bay + 1, lowY(bay + 1)),
      corner(low, bay, lowY(bay)),
      corner(high, bay, highY(bay)),
      corner(high, bay + 1, highY(bay + 1)),
    ]),
  );

/** An outer wall whose storeys each start in shade under a ledge. */
const storeys = (
  bays: readonly number[],
  oval: Oval,
  levels: readonly number[],
): Part[] =>
  levels.slice(1).map((level, storey) => ({
    geometry: strip(
      bays,
      oval,
      () => levels[storey],
      oval,
      () => level,
    ),
    color: STONE,
    fade: STONE_SHADE,
  }));

/** A dark arch in the middle of a bay, standing on `y`. */
function arch(oval: Oval, bay: number, y: number): Part {
  const [ax, , az] = corner(oval, bay, 0);
  const [bx, , bz] = corner(oval, bay + 1, 0);
  const turn = Math.atan2(-(bz - az), bx - ax) + Math.PI;
  const [width, height] = [0.049, 0.063];
  const r = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-r, 0);
  shape.lineTo(r, 0);
  shape.lineTo(r, height - r);
  shape.absarc(0, height - r, r, 0, Math.PI, false);
  return {
    geometry: new THREE.ShapeGeometry(shape, 3),
    color: DARK,
    position: [
      (ax + bx) / 2 + Math.sin(turn) * 0.003,
      y,
      (az + bz) / 2 + Math.cos(turn) * 0.003,
    ],
    rotation: [0, turn, 0],
  };
}

/** An umbrella pine: a bare trunk under a flat crown. */
const pine = (x: number, z: number): Part[] => [
  {
    geometry: new THREE.CylinderGeometry(0.009, 0.013, 0.13, 4, 1, true),
    color: "#8a6248",
    position: [x, 0.105, z],
  },
  {
    geometry: new THREE.SphereGeometry(0.058, 7, 3).scale(1, 0.44, 1),
    color: PINE,
    fade: PINE_SHADE,
    position: [x, 0.178, z],
  },
];

/** An oval arena: high at the back, broken down to two storeys in front. */
export function rome(): Model {
  const flat = (y: number) => () => y;
  const all = range(0, BAYS);
  const high = range(-BROKEN, BROKEN);
  const whole = range(-WHOLE, WHOLE);
  const open = range(BROKEN, BAYS - BROKEN);
  const broken = high.filter((bay) => !whole.includes(bay));
  // Where the inside of the high wall can be seen past its sails.
  const bare = high.filter((bay) => bay >= WHOLE - 3 || bay < 3 - WHOLE);
  const levels = [0, 1, 2, 3].map((storey) => FOOT + storey * STOREY);
  const crest = (bay: number) => {
    const past = Math.max(0, Math.abs(bay) - WHOLE) / (BROKEN - WHOLE);
    return HIGH + (LOW - HIGH) * past;
  };
  return hotelModel(
    [
      // The high outer wall. Sails hide most of its inside.
      ...storeys(whole, OUTER, [...levels, HIGH]),
      {
        geometry: strip(broken, OUTER, flat(FOOT), OUTER, crest),
        color: PATCH,
        fade: PATCH_SHADE,
      },
      {
        geometry: strip(bare, OUTER_BACK, crest, OUTER_BACK, flat(LOW)),
        color: BRICK,
      },
      {
        geometry: strip(broken, OUTER, crest, OUTER_BACK, crest),
        color: SEATS,
      },
      {
        geometry: faces(
          [-1, 1].map((side) => {
            const bay = side * BROKEN;
            const ends: [Vec3, Vec3, Vec3, Vec3] = [
              corner(OUTER, bay, FOOT),
              corner(OUTER, bay, LOW),
              corner(INNER, bay, LOW),
              corner(INNER, bay, FOOT),
            ];
            return side > 0 ? ends : (ends.reverse() as typeof ends);
          }),
        ),
        color: BRICK,
      },
      // The lower ring behind it, with its rows of seats.
      ...storeys(open, INNER, [FOOT, FOOT + STOREY, LOW]),
      {
        geometry: strip(all, OUTER_BACK, flat(LOW), INNER_BACK, flat(LOW)),
        color: SEATS,
      },
      {
        geometry: strip(all, INNER_BACK, flat(LOW), ARENA, flat(FLOOR)),
        color: SEATS,
        fade: SEATS_SHADE,
      },
      ...whole.flatMap((bay) =>
        [0, 1, 2].map((row) => arch(OUTER, bay, levels[row] + 0.006)),
      ),
      ...broken.map((bay) => arch(OUTER, bay, levels[0] + 0.006)),
      ...[-WHOLE - 1, WHOLE].map((bay) => arch(OUTER, bay, levels[1] + 0.006)),
      ...open.flatMap((bay) =>
        [0, 1].map((row) => arch(INNER, bay, levels[row] + 0.006)),
      ),
      {
        geometry: new THREE.CircleGeometry(0.03, 8)
          .rotateX(-Math.PI / 2)
          .scale(1.6, 1, 1),
        color: GOLD,
        position: [0, FLOOR + 0.003, 0],
      },
      ...pine(-0.355, -0.115),
      ...pine(0.355, -0.115),
    ],
    [
      {
        geometry: new THREE.CircleGeometry(1, 14)
          .rotateX(-Math.PI / 2)
          .scale(ARENA[0] + 0.01, 1, ARENA[1] + 0.01),
        color: "#ffffff",
        position: [0, FLOOR, 0],
      },
      // The crest of the high wall, the owner's colour seen from behind.
      {
        geometry: strip(whole, OUTER, crest, OUTER_BACK, crest),
        color: "#ffffff",
      },
      // Sails shade the seats under the high wall.
      ...[0, 1].map(
        (odd): Part => ({
          geometry: strip(
            whole.filter((bay) => Math.abs(bay % 2) === odd),
            OUTER_BACK,
            flat(HIGH),
            SAIL,
            flat(HIGH - 0.1),
          ),
          color: odd ? "#ffffff" : "#d4d4d4",
        }),
      ),
    ],
  );
}
