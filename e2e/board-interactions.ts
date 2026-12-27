import { expect, type Locator, type Page } from "@playwright/test";
import {
  BASE_HALF,
  GROUND_Y,
  LOT_TOP,
  reserveSpot,
  tileCenter,
  tilePoint,
  tileSize,
} from "../src/client/scene/board-layout.js";
import { PILE, pileSize } from "../src/client/scene/cash-pile.js";
import type { PublicState } from "../src/shared/engine/index.js";

/** A sideways drag past the halfway mark, so the board turns to its next side. */
export const QUARTER_DRAG = 400;

/** A released board eases onto a quarter turn, slowly on a software renderer. */
export async function expectQuarterTurn(page: Page) {
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-board-yaw",
    String(Math.PI / 2),
    { timeout: 30_000 },
  );
}

/** Project a board-local point through the mounted view and camera. */
export async function boardScreenPoint(
  page: Page,
  world: { x: number; y: number; z: number },
) {
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-scene-ready",
    "true",
  );
  // The canvas and its camera follow a viewport change a little later, much
  // later on a slow renderer. A point taken before that misses its target.
  let point = { x: 0, y: 0 };
  await expect
    .poll(
      async () => {
        const { settled, ...projected } = await projectBoardPoint(page, world);
        point = projected;
        return settled;
      },
      { timeout: 20_000 },
    )
    .toBe(true);
  return point;
}

function projectBoardPoint(
  page: Page,
  world: { x: number; y: number; z: number },
) {
  return page.evaluate(async (position) => {
    const modulePath = performance
      .getEntriesByType("resource")
      .find((entry) => entry.name.includes("/@react-three_fiber.js"))?.name;
    if (!modulePath) throw new Error("Expected the loaded R3F module");
    const { _roots } = (await import(
      modulePath
    )) as typeof import("@react-three/fiber");
    const canvas = document.querySelector<HTMLCanvasElement>(
      ".canvas-layer canvas",
    );
    const scene = canvas && _roots.get(canvas)?.store.getState();
    const layer = canvas?.closest(".canvas-layer")?.getBoundingClientRect();
    if (!canvas || !scene || !layer)
      throw new Error("Expected the mounted board");
    const { camera, size } = scene;
    const spot = camera.position
      .clone()
      .set(position.x, position.y, position.z);
    const view = scene.scene.getObjectByName("board-user-view");
    if (view) {
      view.updateWorldMatrix(true, false);
      spot.applyMatrix4(view.matrixWorld);
    }
    spot.project(camera);
    const rect = canvas.getBoundingClientRect();
    return {
      settled:
        Math.abs(size.width - layer.width) < 1 &&
        Math.abs(size.height - layer.height) < 1 &&
        // R3F first gives the camera a plain pixel frustum; then the board
        // frames itself.
        "right" in camera &&
        camera.right !== size.width / 2 &&
        // The whole board slides back when a decision closes.
        !canvas
          .closest(".board-stage")
          ?.getAnimations()
          .some((animation) => animation.playState === "running"),
      x: rect.x + ((spot.x + 1) * rect.width) / 2,
      y: rect.y + ((1 - spot.y) * rect.height) / 2,
    };
  }, world);
}

/**
 * A piece of the interface covers neither the board nor the money beside it. A
 * tray already covers the front of the board: then only `spaces` count.
 */
export async function expectClearOfBoard(
  page: Page,
  piece: Locator,
  players: PublicState["players"],
  spaces?: readonly number[],
) {
  const seats = players.map((player) => player.seat);
  const spots = [
    ...(spaces?.flatMap((tile) => {
      const [width, depth] = tileSize(tile);
      return [-0.5, -0.25, 0, 0.25, 0.5].flatMap((across) =>
        [-0.5, 0, 0.5].map((along) => {
          const [x, z] = tilePoint(tile, along * width, across * depth);
          return [x, LOT_TOP, z];
        }),
      );
    }) ??
      // The rim of the board, a point every quarter of a space.
      Array.from({ length: 161 }, (_, step) => {
        const along = BASE_HALF * (step / 80 - 1);
        return [
          [along, LOT_TOP, -BASE_HALF],
          [along, LOT_TOP, BASE_HALF],
          [-BASE_HALF, LOT_TOP, along],
          [BASE_HALF, LOT_TOP, along],
        ];
      }).flat()),
    ...players.flatMap(({ seat, cash }) =>
      PILE.slice(0, pileSize(cash)).map(({ x, y, z }) =>
        reserveSpot(seat, seats, x, z, GROUND_Y + y),
      ),
    ),
  ];
  // The camera has no perspective: four points give all the others.
  const zero = await boardScreenPoint(page, { x: 0, y: 0, z: 0 });
  const [x, y, z] = [
    await boardScreenPoint(page, { x: 1, y: 0, z: 0 }),
    await boardScreenPoint(page, { x: 0, y: 1, z: 0 }),
    await boardScreenPoint(page, { x: 0, y: 0, z: 1 }),
  ];
  const at = (spot: readonly number[], axis: "x" | "y") =>
    zero[axis] +
    spot[0] * (x[axis] - zero[axis]) +
    spot[1] * (y[axis] - zero[axis]) +
    spot[2] * (z[axis] - zero[axis]);
  const box = await piece.boundingBox();
  if (!box) throw new Error("Expected the piece's bounds");
  const covered = spots.filter((spot) => {
    const [left, top] = [at(spot, "x") - box.x, at(spot, "y") - box.y];
    return left > 0 && left < box.width && top > 0 && top < box.height;
  });
  expect(covered).toEqual([]);
}

