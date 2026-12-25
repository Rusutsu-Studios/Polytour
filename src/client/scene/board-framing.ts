import * as THREE from "three";
import { BOARD_SIZE } from "../../shared/board/index.js";
import { BOARD_ZOOM } from "../board-view.js";
import {
  BOARD_BOTTOM,
  BOARD_HALF,
  CAMERA_OFFSET,
  isCorner,
  LOT_TOP,
  tileCenter,
  tileSide,
  tileSize,
} from "./board-layout.js";
import { CUP_PEAKS } from "./ChampionshipMarker.js";
import { LANDMARK_PEAKS } from "./Landmarks.js";

export type BoardOrientation = { yaw: number; pitch: number };
export const DEFAULT_BOARD_ORIENTATION: BoardOrientation = { yaw: 0, pitch: 0 };
export const BOARD_DRAG_THRESHOLD = 8;
/** A finger that taps always slides a little. */
export const TOUCH_DRAG_THRESHOLD = 13;
const YAW_PER_PIXEL = 0.0025;
const PITCH_PER_PIXEL = 0.0015;
const QUARTER_TURN = Math.PI / 2;
export const BOARD_ELEVATION = {
  min: Math.PI / 12,
  max: (85 * Math.PI) / 180,
  default: Math.atan2(
    CAMERA_OFFSET[1] - LOT_TOP,
    Math.hypot(CAMERA_OFFSET[0], CAMERA_OFFSET[2]),
  ),
} as const;
const SCREEN_RIGHT = new THREE.Vector3(1, 0, -1).normalize();

/**
 * A downward drag climbs the viewing dome; yaw allows a full turn. The pitch is
 * counted from the resting view, which leans on a phone.
 */
export function rotateBoardOrientation(
  orientation: BoardOrientation,
  dx: number,
  dy: number,
  lean = 0,
): BoardOrientation {
  const rest = BOARD_ELEVATION.default + lean;
  const fullTurn = Math.PI * 2;
  return {
    yaw:
      ((((orientation.yaw + dx * YAW_PER_PIXEL + Math.PI) % fullTurn) +
        fullTurn) %
        fullTurn) -
      Math.PI,
    pitch: THREE.MathUtils.clamp(
      orientation.pitch + dy * PITCH_PER_PIXEL,
      BOARD_ELEVATION.min - rest,
      BOARD_ELEVATION.max - rest,
    ),
  };
}

/**
 * The resting yaw closest to a released one. At a multiple of 90 degrees the
 * camera looks along a diagonal, so all four sides are equally long on screen
 * at any pitch; in between, the square board reads as a rectangle.
 */
export function nearestDiagonalYaw(yaw: number): number {
  // Adding 0 turns -0 into 0.
  return Math.round(yaw / QUARTER_TURN) * QUARTER_TURN + 0;
}

/** Local board rotation composes with, and never replaces, the camera pose. */
export function boardViewRotation(
  orientation: BoardOrientation,
): THREE.Quaternion {
  const yaw = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    orientation.yaw,
  );
  return new THREE.Quaternion()
    .setFromAxisAngle(SCREEN_RIGHT, orientation.pitch)
    .multiply(yaw);
}

/** A point of the window, as a ray in the board's own space. */
function boardRay(
  camera: THREE.Camera,
  width: number,
  height: number,
  x: number,
  y: number,
  rotation: THREE.Quaternion,
): THREE.Ray {
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(
    new THREE.Vector2((x / width) * 2 - 1, 1 - (y / height) * 2),
    camera,
  );
  return raycaster.ray.applyMatrix4(
    new THREE.Matrix4().makeRotationFromQuaternion(rotation).invert(),
  );
}

/**
 * The space a finger means: a whole lot is narrower than a fingertip on a
 * phone, so the nearest of `tiles` counts, up to `reach` pixels away.
 */
export function nearestLot(
  camera: THREE.OrthographicCamera,
  width: number,
  height: number,
  x: number,
  y: number,
  rotation: THREE.Quaternion,
  tiles: readonly number[],
  reach: number,
): number | null {
  if (!width || !height) return null;
  const spot = boardRay(camera, width, height, x, y, rotation).intersectPlane(
    new THREE.Plane(new THREE.Vector3(0, 1, 0), -LOT_TOP),
    new THREE.Vector3(),
  );
  if (!spot) return null;
  let nearest: number | null = null;
  let best = (reach * (camera.right - camera.left)) / (camera.zoom * width);
  for (const tile of tiles) {
    const [centerX, centerZ] = tileCenter(tile);
    const [along, depth] = tileSize(tile);
    const turned = tileSide(tile) % 2 === 1;
    const away = Math.hypot(
      Math.max(0, Math.abs(spot.x - centerX) - (turned ? depth : along) / 2),
      Math.max(0, Math.abs(spot.z - centerZ) - (turned ? along : depth) / 2),
    );
    if (away < best) {
      best = away;
      nearest = tile;
    }
  }
  return nearest;
}

