import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { clockText } from "../ui/match-clock.js";
import {
  BOARD_ELEVATION,
  boardViewRotation,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import { facingPlayer, LAWN_TOP } from "./board-layout.js";
import {
  signHalf,
  signLetter,
  TEN_HOURS,
  towerLabels,
} from "./tower-labels.js";
import {
  CLOCK_TOWER,
  DICE_REST,
  DIE_WIDTH,
  SIGN_ROOM,
  TOTAL_SIZE,
} from "./town-layout.js";

const camera = initializeBoardCamera(new THREE.OrthographicCamera());
const LOWEST = BOARD_ELEVATION.min - BOARD_ELEVATION.default;
const OVERHEAD = BOARD_ELEVATION.max - BOARD_ELEVATION.default;
const steps = (from: number, to: number, count: number) =>
  Array.from(
    { length: count + 1 },
    (_, step) => from + ((to - from) * step) / count,
  );
const PITCHES = [...steps(LOWEST, 0, 4), ...steps(0, OVERHEAD, 10).slice(1)];
const YAWS = steps(-Math.PI, Math.PI, 48);

/** A board point as the camera sees it, in board units from the tower's foot. */
function seen(rotation: THREE.Quaternion, point: THREE.Vector3) {
  const onScreen = (value: THREE.Vector3) =>
    value
      .clone()
      .applyQuaternion(rotation)
      .applyMatrix4(camera.matrixWorldInverse);
  const foot = onScreen(new THREE.Vector3(0, LAWN_TOP, 0));
  const { x, y } = onScreen(point).sub(foot);
  return { x, y };
}

/** A grid over the top face of both resting dice, as the player faces them. */
const DICE_TOPS = DICE_REST.flatMap(([x, z]) =>
  steps(-0.5, 0.5, 24).flatMap((i) =>
    steps(-0.5, 0.5, 24).map(
      (j) =>
        [x + i * DIE_WIDTH, LAWN_TOP + DIE_WIDTH, z + j * DIE_WIDTH] as const,
    ),
  ),
);

function view(yaw: number, pitch: number, letter: number, seconds = 7_200) {
  const rotation = boardViewRotation({ yaw, pitch });
  const { sign, total } = towerLabels(
    { yaw, pitch },
    letter,
    signHalf(seconds),
  );
  return { rotation, sign: seen(rotation, sign), total: seen(rotation, total) };
}

describe("labels over the clock tower", () => {
  it.each([
    [1280, 720, "2:00:00", 7_200],
    [1920, 1080, "2:00:00", 7_200],
    [1024, 640, "2:00:00", 7_200],
    [640, 480, "2:00:00", 7_200],
    // The longest match, a whole day, has one more digit.
    [1280, 720, "24:00:00", 86_400],
    [1920, 1080, "24:00:00", 86_400],
    [1024, 640, "24:00:00", 86_400],
    [640, 480, "24:00:00", 86_400],
  ])(
    "keep the total, the timer and the dice apart at every angle on %i x %i at %s",
    (width, height, time, seconds) => {
      expect(clockText(seconds)).toBe(time);
      const half =
        SIGN_ROOM.half + (time.length - "2:00:00".length) * SIGN_ROOM.digit;
      const { unitsPerPixel } = frameBoard(
        initializeBoardCamera(new THREE.OrthographicCamera()),
        width,
        height,
        false,
        1,
      );
      const letter = signLetter(width, unitsPerPixel);
      expect(letter / unitsPerPixel).toBeGreaterThanOrEqual(
        width < 700 ? 13 : 18,
      );
      let overDice = Number.POSITIVE_INFINITY;
      let overSign = Number.POSITIVE_INFINITY;
      for (const pitch of PITCHES)
        for (const yaw of YAWS) {
          const { rotation, sign, total } = view(yaw, pitch, letter, seconds);
          expect(sign.x).toBeCloseTo(0, 6);
          expect(total.x).toBeCloseTo(0, 6);
          for (const top of DICE_TOPS) {
            const { x, y } = seen(
              rotation,
              new THREE.Vector3(...facingPlayer(top, yaw)),
            );
            if (Math.abs(x) <= half * letter)
              overDice = Math.min(overDice, sign.y - y);
          }
          overSign = Math.min(
            overSign,
            total.y - TOTAL_SIZE / 2 - (sign.y + SIGN_ROOM.height * letter),
          );
        }
      expect(overDice).toBeGreaterThan(0);
      expect(overSign).toBeGreaterThan(0.05);
    },
  );

  it("stay at their places on the tower in the default view", () => {
    const { rotation, sign, total } = view(0, 0, signLetter(1280, 0));
    const onTower = (height: number) =>
      seen(rotation, new THREE.Vector3(0, LAWN_TOP + height, 0)).y;
    expect(sign.y).toBeCloseTo(onTower(CLOCK_TOWER.sign), 6);
    expect(total.y).toBeCloseTo(
      onTower(CLOCK_TOWER.height + TOTAL_SIZE / 2),
      6,
    );
  });

  it("make room for one more digit from ten hours on only", () => {
    for (const seconds of [null, 0, 7_200, TEN_HOURS - 1])
      expect(signHalf(seconds)).toBe(SIGN_ROOM.half);
    for (const seconds of [TEN_HOURS, 86_400])
      expect(signHalf(seconds)).toBeGreaterThan(SIGN_ROOM.half);
    expect(clockText(TEN_HOURS - 1)).toBe("9:59:59");
    expect(clockText(TEN_HOURS)).toBe("10:00:00");
  });

  it("follow a drag without a jump", () => {
    const letter = signLetter(1280, 0);
    const degree = Math.PI / 180;
    let previous = view(-Math.PI, OVERHEAD, letter);
    for (let step = 1; step <= 360; step++) {
      const next = view(-Math.PI + step * degree, OVERHEAD, letter);
      expect(Math.abs(next.sign.y - previous.sign.y)).toBeLessThan(0.04);
      previous = next;
    }
    previous = view(0, LOWEST, letter);
    for (let pitch = LOWEST; pitch <= OVERHEAD; pitch += degree) {
      const next = view(0, pitch, letter);
      expect(Math.abs(next.sign.y - previous.sign.y)).toBeLessThan(0.04);
      expect(Math.abs(next.total.y - previous.total.y)).toBeLessThan(0.05);
      previous = next;
    }
  });
});
