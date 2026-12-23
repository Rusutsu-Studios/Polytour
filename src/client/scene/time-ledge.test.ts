import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  BOARD_ELEVATION,
  type BoardOrientation,
  boardViewRotation,
  CENTERED_BOARD,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import { BOARD_EDGE, BOARD_SEAM } from "./board-layout.js";
import {
  ledgeGeometry,
  ledgeOnPage,
  ledgePlace,
  ledgePrint,
  ledgeScale,
} from "./time-ledge.js";

const { matrixWorldInverse } = initializeBoardCamera(
  new THREE.OrthographicCamera(),
);
/** The desktop windows of the browser checks, then a small one. */
const SIZES = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
  { width: 3840, height: 2160 },
  { width: 640, height: 480 },
];
const QUARTERS = [-1, 0, 1, 2].map((turns) => (turns * Math.PI) / 2);
const LOWEST = BOARD_ELEVATION.min - BOARD_ELEVATION.default;
const OVERHEAD = BOARD_ELEVATION.max - BOARD_ELEVATION.default;

/** The ledge's vertices in the board's own frame, as TimeLedge.tsx places it. */
function ledgeVertices(yaw: number) {
  const { corner, rotation } = ledgePlace(yaw);
  const geometry = ledgeGeometry()
    .rotateY(rotation)
    .translate(...corner);
  const position = geometry.getAttribute("position");
  const vertices = Array.from({ length: position.count }, (_, index) =>
    new THREE.Vector3().fromBufferAttribute(position, index),
  );
  geometry.dispose();
  return vertices;
}

function seen(point: THREE.Vector3, orientation: BoardOrientation) {
  return point
    .clone()
    .applyQuaternion(boardViewRotation(orientation))
    .applyMatrix4(matrixWorldInverse);
}

/** The time on the page, with the ledge's own size for that window. */
function onPage(
  { width, height }: { width: number; height: number },
  {
    zoom = 1,
    orientation = { yaw: 0, pitch: 0 },
  }: { zoom?: number; orientation?: BoardOrientation } = {},
) {
  const { unitsPerPixel } = frameBoard(
    initializeBoardCamera(new THREE.OrthographicCamera()),
    width,
    height,
    false,
    zoom,
    CENTERED_BOARD,
    1,
    boardViewRotation(orientation),
  );
  return ledgeOnPage({
    width,
    height,
    zoom,
    pan: CENTERED_BOARD,
    orientation,
    scale: ledgeScale(width, unitsPerPixel),
    ui: 1,
  });
}

describe("the ledge that carries the time", () => {
  it.each(QUARTERS)(
    "stands on the front corner, square to the player, at a yaw of %f",
    (yaw) => {
      const orientation = { yaw, pitch: 0 };
      const { spot, matrix } = ledgePrint(orientation, 1);
      const time = seen(spot, orientation);
      expect(time.x).toBeCloseTo(0, 6);
      // The front corner of the base is the lowest point of the board itself.
      for (const x of [-BOARD_EDGE, BOARD_EDGE])
        for (const z of [-BOARD_EDGE, BOARD_EDGE])
          expect(time.y).toBeLessThan(
            seen(new THREE.Vector3(x, BOARD_SEAM, z), orientation).y,
          );
      for (const [index, value] of [1, 0, 0, 1].entries())
        expect(matrix[index]).toBeCloseTo(value, 2);
    },
  );

  it.each(QUARTERS)(
    "grows out of the base, below the lip and off the lots, at a yaw of %f",
    (yaw) => {
      for (const { x, y, z } of ledgeVertices(yaw)) {
        expect(y).toBeLessThan(BOARD_SEAM + 0.01);
        expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThan(
          BOARD_EDGE - 1e-6,
        );
      }
    },
  );

  it("shows its face and its top to the player, never their back", () => {
    const vertices = ledgeVertices(0).map((point) =>
      seen(point, { yaw: 0, pitch: 0 }),
    );
    const side = (first: number) => {
      const [a, b, c] = vertices.slice(first, first + 3);
      return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    };
    // Six vertices a quad: the face comes first, the two halves of the top last.
    for (const first of [0, 18, 27]) expect(side(first)).toBeGreaterThan(0);
  });

  it("keeps its digits the right way up while the board is turned or tilted", () => {
    for (const pitch of [LOWEST, LOWEST / 2, 0, OVERHEAD / 2, OVERHEAD])
      for (let degrees = -180; degrees <= 180; degrees += 5) {
        const yaw = THREE.MathUtils.degToRad(degrees);
        const [a, b, c, d] = ledgePrint({ yaw, pitch }, 1).matrix;
        const at = `yaw ${degrees}, pitch ${pitch.toFixed(2)}`;
        // Reads from left to right, less than 45 degrees off, never mirrored.
        expect(a, at).toBeGreaterThan(Math.SQRT1_2 - 1e-6);
        expect(d, at).toBeGreaterThan(0);
        expect(a * d - b * c, at).toBeGreaterThan(0);
      }
  });

  it.each(SIZES)(
    "is on screen and readable on $width x $height from every side",
    (size) => {
      for (const yaw of QUARTERS) {
        const time = onPage(size, { orientation: { yaw, pitch: 0 } });
        if (!time) throw new Error("Expected the time on the board");
        expect(time.left).toBeCloseTo(size.width / 2, 3);
        expect(time.top).toBeGreaterThan(size.height / 2);
        expect(time.top + time.fontSize).toBeLessThan(size.height);
        expect(time.fontSize).toBeGreaterThan(
          (size.width < 700 ? 13 : 18) - 1e-6,
        );
      }
    },
  );

  it("leaves the time to the top bar once the corner is off screen", () => {
    expect(onPage(SIZES[0], { zoom: 2 })).toBeNull();
    // Nothing to say before the window's size is known.
    expect(onPage({ width: 0, height: 0 })).toBeNull();
  });
});