/** Click the printed face using the mounted board's actual view. */
export async function clickBoardSpace(page: Page, tile: number) {
  const fallback = page.locator(".flat-board");
  if (await fallback.isVisible()) {
    await fallback.getByRole("button").nth(tile).click();
    return;
  }
  // Stay clear of the building band, pawns and corner landmarks.
  const [x, z] = tilePoint(tile, 0, -0.35);
  const point = await boardScreenPoint(page, { x, y: LOT_TOP + 0.003, z });
  await page.mouse.click(point.x, point.y);
}

/** The spaces the mounted board frames under a named object, from its matrices. */
export async function framedSpaces(page: Page, name: string) {
  const places = await page.evaluate(async (name) => {
    const modulePath = performance
      .getEntriesByType("resource")
      .find((entry) => entry.name.includes("/@react-three_fiber.js"))?.name;
    if (!modulePath) throw new Error("Expected the loaded R3F module");
    const { _roots } = (await import(
      modulePath
    )) as typeof import("@react-three/fiber");
    const canvas = document.querySelector<HTMLCanvasElement>(
      ".canvas-layer canvas",
    );
    const state = canvas && _roots.get(canvas)?.store.getState();
    const pieces = state?.scene.getObjectByName(name)?.children ?? [];
    const frames = pieces.at(-1) as import("three").InstancedMesh | undefined;
    // A frame that is a mesh of its own stands where its space is.
    if (!frames?.isInstancedMesh)
      return pieces.map(({ position }) => [position.x, position.z]);
    return Array.from({ length: frames.count }, (_, index) => {
      const at = index * 16;
      const { array } = frames.instanceMatrix;
      return [array[at + 12], array[at + 14]];
    });
  }, name);
  return Array.from({ length: 32 }, (_, tile) => tile).filter((tile) => {
    const [x, z] = tileCenter(tile);
    return places.some(([left, down]) => Math.hypot(left - x, down - z) < 0.01);
  });
}

/**
 * What the mounted board draws under a named object: whether it is a see-through
 * pawn, whether it looks drawn, and the rectangle its meshes cover on screen. Null
 * when it is missing.
 */
export function drawnObject(page: Page, name: string) {
  return page.evaluate(async (name) => {
    const modulePath = performance
      .getEntriesByType("resource")
      .find((entry) => entry.name.includes("/@react-three_fiber.js"))?.name;
    if (!modulePath) throw new Error("Expected the loaded R3F module");
    const { _roots } = (await import(
      modulePath
    )) as typeof import("@react-three/fiber");
    const canvas = document.querySelector<HTMLCanvasElement>(
      ".canvas-layer canvas",
    );
    const state = canvas && _roots.get(canvas)?.store.getState();
    const object = state?.scene.getObjectByName(name);
    if (!canvas || !state || !object) return null;
    const rect = canvas.getBoundingClientRect();
    const box = {
      left: Number.POSITIVE_INFINITY,
      right: Number.NEGATIVE_INFINITY,
      top: Number.POSITIVE_INFINITY,
      bottom: Number.NEGATIVE_INFINITY,
    };
    const opacities: number[] = [];
    let ink = false;
    let shaded = true;
    object.updateWorldMatrix(true, true);
    const point = state.camera.position.clone();
    object.traverse((child) => {
      const mesh = child as import("three").Mesh;
      if (!mesh.isMesh) return;
      const material = mesh.material as import("three").MeshToonMaterial;
      if (material.colorWrite) opacities.push(material.opacity);
      // Only lit materials can glow.
      if (material.emissive)
        shaded &&= !!material.isMeshToonMaterial && !!material.gradientMap;
      ink ||=
        mesh.visible &&
        material.visible &&
        // THREE.BackSide, in INK of scene/models.ts.
        material.side === 1 &&
        material.color.getHexString() === "173b45";
      const position = mesh.geometry.getAttribute("position");
      for (let vertex = 0; vertex < position.count; vertex++) {
        point
          .set(
            position.getX(vertex),
            position.getY(vertex),
            position.getZ(vertex),
          )
          .applyMatrix4(mesh.matrixWorld)
          .project(state.camera);
        const x = rect.x + ((point.x + 1) * rect.width) / 2;
        const y = rect.y + ((1 - point.y) * rect.height) / 2;
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
        box.top = Math.min(box.top, y);
        box.bottom = Math.max(box.bottom, y);
      }
    });
    return {
      ...box,
      seeThrough: object.userData.seeThrough === true,
      /** Its thinnest visible surface: 1 for a solid object. */
      opacity: Math.min(...opacities),
      /** Whether it has the same strength everywhere. */
      even: new Set(opacities).size === 1,
      /** Whether a dark line shows around it: none should. */
      ink,
      /** Whether all its lit surfaces take the flat shades of scene/toon.ts. */
      shaded,
    };
  }, name);
}
