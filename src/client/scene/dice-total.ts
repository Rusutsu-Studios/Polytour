import * as THREE from "three";
import {
  type BoardOrientation,
  boardViewRotation,
  initializeBoardCamera,
} from "./board-framing.js";
import { LAWN_TOP, type Vec2 } from "./board-layout.js";
import { DICE_REST, DIE_WIDTH, TOTAL_SIZE } from "./lawn-layout.js";

// The dice total faces the camera and draws over the scene, at a size that no
// angle changes. Tilting the board toward an overhead view moves a fixed point
// above the dice down onto them, so its height is set on screen for each angle.

/** Room between the total and the dice below it, in board units. */
export const TOTAL_GAP = 0.1;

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

/**
 * The top of the resting dice behind the total, above the middle of the lawn.
 * The dice keep facing the player as the board turns, so only its tilt matters.
 */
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
      top = Math.max(
        top,
        edgeTop(corner, face[(index + 1) % 4], TOTAL_SIZE / 2),
      );
  }
  return top;
}

/** The middle of the total in the board's own frame, before its rotation. */
export function diceTotalSpot(orientation: BoardOrientation) {
  const height =
    diceTop(boardViewRotation({ ...orientation, yaw: 0 })) +
    TOTAL_GAP +
    TOTAL_SIZE / 2;
  const up = SCREEN_UP.clone().applyQuaternion(
    boardViewRotation(orientation).invert(),
  );
  return new THREE.Vector3(0, LAWN_TOP, 0).addScaledVector(up, height);
}
