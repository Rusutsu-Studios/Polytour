import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  BOARD_ELEVATION,
  boardViewRotation,
  initializeBoardCamera,
} from "./board-framing.js";
import { facingPlayer, LAWN_TOP, type Vec3 } from "./board-layout.js";
import { TOTAL_GAP, totalSpot } from "./dice-total.js";
import { DICE_REST, DIE_WIDTH, TOTAL_SIZE } from "./town-layout.js";

const { matrixWorldInverse } = initializeBoardCamera(
  new THREE.OrthographicCamera(),
);
const steps = (from: number, to: number, count: number) =>
  Array.from(
    { length: count + 1 },
    (_, step) => from + ((to - from) * step) / count,
  );
const PITCHES = steps(
  BOARD_ELEVATION.min - BOARD_ELEVATION.default,
  BOARD_ELEVATION.max - BOARD_ELEVATION.default,
  16,
);

/** A grid over the top face of both resting dice, as the player faces them. */
const DICE_TOPS = DICE_REST.flatMap(([x, z]) =>
  steps(-0.5, 0.5, 24).flatMap((i) =>
    steps(-0.5, 0.5, 24).map(
      (j): Vec3 => [x + i * DIE_WIDTH, LAWN_TOP + DIE_WIDTH, z + j * DIE_WIDTH],
    ),
  ),
);

describe("dice total", () => {
  it.each(steps(-Math.PI, Math.PI, 4))(
    "stands over the dice in front of the player at a yaw of %f",
    (yaw) => {
      for (const pitch of PITCHES) {
        const rotation = boardViewRotation({ yaw, pitch });
        const onScreen = (point: THREE.Vector3) =>
          point.applyQuaternion(rotation).applyMatrix4(matrixWorldInverse);
        // The dice turn to face the player; the total has the board's own frame.
        const seen = (point: Vec3) =>
          onScreen(new THREE.Vector3(...facingPlayer(point, yaw)));
        const total = onScreen(totalSpot({ yaw, pitch }));
        const foot = seen([0, LAWN_TOP, 0]);
        expect(total.x).toBeCloseTo(foot.x, 6);
        // Never far away from them either.
        expect(total.y - foot.y).toBeLessThan(2);
        const under = DICE_TOPS.map(seen).filter(
          ({ x }) => Math.abs(x - total.x) <= TOTAL_SIZE / 2,
        );
        const free =
          total.y - TOTAL_SIZE / 2 - Math.max(...under.map(({ y }) => y));
        expect(free).toBeGreaterThan(TOTAL_GAP - 1e-6);
      }
    },
  );
});