export function boardScreenHit(
  camera: THREE.Camera,
  width: number,
  height: number,
  x: number,
  y: number,
  rotation: THREE.Quaternion,
): boolean {
  if (!width || !height) return false;
  const localRay = boardRay(camera, width, height, x, y, rotation);
  const edge = BOARD_HALF + 0.08;
  const box = new THREE.Box3(
    new THREE.Vector3(-edge, BOARD_BOTTOM, -edge),
    new THREE.Vector3(edge, LOT_TOP, edge),
  );
  return localRay.intersectBox(box, new THREE.Vector3()) !== null;
}
export type BoardPan = { x: number; y: number };
export const CENTERED_BOARD: BoardPan = { x: 0, y: 0 };

export function clampBoardPan(pan: BoardPan, limits: BoardPan): BoardPan {
  return {
    x: THREE.MathUtils.clamp(pan.x, -limits.x, limits.x),
    y: THREE.MathUtils.clamp(pan.y, -limits.y, limits.y),
  };
}

/** Initial pose only; later framing leaves the Director's camera pose intact. */
export function initializeBoardCamera<T extends THREE.Camera>(camera: T): T {
  camera.position.set(...CAMERA_OFFSET);
  camera.lookAt(0, LOT_TOP, 0);
  camera.updateMatrixWorld();
  return camera;
}
/** Everything that rises above the lots' own buildings. */
const PEAKS = [...LANDMARK_PEAKS, ...CUP_PEAKS];

/**
 * What a match keeps clear of the board, in interface pixels: the bar and its
 * clock above it, the roll button below. Scoreboard.css and RollButton.css draw
 * them, and the board takes all the room in between.
 */
export const MATCH_FRAME = {
  tools: 68,
  clock: 73,
  roll: { bottom: 8, min: 66, share: 0.094, max: 102 },
  air: 4,
} as const;

/** The top edge of the roll button, from the foot of the window. */
export function rollButtonTop(height: number, ui: number) {
  const { bottom, min, share, max } = MATCH_FRAME.roll;
  return (
    bottom * ui + THREE.MathUtils.clamp(height * share, min * ui, max * ui)
  );
}

/**
 * What the page itself leaves to the board, in window pixels from each side of
 * its layer: on a phone, where the pieces around it are not those of a desktop.
 */
export type BoardRoom = {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
};
/** The highest a phone looks from by itself: above it, buildings lose their walls. */
const LEANING_ELEVATION = (56 * Math.PI) / 180;

/**
 * How much more from above the board is seen at rest. An upright phone gives it
 * all its width and more height than it needs: seen from higher, the same board
 * fills that height, and its lots and their words grow with it.
 */
export function boardLean(
  width: number,
  height: number,
  room: BoardRoom | null,
): number {
  if (!room) return 0;
  const across = Math.max(1, width - room.left - room.right);
  const high = Math.max(1, height - room.top - room.bottom);
  // What stands on the board takes the last tenth.
  const elevation = Math.asin(Math.min(1, (0.9 * high) / across));
  return (
    THREE.MathUtils.clamp(
      elevation,
      BOARD_ELEVATION.default,
      LEANING_ELEVATION,
    ) - BOARD_ELEVATION.default
  );
}

/** A board in its layer, before any zoom and any pan. */
export type BoardFrame = {
  readonly width: number;
  readonly height: number;
  readonly unitsPerPixel: number;
  /** What the board fills, seen by the camera. */
  readonly bounds: THREE.Box3;
  /** The size and the middle of what the board may fill, in pixels. */
  readonly available: BoardPan;
  readonly middle: BoardPan;
};

/** At a close view, either edge can be brought into the HUD's free band. */
export const boardPanLimit = (
  { bounds, available, unitsPerPixel }: BoardFrame,
  axis: "x" | "y",
  zoom: number,
) =>
  Math.max(
    0,
    (bounds.max[axis] -
      bounds.min[axis] -
      (available[axis] * unitsPerPixel) / zoom) /
      2,
  );

