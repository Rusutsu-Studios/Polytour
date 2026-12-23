import * as THREE from "three";
import {
  type BoardOrientation,
  boardViewRotation,
  initializeBoardCamera,
} from "./board-framing.js";
import { LAWN_TOP, type Vec2 } from "./board-layout.js";
import {
  CLOCK_TOWER,
  DICE_REST,
  DIE_WIDTH,
  SIGN_ROOM,
  TOTAL_SIZE,
} from "./town-layout.js";

// Two labels stand over the clock tower: the sign with the time left, and the
// dice total. Both face the camera and draw over the scene, at a size that no
// angle changes. Tilting the board toward an overhead view flattens the tower
// under them, so points fixed on the tower would slide together and down over
// the dice. Their heights are therefore set on screen, for each angle.

/** Letter height of the sign in board units, so it grows with the board. */
const LETTER = 0.29;
const DICE_GAP = 0.02;
const TOTAL_GAP = 0.08;

const { matrixWorld } = initializeBoardCamera(new THREE.OrthographicCamera());
const SCREEN_RIGHT = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 0);
const SCREEN_UP = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 1);

/** Points in the board's own frame, before the player's rotation. */
export type TowerLabels = {
  /** The middle of the sign's lower edge. */
  readonly sign: THREE.Vector3;
  /** The middle of the dice total. */
  readonly total: THREE.Vector3;
};

/** The sign's letter height in board units. It stays legible on a small board. */
export function signLetter(width: number, unitsPerPixel: number) {
  return Math.max(LETTER, (width < 700 ? 13 : 18) * unitsPerPixel);
}

/** The time from which the sign shows one more digit, in seconds. */
export const TEN_HOURS = 36_000;

/** Half the width of the sign with this time left, in letters. */
export function signHalf(seconds: number | null) {
  const wider = seconds !== null && seconds >= TEN_HOURS;
  return SIGN_ROOM.half + (wider ? SIGN_ROOM.digit : 0);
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
 * The top of the resting dice behind the sign, above the tower's foot. The dice
 * keep facing the player as the board turns, so only its tilt matters.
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
 * The sign hangs at its place on the tower and climbs only when a die would
 * reach it; the total stands over the roof and always clears the sign.
 */
export function towerLabels(
  orientation: BoardOrientation,
  letter: number,
  half: number = SIGN_ROOM.half,
): TowerLabels {
  const rotation = boardViewRotation(orientation);
  const tilt = boardViewRotation({ ...orientation, yaw: 0 });
  // How tall one board unit of the tower looks at this angle.
  const upright = new THREE.Vector3(0, 1, 0)
    .applyQuaternion(rotation)
    .dot(SCREEN_UP);
  const sign = Math.max(
    CLOCK_TOWER.sign * upright,
    diceTop(tilt, half * letter) + DICE_GAP,
  );
  const total = Math.max(
    (CLOCK_TOWER.height + TOTAL_SIZE / 2) * upright,
    sign + SIGN_ROOM.height * letter + TOTAL_GAP + TOTAL_SIZE / 2,
  );
  const up = SCREEN_UP.clone().applyQuaternion(rotation.invert());
  const above = (height: number) =>
    new THREE.Vector3(0, LAWN_TOP, 0).addScaledVector(up, height);
  return { sign: above(sign), total: above(total) };
}
