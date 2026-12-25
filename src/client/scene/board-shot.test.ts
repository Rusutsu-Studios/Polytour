import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BOARD_SIZE } from "../../shared/board/index.js";
import {
  type BoardRoom,
  boardLean,
  boardViewRotation,
  CENTERED_BOARD,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import { LOT_TOP, LOT_WIDTH, tileCenter } from "./board-layout.js";
import {
  BOARD_SHOT,
  type Glide,
  glide,
  type RestingView,
  ShotView,
  shotZoom,
} from "./board-shot.js";

/** Screens held in the hand, with what each page leaves to its board. */
const SCREENS: readonly [number, number, BoardRoom | null][] = [
  [390, 844, { top: 80, right: 4, bottom: 130, left: 4 }],
  [844, 390, { top: 4, right: 250, bottom: 4, left: 4 }],
  [768, 1024, { top: 80, right: 4, bottom: 130, left: 4 }],
  [1024, 768, null],
  [1180, 820, null],
];

function resting(
  [width, height, room]: (typeof SCREENS)[number],
  zoom = 1,
  pan = CENTERED_BOARD,
): RestingView {
  const camera = initializeBoardCamera(new THREE.OrthographicCamera());
  const rotation = boardViewRotation({
    yaw: 0,
    pitch: boardLean(width, height, room),
  });
  const rest = frameBoard(
    camera,
    width,
    height,
    false,
    zoom,
    pan,
    1,
    rotation,
    room,
  );
  return { camera, rotation, zoom, pan: rest.pan, frame: rest.frame };
}
/** Where a spot of the board stands on the glass. */
function onGlass(
  { camera, frame, rotation }: RestingView,
  x: number,
  z: number,
) {
  const spot = new THREE.Vector3(x, LOT_TOP, z)
    .applyQuaternion(rotation)
    .project(camera);
  return {
    x: ((spot.x + 1) * frame.width) / 2,
    y: ((1 - spot.y) * frame.height) / 2,
  };
}
const lens = ({
  left,
  right,
  top,
  bottom,
  zoom,
}: THREE.OrthographicCamera) => ({
  left,
  right,
  top,
  bottom,
  zoom,
});

describe("close-up of the board", () => {
  it("makes a space wide enough to read, within its zooms", () => {
    for (const screen of SCREENS) {
      const { frame } = resting(screen);
      const zoom = shotZoom(frame, 1);
      expect(zoom).toBeGreaterThanOrEqual(BOARD_SHOT.min);
      expect(zoom).toBeLessThanOrEqual(BOARD_SHOT.max);
      const lot = (LOT_WIDTH / frame.unitsPerPixel) * zoom;
      expect(lot).toBeGreaterThan(BOARD_SHOT.lot * 0.9);
    }
  });

  it("never shows less closely than the player already does", () => {
    const { frame } = resting(SCREENS[0], 2);
    expect(shotZoom(frame, 2)).toBe(2);
  });

  it("starts from the player's own view and goes back to it", () => {
    for (const screen of SCREENS) {
      const rest = resting(screen, 1.4, { x: 1.2, y: -0.4 });
      const before = lens(rest.camera);
      const view = new ShotView();
      view.aim(rest, ...tileCenter(12), 0);
      expect(lens(rest.camera)).toEqual(before);
      view.aim(rest, ...tileCenter(12), 1);
      expect(lens(rest.camera)).not.toEqual(before);
      view.aim(rest, ...tileCenter(12), 0, 0.016);
      expect(lens(rest.camera)).toEqual(before);
    }
  });

  it("keeps every space where the page leaves room for the board", () => {
    for (const screen of SCREENS) {
      const rest = resting(screen);
      const { middle, available } = rest.frame;
      const view = new ShotView();
      for (let tile = 0; tile < BOARD_SIZE; tile++) {
        const [x, z] = tileCenter(tile);
        view.aim(rest, x, z, 1);
        const spot = onGlass(rest, x, z);
        expect(Math.abs(spot.x - middle.x)).toBeLessThan(available.x / 2);
        expect(Math.abs(spot.y - middle.y)).toBeLessThan(available.y / 2);
      }
    }
  });

  it("goes after a pawn the same way at any number of frames a second", () => {
    const run = (frames: number) => {
      const value: Glide = { at: 0, speed: 0 };
      for (let frame = 0; frame < frames; frame++)
        glide(value, 5, 0.4 / frames);
      return value.at;
    };
    expect(run(12)).toBeCloseTo(run(48), 9);
    expect(run(48)).toBeGreaterThan(4);
    expect(run(48)).toBeLessThan(5);
  });

  it("sets off without a jerk", () => {
    const value: Glide = { at: 0, speed: 0 };
    glide(value, 10, 1 / 60);
    const first = value.at;
    glide(value, 10, 1 / 60);
    expect(first).toBeLessThan((value.at - first) / 2);
  });
});