/** The one projection of the board. It runs at every frame of a close-up. */
export function aimBoardCamera(
  camera: THREE.OrthographicCamera,
  { width, height, unitsPerPixel, bounds, middle }: BoardFrame,
  zoom: number,
  panX: number,
  panY: number,
) {
  const centerX =
    (bounds.min.x + bounds.max.x) / 2 -
    ((middle.x - width / 2) * unitsPerPixel) / zoom -
    panX;
  const centerY =
    (bounds.min.y + bounds.max.y) / 2 +
    ((middle.y - height / 2) * unitsPerPixel) / zoom -
    panY;
  camera.left = centerX - (width * unitsPerPixel) / 2;
  camera.right = centerX + (width * unitsPerPixel) / 2;
  camera.top = centerY + (height * unitsPerPixel) / 2;
  camera.bottom = centerY - (height * unitsPerPixel) / 2;
  camera.zoom = zoom;
  camera.updateProjectionMatrix();
}

/** The scene and its DOM lot labels use exactly the same projection. */
export function frameBoard(
  camera: THREE.OrthographicCamera,
  width: number,
  height: number,
  preview: boolean,
  requestedZoom: number,
  requestedPan: BoardPan = CENTERED_BOARD,
  ui = 1,
  rotation = new THREE.Quaternion(),
  room: BoardRoom | null = null,
) {
  const zoom = Number.isFinite(requestedZoom)
    ? THREE.MathUtils.clamp(requestedZoom, BOARD_ZOOM.min, BOARD_ZOOM.max)
    : BOARD_ZOOM.default;
  camera.updateMatrixWorld();
  const insets = preview
    ? { top: height * 0.03, bottom: height * 0.03, side: width * 0.03 }
    : {
        top: (MATCH_FRAME.clock + MATCH_FRAME.air) * ui,
        bottom: rollButtonTop(height, ui) + MATCH_FRAME.air * ui,
        side: width * 0.04,
        ...room,
      };
  const left = room?.left ?? insets.side;
  const right = room?.right ?? insets.side;
  const rest = boardViewRotation({
    yaw: 0,
    pitch: boardLean(width, height, room),
  });
  const bounds = new THREE.Box3();
  const referenceBounds = new THREE.Box3();
  const point = new THREE.Vector3();
  const add = (x: number, y: number, z: number) => {
    referenceBounds.expandByPoint(
      point
        .set(x, y, z)
        .applyQuaternion(rest)
        .applyMatrix4(camera.matrixWorldInverse),
    );
    bounds.expandByPoint(
      point
        .set(x, y, z)
        .applyQuaternion(rotation)
        .applyMatrix4(camera.matrixWorldInverse),
    );
  };
  const edge = BOARD_HALF + 0.08;
  for (const x of [-edge, edge])
    for (const z of [-edge, edge]) {
      add(x, BOARD_BOTTOM, z);
      add(x, LOT_TOP, z);
    }
  for (let tile = 0; tile < BOARD_SIZE; tile++) {
    const [x, z] = tileCenter(tile);
    add(x, LOT_TOP + (isCorner(tile) ? 0.95 : 0.8), z);
  }
  for (const [x, y, z] of PEAKS) add(x, y, z);
  const available = {
    x: Math.max(1, width - left - right),
    y: Math.max(1, height - insets.top - insets.bottom),
  };
  const frame: BoardFrame = {
    width,
    height,
    // Orbit changes foreshortening, never the player's projection scale.
    unitsPerPixel: Math.max(
      (referenceBounds.max.x - referenceBounds.min.x) / available.x,
      (referenceBounds.max.y - referenceBounds.min.y) / available.y,
    ),
    bounds,
    available,
    middle: { x: left + available.x / 2, y: insets.top + available.y / 2 },
  };
  const limits = {
    x: boardPanLimit(frame, "x", zoom),
    y: boardPanLimit(frame, "y", zoom),
  };
  const pan = clampBoardPan(requestedPan, limits);
  aimBoardCamera(camera, frame, zoom, pan.x, pan.y);
  return {
    unitsPerPixel: frame.unitsPerPixel / zoom,
    limits,
    pan,
    bounds,
    insets,
    /** The middle of what the board may fill, in the pixels of its layer. */
    middle: frame.middle,
    /** The same view before its zoom and its pan. */
    frame,
  };
}
