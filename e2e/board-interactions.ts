import { expect, type Page } from "@playwright/test";
import { LOT_TOP, tilePoint } from "../src/client/scene/board-layout.js";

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
        camera.right !== size.width / 2,
      x: rect.x + ((spot.x + 1) * rect.width) / 2,
      y: rect.y + ((1 - spot.y) * rect.height) / 2,
    };
  }, world);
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
