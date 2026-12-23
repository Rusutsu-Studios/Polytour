import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  BOARD_ELEVATION,
  boardViewRotation,
  initializeBoardCamera,
} from "./board-framing.js";
import { facingPlayer, LAWN_TOP, type Vec3 } from "./board-layout.js";
import { diceTotalSpot, TOTAL_GAP } from "./dice-total.js";
import { DICE_REST, DIE_WIDTH, TOTAL_SIZE } from "./lawn-layout.js";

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
  // The four resting sides, and halfway between two of them.
  it.each([0, 45, 90, 180, 270])(
    "stands over the dice with the board turned %i degrees",
    (degrees) => {
      const yaw = THREE.MathUtils.degToRad(degrees);
      for (const pitch of PITCHES) {
        const rotation = boardViewRotation({ yaw, pitch });
        const seen = (point: Vec3) =>
          new THREE.Vector3(...point)
            .applyQuaternion(rotation)
            .applyMatrix4(matrixWorldInverse);
        const total = seen(diceTotalSpot({ yaw, pitch }).toArray());
        const foot = seen([0, LAWN_TOP, 0]);
        expect(total.x).toBeCloseTo(foot.x, 6);
        // Never far away from them either.
        expect(total.y - foot.y).toBeLessThan(2);
        const under = DICE_TOPS.map((point) =>
          seen(facingPlayer(point, yaw)),
        ).filter(({ x }) => Math.abs(x - total.x) <= TOTAL_SIZE / 2);
        const free =
          total.y - TOTAL_SIZE / 2 - Math.max(...under.map(({ y }) => y));
        expect(free).toBeGreaterThan(TOTAL_GAP - 1e-6);
      }
    },
  );
});
