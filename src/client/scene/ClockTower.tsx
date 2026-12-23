import { useEffect, useMemo } from "react";
import * as THREE from "three";
import {
  clockHands,
  type MatchClockState,
  useRemainingSeconds,
} from "../ui/match-clock.js";
import { bake, type Part } from "./bake.js";
import { LAWN_TOP } from "./board-layout.js";
import { SHADES } from "./toon.js";
import { CLOCK_TOWER } from "./town-layout.js";
import { useDisposable } from "./use-disposable.js";

// The clock tower in the middle of the plaza. `ClockSign` writes the time left
// over its head as page text; the model has no digits of its own, so it is
// complete without them in a lobby preview.

const IVORY = "#fff6e2";
const STONE = "#ead9b8";
const CORAL = "#e2574a";
const GOLD = "#ffc83d";
const DIAL = "#fffdf5";
const GLASS = "#4f9fbd";
const INK = "#163e4d";

const { shaft, head, roof, height } = CLOCK_TOWER;

/** Four faces, so one looks at the camera at every quarter turn of the board. */
const FACES = [0, 1, 2, 3].map((face) => Math.PI / 4 + (face * Math.PI) / 2);
/** Half the width of the square block that holds the dials. */
const BLOCK = shaft.radius * Math.SQRT1_2;
const DIAL_Y = 0.8;
const DIAL_RADIUS = 0.142;

/** An eight-sided drum with flat faces, one of them toward the camera. */
function drum(top: number, bottom: number, from: number, to: number) {
  const geometry = new THREE.CylinderGeometry(top, bottom, to - from, 8)
    .rotateY(Math.PI / 8)
    .translate(0, (from + to) / 2, 0)
    .toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

/** A square block turned toward the camera like the dials. */
function block(half: number, from: number, to: number) {
  return new THREE.BoxGeometry(half * 2, to - from, half * 2)
    .rotateY(Math.PI / 4)
    .translate(0, (from + to) / 2, 0);
}

/** Places a part drawn facing +z on one face, `out` from the middle. */
function onFace(yaw: number, y: number, out: number, turn = 0) {
  return new THREE.Matrix4()
    .makeRotationY(yaw)
    .multiply(new THREE.Matrix4().makeTranslation(0, y, out))
    .multiply(new THREE.Matrix4().makeRotationZ(-turn));
}

function disc(radius: number, depth: number) {
  return new THREE.CylinderGeometry(radius, radius, depth, 24).rotateX(
    Math.PI / 2,
  );
}

function towerGeometry() {
  const belfry = head.radius * 0.76;
  const window = belfry * Math.cos(Math.PI / 8);
  const top = head.top;
  return bake([
    { geometry: drum(0.205, shaft.radius, 0, 0.05), color: STONE },
    { geometry: drum(0.175, 0.19, 0.05, 0.1), color: STONE },
    {
      geometry: drum(0.13, 0.155, 0.1, 0.6),
      color: IVORY,
      fade: "#f3e2bf",
    },
    { geometry: drum(0.16, 0.135, 0.57, 0.625), color: GOLD },
    { geometry: block(BLOCK, 0.625, 0.965), color: IVORY },
    ...FACES.flatMap((yaw): Part[] => [
      {
        geometry: disc(DIAL_RADIUS, 0.02),
        color: GOLD,
        matrix: onFace(yaw, DIAL_Y, BLOCK),
      },
      // The belfry's arched windows, over each dial.
      {
        geometry: new THREE.PlaneGeometry(0.11, 0.2),
        color: GLASS,
        matrix: onFace(yaw, shaft.height + 0.2, window + 0.004),
      },
      {
        geometry: new THREE.CircleGeometry(0.055, 12, 0, Math.PI),
        color: GLASS,
        matrix: onFace(yaw, shaft.height + 0.3, window + 0.004),
      },
    ]),
    { geometry: block(BLOCK + 0.012, 0.955, shaft.height), color: CORAL },
    {
      geometry: drum(belfry, belfry, shaft.height, top - 0.05),
      color: IVORY,
      fade: "#efe6d4",
    },
    {
      geometry: drum(head.radius, belfry, shaft.height, shaft.height + 0.05),
      color: GOLD,
    },
    { geometry: drum(head.radius, belfry, top - 0.06, top), color: GOLD },
    {
      geometry: drum(0.02, roof.radius, top, height - 0.13),
      color: CORAL,
      fade: "#c9443a",
    },
    {
      geometry: new THREE.SphereGeometry(0.04, 12, 8),
      color: GOLD,
      position: [0, height - 0.11, 0],
    },
    {
      geometry: new THREE.ConeGeometry(0.018, 0.09, 8),
      color: GOLD,
      position: [0, height - 0.045, 0],
    },
  ]);
}

/** The four dials with their hour and minute hands. */
function dialsGeometry({ hour, minute }: ReturnType<typeof clockHands>) {
  const hand = (width: number, length: number) =>
    new THREE.BoxGeometry(width, length, 0.008).translate(
      0,
      length / 2 - 0.012,
      0,
    );
  return bake(
    FACES.flatMap((yaw): Part[] => [
      {
        geometry: disc(DIAL_RADIUS - 0.02, 0.02),
        color: DIAL,
        matrix: onFace(yaw, DIAL_Y, BLOCK + 0.006),
      },
      {
        geometry: hand(0.032, 0.075),
        color: INK,
        matrix: onFace(yaw, DIAL_Y, BLOCK + 0.021, hour),
      },
      {
        geometry: hand(0.022, 0.112),
        color: INK,
        matrix: onFace(yaw, DIAL_Y, BLOCK + 0.027, minute),
      },
    ]),
  );
}

/**
 * Every graphics level keeps the tower, because it carries the match timer.
 * Its hands move once a minute, so it never keeps the board rendering.
 */
export default function ClockTower({
  clock,
}: {
  /** Null in a lobby preview: both hands wait at twelve. */
  clock: MatchClockState | null;
}) {
  const tower = useDisposable(towerGeometry);
  const minutes = useRemainingSeconds(clock, 60);
  const dials = useMemo(() => dialsGeometry(clockHands(minutes)), [minutes]);
  useEffect(() => () => dials.dispose(), [dials]);
  return (
    <group position={[0, LAWN_TOP, 0]}>
      <mesh geometry={tower} castShadow receiveShadow>
        <meshToonMaterial gradientMap={SHADES} vertexColors />
      </mesh>
      {/* Unlit: a dial in the shade of a die still reads at a glance. */}
      <mesh geometry={dials}>
        <meshBasicMaterial vertexColors toneMapped={false} />
      </mesh>
    </group>
  );
}
