import * as THREE from "three";
import {
  aimBoardCamera,
  type BoardFrame,
  type BoardPan,
  boardPanLimit,
} from "./board-framing.js";
import { LOT_TOP, LOT_WIDTH } from "./board-layout.js";

/**
 * A close-up: on a phone or a tablet the board comes closer to what happens on
 * it, and goes back by itself. It lies over the player's own view and never
 * changes it.
 */
export const BOARD_SHOT = {
  /** How wide a space becomes on the glass, in CSS pixels, within these zooms. */
  lot: 46,
  min: 1.25,
  max: 1.9,
  /** Seconds to come closer, to look at the end of it, and to go back. */
  come: 0.45,
  hold: 0.45,
  back: 0.5,
  /** Somebody needs the whole board now. */
  letGo: 0.25,
  /** How briskly the view goes after a pawn, per second. */
  pace: 10,
} as const;

/** The player's own view, that a close-up starts from and goes back to. */
export type RestingView = {
  readonly camera: THREE.OrthographicCamera;
  readonly frame: BoardFrame;
  readonly zoom: number;
  readonly pan: BoardPan;
  readonly rotation: THREE.Quaternion;
};

/** How close the board comes: never further than the player's own view. */
export function shotZoom({ unitsPerPixel }: BoardFrame, own: number) {
  const lot = LOT_WIDTH / unitsPerPixel;
  return Math.max(
    own,
    THREE.MathUtils.clamp(BOARD_SHOT.lot / lot, BOARD_SHOT.min, BOARD_SHOT.max),
  );
}

/** A value that runs after another one without a jerk. */
export type Glide = { at: number; speed: number };

/** A critically damped spring: the same way at 30 or at 120 frames a second. */
export function glide(value: Glide, to: number, seconds: number) {
  const { pace } = BOARD_SHOT;
  const gap = value.at - to;
  const push = value.speed + pace * gap;
  const fade = Math.exp(-pace * seconds);
  value.at = to + (gap + push * seconds) * fade;
  value.speed = (value.speed - pace * push * seconds) * fade;
}

/** Where the camera looks during a close-up. Nothing here allocates. */
export class ShotView {
  private readonly spot = new THREE.Vector3();
  private readonly pan = {
    x: { at: 0, speed: 0 },
    y: { at: 0, speed: 0 },
  };

  /**
   * Shows the spot of the board at `x`, `z`: `mix` goes from the player's own
   * view (0) to the close one (1). Without `seconds` the close view is there at
   * once, with them it glides from the last spot.
   */
  aim(
    { camera, frame, zoom, pan, rotation }: RestingView,
    x: number,
    z: number,
    mix: number,
    seconds?: number,
  ) {
    const close = shotZoom(frame, zoom);
    this.spot
      .set(x, LOT_TOP, z)
      .applyQuaternion(rotation)
      .applyMatrix4(camera.matrixWorldInverse);
    const { lerp } = THREE.MathUtils;
    this.follow("x", frame, close, seconds);
    this.follow("y", frame, close, seconds);
    aimBoardCamera(
      camera,
      frame,
      lerp(zoom, close, mix),
      lerp(pan.x, this.pan.x.at, mix),
      lerp(pan.y, this.pan.y.at, mix),
    );
  }

  private follow(
    axis: "x" | "y",
    frame: BoardFrame,
    close: number,
    seconds: number | undefined,
  ) {
    const { min, max } = frame.bounds;
    const limit = boardPanLimit(frame, axis, close);
    const to = THREE.MathUtils.clamp(
      (min[axis] + max[axis]) / 2 - this.spot[axis],
      -limit,
      limit,
    );
    const pan = this.pan[axis];
    if (seconds !== undefined) return glide(pan, to, seconds);
    pan.at = to;
    pan.speed = 0;
  }
}
