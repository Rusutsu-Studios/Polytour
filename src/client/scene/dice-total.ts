import * as THREE from "three";
import { boardViewRotation, initializeBoardCamera } from "./board-framing.js";
import { LAWN_TOP, type Vec2 } from "./board-layout.js";
import { DICE_REST, DIE_WIDTH } from "./town-layout.js";

// The total stands over the resting dice, facing the camera and drawn over the
// scene. Tilting the board toward an overhead view flattens whatever is fixed
// above them, so a fixed point would slide down onto the dice. Its height is
// therefore set on screen, for each tilt.

/** Side of the scoreboard with the dice total, in board units. */
export const TOTAL_SIZE = 0.7;
/** Height of its middle above the lawn, in the views that leave it room. */
const TOTAL_HEIGHT = 1.45;
/** Free space kept between the total and the dice below it, on screen. */
export const TOTAL_GAP = 0.08;

const { matrixWorld } = initializeBoardCamera(new THREE.OrthographicCamera());
const SCREEN_RIGHT = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 0);
const SCREEN_UP = new THREE.Vector3().setFromMatrixColumn(matrixWorld, 1);

/** The highest point of an edge within `half` of the middle, on screen. */
function edgeTop(a: Vec2, b: Vec2, half: number) {
  const [[ax, ay], [bx, by]] = a[0] <= b[0] ? [a, b] : [b, a];
  if (ax > half || bx < -half) return Number.NEGATIVE_INFINITY;
  if (ax === bx) return Math.max(ay, by);
  const at = (x: number) => ay + ((x - ax) / (bx - ax)) * (by - ay);
  return Math.max(at(Math.max(ax, -half)), at(Math.min(bx, half)));
}

/** The top of the resting dice behind the total, above the middle of the lawn. */
function diceTop(tilt: THREE.Quaternion) {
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
      top = Math.max(top, edgeTop(corner, face[(index + 1) % 4], TOTAL_SIZE / 2));
  }
  return top;
}

/**
 * The middle of the dice total at this tilt of the board, in the frame of the
 * dice: they face the player on every side of the board, and so does the total.
 */
export function diceTotalSpot(pitch: number) {
  const tilt = boardViewRotation({ yaw: 0, pitch });
  const upright = new THREE.Vector3(0, 1, 0).applyQuaternion(tilt);
  const height = Math.max(
    TOTAL_HEIGHT * upright.dot(SCREEN_UP),
    diceTop(tilt) + TOTAL_GAP + TOTAL_SIZE / 2,
  );
  const up = SCREEN_UP.clone().applyQuaternion(tilt.invert());
  return new THREE.Vector3(0, LAWN_TOP, 0).addScaledVector(up, height);
}
