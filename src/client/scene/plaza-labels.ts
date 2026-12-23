import * as THREE from "three";
import {
  BOARD_ELEVATION,
  type BoardOrientation,
  boardViewRotation,
  initializeBoardCamera,
} from "./board-framing.js";
import { facingPlayer, LAWN_TOP, type Vec2 } from "./board-layout.js";
import {
  CLOCK_PRINT,
  DICE_REST,
  DIE_WIDTH,
  TOTAL_SIZE,
} from "./town-layout.js";

// Two labels share the plaza with the resting dice: the time left, painted on
// the paving in front of them, and the total of the roll, floating over the gap
// between them. Like the dice, both keep facing the player as the board turns.

const TOTAL_GAP = 0.06;

const { matrixWorld } = initializeBoardCamera(new THREE.OrthographicCamera());
const SCREEN_RIGHT = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 0);
const SCREEN_UP = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 1);

export type ClockPrint = {
  /** Middle of the upper edge of the digits, in the board's own frame. */
  readonly spot: THREE.Vector3;
  /** Font size in board units. */
  readonly letter: number;
  /** Height of the letters on screen, for a font drawn at its full height. */
  readonly squash: number;
};

/**
 * The time lies on the ground, so it shortens like the paving under it. Its
 * letters are drawn taller than usual, like the words on a road, which makes
 * them read normally from the default view.
 */
export function clockPrint(orientation: BoardOrientation): ClockPrint {
  const { spot, letter, stretch, flattest } = CLOCK_PRINT;
  const [x, y, z] = facingPlayer([spot, LAWN_TOP, spot], orientation.yaw);
  return {
    spot: new THREE.Vector3(x, y, z),
    letter,
    squash: Math.max(
      flattest,
      stretch * Math.sin(BOARD_ELEVATION.default + orientation.pitch),
    ),
  };
}

/** The highest point of an edge within `half` of the middle, on screen. */
function edgeTop(a: Vec2, b: Vec2, half: number) {
  const [[ax, ay], [bx, by]] = a[0] <= b[0] ? [a, b] : [b, a];
  if (ax > half || bx < -half) return Number.NEGATIVE_INFINITY;
  if (ax === bx) return Math.max(ay, by);
  const at = (x: number) => ay + ((x - ax) / (bx - ax)) * (by - ay);
  return Math.max(at(Math.max(ax, -half)), at(Math.min(bx, half)));
}

/**
 * The top of the resting dice within `half` of the middle, above the ground
 * between them. They keep facing the player, so only the board's tilt matters.
 */
function diceTop(tilt: THREE.Quaternion, half: number) {
  const reach = DIE_WIDTH / 2;
  let top = Number.NEGATIVE_INFINITY;
  for (const [x, z] of DICE_REST) {
    // From above, the upper outline of a die is made of its top face's edges.
    const face = [
      [x - reach, z - reach],
      [x + reach, z - reach],
      [x + reach, z + reach],
      [x - reach, z + reach],
    ].map(([cx, cz]): Vec2 => {
      const corner = new THREE.Vector3(cx, DIE_WIDTH, cz).applyQuaternion(tilt);
      return [corner.dot(SCREEN_RIGHT), corner.dot(SCREEN_UP)];
    });
    for (const [index, corner] of face.entries())
      top = Math.max(top, edgeTop(corner, face[(index + 1) % 4], half));
  }
  return top;
}

/**
 * The middle of the dice total, in the board's own frame. It draws over the
 * scene at a size that no angle changes, so it is raised on screen until it
 * clears both dice, whatever the tilt.
 */
export function totalSpot(orientation: BoardOrientation): THREE.Vector3 {
  const tilt = boardViewRotation({ ...orientation, yaw: 0 });
  const height = diceTop(tilt, TOTAL_SIZE / 2) + TOTAL_GAP + TOTAL_SIZE / 2;
  const up = SCREEN_UP.clone().applyQuaternion(
    boardViewRotation(orientation).invert(),
  );
  return new THREE.Vector3(0, LAWN_TOP, 0).addScaledVector(up, height);
}
