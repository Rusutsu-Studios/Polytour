import * as THREE from "three";
import {
  BOARD_ELEVATION,
  type BoardOrientation,
  type BoardPan,
  boardViewRotation,
  frameBoard,
  initializeBoardCamera,
  nearestDiagonalYaw,
} from "./board-framing.js";
import {
  BOARD_EDGE,
  BOARD_SEAM,
  facingPlayer,
  type Vec3,
} from "./board-layout.js";

// The time left stands on the board's edge, between the two names: a small ledge
// grows out of the base at the corner nearest the player, just under the lip.
// Nothing is ever played there, so it hides no lot, pawn or die, and it moves to
// the next corner when the board turns by a quarter.

const LENGTH = 1.42;
/**
 * Height of the sloping face, from its upper edge to its lower one: no lower than
 * the bar that names another player's choice on the smallest desktop screen.
 */
const FACE = 0.34;
/** It leans back until it faces the camera squarely in the default view. */
const LEAN = BOARD_ELEVATION.default;
/** The upper edge stands clear of the corner behind it. */
const CLEARANCE = 0.01;
/** Font size of the digits, in board units. */
const LETTER = 0.3;

/** The corner of the base that is nearest the player in the default view. */
const CORNER: Vec3 = [BOARD_EDGE, BOARD_SEAM, BOARD_EDGE];
const OUT = new THREE.Vector3(1, 0, 1).normalize();
const RIGHT = new THREE.Vector3(1, 0, -1).normalize();
/** Up the face, from the player's side toward the board. */
const UP = new THREE.Vector3(0, Math.cos(LEAN), 0).addScaledVector(
  OUT,
  -Math.sin(LEAN),
);

/** A point of the ledge from its corner: along it, and down its face. */
function onFace(along: number, down: number) {
  return OUT.clone()
    .multiplyScalar(CLEARANCE)
    .addScaledVector(RIGHT, along)
    .addScaledVector(UP, -down);
}

/** Straight back from a point of the ledge to the side of the board behind it. */
function foot({ x, y, z }: THREE.Vector3) {
  return x > z ? new THREE.Vector3(0, y, z) : new THREE.Vector3(x, y, 0);
}

/**
 * The ledge at the front corner, measured from that corner: its sloping face, its
 * two ends and the flat top that joins it to both sides of the board.
 */
export function ledgeGeometry() {
  const [topLeft, topRight, lowRight, lowLeft] = [
    onFace(-LENGTH / 2, 0),
    onFace(LENGTH / 2, 0),
    onFace(LENGTH / 2, FACE),
    onFace(-LENGTH / 2, FACE),
  ];
  const middle = new THREE.Vector3();
  const quads = [
    [lowLeft, lowRight, topRight, topLeft],
    [lowRight, foot(lowRight), foot(topRight), topRight],
    [foot(lowLeft), lowLeft, topLeft, foot(topLeft)],
    [topLeft, topRight, foot(topRight), middle],
    [topLeft, middle, middle, foot(topLeft)],
  ];
  const geometry = new THREE.BufferGeometry().setFromPoints(
    quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d]),
  );
  geometry.computeVertexNormals();
  return geometry;
}

export type LedgePlace = {
  /** The corner that carries it, in the board's own frame. */
  readonly corner: Vec3;
  /** Its turn around the board's axis. */
  readonly rotation: number;
};

/** The corner nearest the player; while the board is held, the nearest to it. */
export function ledgePlace(yaw: number): LedgePlace {
  const quarter = nearestDiagonalYaw(yaw);
  return { corner: facingPlayer(CORNER, quarter), rotation: -quarter };
}

/** Grown on a small board, so its digits keep this many pixels. */
export function ledgeScale(width: number, unitsPerPixel: number) {
  return Math.max(1, ((width < 700 ? 13 : 18) * unitsPerPixel) / LETTER);
}

export type LedgePrint = {
  /** The middle of the face, in the board's own frame. */
  readonly spot: THREE.Vector3;
  /** Font size in board units. */
  readonly letter: number;
  /** The first four values of a CSS `matrix` that lays text on the face. */
  readonly matrix: readonly [number, number, number, number];
};

const { matrixWorld } = initializeBoardCamera(new THREE.OrthographicCamera());
const SCREEN_RIGHT = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 0);
const SCREEN_UP = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 1);

/** Where page text lies on the ledge, for any angle of the board. */
export function ledgePrint(
  orientation: BoardOrientation,
  scale: number,
): LedgePrint {
  const { corner, rotation } = ledgePlace(orientation.yaw);
  const turn = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    rotation,
  );
  const view = boardViewRotation(orientation).multiply(turn);
  const right = RIGHT.clone().applyQuaternion(view);
  const up = UP.clone().applyQuaternion(view);
  return {
    spot: onFace(0, FACE / 2)
      .multiplyScalar(scale)
      .applyQuaternion(turn)
      .add(new THREE.Vector3(...corner)),
    letter: LETTER * scale,
    matrix: [
      right.dot(SCREEN_RIGHT),
      -right.dot(SCREEN_UP),
      -up.dot(SCREEN_RIGHT),
      up.dot(SCREEN_UP),
    ],
  };
}

export type LedgeView = {
  readonly width: number;
  readonly height: number;
  readonly zoom: number;
  readonly pan: BoardPan;
  readonly orientation: BoardOrientation;
  /** The size of the ledge, from `ledgeScale`. */
  readonly scale: number;
  /** The zoom of the page's HUD, which sets the bands around the board. */
  readonly ui: number;
};

/**
 * Where the digits lie on the page, in pixels from the board's own canvas. Null
 * when a close or overhead view leaves the front corner outside the screen.
 */
export function ledgeOnPage({
  width,
  height,
  zoom,
  pan,
  orientation,
  scale,
  ui,
}: LedgeView) {
  if (!width || !height) return null;
  const camera = initializeBoardCamera(new THREE.OrthographicCamera());
  const rotation = boardViewRotation(orientation);
  const { unitsPerPixel } = frameBoard(
    camera,
    width,
    height,
    false,
    zoom,
    pan,
    ui,
    rotation,
  );
  const { spot, letter, matrix } = ledgePrint(orientation, scale);
  const point = spot.applyQuaternion(rotation).project(camera);
  const left = ((point.x + 1) * width) / 2;
  const top = ((1 - point.y) * height) / 2;
  const fontSize = letter / unitsPerPixel;
  if (
    Math.abs(left - width / 2) > width / 2 - fontSize * 2 ||
    Math.abs(top - height / 2) > height / 2 - fontSize / 2
  )
    return null;
  return { left, top, fontSize, matrix };
}
