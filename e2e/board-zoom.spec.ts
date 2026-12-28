import { type BrowserContext, expect, type Page } from "@playwright/test";
import {
  LOT_TOP,
  tileCenter,
  tileSide,
  tileSize,
} from "../src/client/scene/board-layout.js";
import { BOARD_SIZE } from "../src/shared/board/index.js";
import type { GameEvent, Seat } from "../src/shared/engine/index.js";
import { boardScreenPoint } from "./board-interactions.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

/** Eight three-dimensional pawns on a software renderer take their time. */
test.setTimeout(150_000);

/** Atlas, a bot, plays: nothing is asked of the player of this screen. */
const BOT = 1;
const walk = (from: number, steps: number, seat: Seat = BOT): GameEvent => ({
  type: "PlayerMoved",
  seat,
  from,
  steps,
  position: from + steps,
  laps: 0,
});

type Picture = { zoom: number; x: number; y: number; shot: boolean };
type OnGlass = { x: number; y: number };
type Film = {
  pictures: Picture[];
  /** The point of the board a finger has pressed, as it was shown then. */
  pressed: {
    x: number;
    z: number;
    shot: boolean;
    /** How far one unit along each side of the board goes on the glass. */
    alongX: OnGlass;
    alongZ: OnGlass;
  } | null;
};
/** The space at a point of the board, or the nearest one, and how far it is. */
const spaceAt = ({ x, z }: { x: number; z: number }) => {
  const away = Array.from({ length: BOARD_SIZE }, (_, tile) => {
    const [middleX, middleZ] = tileCenter(tile);
    const [along, depth] = tileSize(tile);
    const turned = tileSide(tile) % 2 === 1;
    return Math.hypot(
      Math.max(0, Math.abs(x - middleX) - (turned ? depth : along) / 2),
      Math.max(0, Math.abs(z - middleZ) - (turned ? along : depth) / 2),
    );
  });
  const near = Math.min(...away);
  return { space: away.indexOf(near), away: near };
};

/** Notes, at each picture, how close the board is and where Atlas stands. */
async function film(page: Page) {
  await page.evaluate(
    async ([seat, top]) => {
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
      const three = canvas && _roots.get(canvas)?.store.getState();
      const pawn = three?.scene.getObjectByName(`pawn-${seat}`);
      if (!canvas || !three || !pawn) throw new Error("Expected the pawn");
      const roll: Film = { pictures: [], pressed: null };
      const close = () => canvas.closest("[data-board-shot]") !== null;
      Object.assign(window, { film: roll });
      const spot = three.camera.position.clone();
      const onGlass = () => {
        const box = canvas.getBoundingClientRect();
        spot.project(three.camera);
        return {
          x: box.x + ((spot.x + 1) * box.width) / 2,
          y: box.y + ((1 - spot.y) * box.height) / 2,
        };
      };
      canvas.addEventListener("pointerdown", ({ clientX, clientY }) => {
        const at = (x: number, z: number) => {
          pawn.parent?.localToWorld(spot.set(x, top, z));
          return onGlass();
        };
        // No perspective: three points give all the others.
        const zero = at(0, 0);
        const [x, z] = [at(1, 0), at(0, 1)].map((point) => ({
          x: point.x - zero.x,
          y: point.y - zero.y,
        }));
        const away = { x: clientX - zero.x, y: clientY - zero.y };
        const area = x.x * z.y - x.y * z.x;
        roll.pressed = {
          x: (away.x * z.y - away.y * z.x) / area,
          z: (x.x * away.y - x.y * away.x) / area,
          shot: close(),
          alongX: x,
          alongZ: z,
        };
      });
      const note = () => {
        pawn.getWorldPosition(spot);
        roll.pictures.push({
          ...onGlass(),
          zoom: three.camera.zoom,
          shot: close(),
        });
        requestAnimationFrame(note);
      };
      note();
    },
    [BOT, LOT_TOP] as const,
  );
}
const filmOf = (page: Page) =>
  page.evaluate(() => (window as unknown as { film: Film }).film);
const pictures = async (page: Page) => (await filmOf(page)).pictures;
const closest = async (page: Page) =>
  Math.max(...(await pictures(page)).map(({ zoom }) => zoom));

const layer = (page: Page) => page.locator(".canvas-layer");
/**
 * Presses a space beside Atlas during a close-up, and tells which one it was.
 * A slow machine can take a second between a look at the board and the finger,
 * and the board follows the pawn meanwhile: after a miss, the finger aims again
 * at the next walk, corrected by half of what it was from the middle of the
 * space, since no two walks are drawn at the same pace.
 */
async function pressDuringShot(page: Page, near: number, start: () => void) {
  // Pawns stand at the outer edge of the spaces, whose middle is further in.
  const aim = { x: 30, y: -25 };
  for (let tries = 0; tries < 8; tries++) {
    await page.evaluate(() => {
      (window as unknown as { film: Film }).film.pressed = null;
    });
    start();
    const pawn = await page.evaluate(
      (least) =>
        new Promise<Picture>((resolve) => {
          const look = () => {
            const { pictures } = (window as unknown as { film: Film }).film;
            const last = pictures.at(-1);
            // Almost there: from now on the pawn hardly moves on the glass.
            if (last?.shot && last.zoom > least) resolve(last);
            else requestAnimationFrame(look);
          };
          look();
        }),
      near,
    );
    await page.touchscreen.tap(pawn.x + aim.x, pawn.y + aim.y);
    const { pressed } = await filmOf(page);
    const touched = pressed && spaceAt(pressed);
    if (pressed?.shot && touched?.away === 0) return touched.space;
    if (pressed?.shot && touched) {
      const { alongX, alongZ } = pressed;
      const middle = tileCenter(touched.space);
      const [x, z] = [middle[0] - pressed.x, middle[1] - pressed.z];
      aim.x += (x * alongX.x + z * alongZ.x) / 2;
      aim.y += (x * alongX.y + z * alongZ.y) / 2;
    }
    await expect(layer(page)).not.toHaveAttribute("data-board-shot");
    const card = page.locator(".city-card");
    if (await card.isVisible()) await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
  }
  throw new Error("Expected a finger on a space during a close-up");
}

/** The player's own view, that other pieces of the page measure from. */
const ownView = (page: Page) =>
  layer(page).evaluate((element) =>
    ["Zoom", "PanX", "PanY", "Yaw", "Pitch"].map(
      (name) => element.dataset[`board${name}`],
    ),
  );
const expectAtRest = async (page: Page) => {
  await expect(layer(page)).not.toHaveAttribute("data-board-shot");
  const last = (await pictures(page)).at(-1);
  expect(last?.zoom).toBe(Number((await ownView(page))[0]));
};

const table = async (page: Page) => {
  const match = await tableOfEight(page, (state) => state);
  await expect(layer(page)).toHaveAttribute("data-scene-ready", "true");
  await boardScreenPoint(page, { x: 0, y: 0, z: 0 });
  await film(page);
  return match;
};

test.describe("in the hand", () => {
  test.use({ hasTouch: true, isMobile: true });

  for (const [name, viewport, near] of [
    ["a phone", { width: 390, height: 844 }, 1.6],
    ["a phone on its side", { width: 844, height: 390 }, 1.4],
    ["a tablet", { width: 1024, height: 768 }, 1.24],
  ] as const)
    test(`the board comes closer to what happens on ${name}, once, and goes back`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const match = await table(page);
      const before = await ownView(page);
      // The purchase follows the walk: the view stays there for both.
      match.events([
        walk(3, 8),
        {
          type: "PropertyBought",
          seat: BOT,
          tile: 11,
          level: 1,
          amount: 100_000,
        },
      ]);
      await expect.poll(() => closest(page)).toBeGreaterThan(near);
      expect(await ownView(page)).toEqual(before);
      await expect(layer(page)).not.toHaveAttribute("data-board-shot", {
        timeout: 30_000,
      });
      await expectAtRest(page);
      const seen = await pictures(page);
      const comings = seen.filter(
        ({ zoom }, index) => zoom > near && seen[index - 1]?.zoom <= near,
      );
      expect(comings).toHaveLength(1);
      // The pawn never left the glass.
      for (const { x, y, zoom } of seen) {
        if (zoom <= near) continue;
        expect(x).toBeGreaterThan(20);
        expect(x).toBeLessThan(viewport.width - 20);
        expect(y).toBeGreaterThan(20);
        expect(y).toBeLessThan(viewport.height - 20);
      }
    });

  for (const [viewport, near] of [
    [{ width: 390, height: 844 }, 1.6],
    [{ width: 1024, height: 768 }, 1.24],
  ] as const)
    test(`a finger takes the board back at ${viewport.width}x${viewport.height}, and opens the space it touched`, async ({
      page,
    }) => {
      await page.setViewportSize(viewport);
      const match = await table(page);
      const space = await pressDuringShot(page, near, () =>
        match.events([walk(1, 12)]),
      );
      await expect(page.locator(".city-card")).toHaveAttribute(
        "data-space",
        String(space),
      );
      // The pawn still walks, and the whole board is in sight.
      await expect(layer(page)).not.toHaveAttribute("data-board-shot");
      await expectAtRest(page);
    });

  test("a choice about a space brings the whole board back", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const match = await table(page);
    match.events([
      walk(0, 5, 0),
      {
        type: "DecisionOpened",
        pending: {
          kind: "buy",
          seat: 0,
          tile: 5,
          maxLevel: 2,
          deadline: Date.now() + 60_000,
        },
      },
    ]);
    await expect.poll(() => closest(page)).toBeGreaterThan(1.6);
    await expect(page.locator(".decision-popup")).toBeVisible({
      timeout: 30_000,
    });
    await expect(layer(page)).not.toHaveAttribute("data-board-shot");
    await expectAtRest(page);
  });
});

test.describe("on a screen that is not held", () => {
  const onTelevision = (context: BrowserContext) =>
    context.addInitScript(() =>
      sessionStorage.setItem("polytour.display", "tv"),
    );
  for (const television of [false, true])
    test(`the board stays where it is on ${television ? "a television" : "a computer"}`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const match = await table(page);
      if (television) {
        await onTelevision(context);
        await page.reload();
        await expect(page.locator("html[data-tv]")).toBeAttached();
        await boardScreenPoint(page, { x: 0, y: 0, z: 0 });
        await film(page);
      }
      const [{ x, y }] = await pictures(page);
      match.events([walk(0, 9)]);
      // The pawn has walked and the board has not.
      await expect
        .poll(
          async () => {
            const last = (await pictures(page)).at(-1);
            return last ? Math.hypot(last.x - x, last.y - y) : 0;
          },
          { timeout: 30_000 },
        )
        .toBeGreaterThan(200);
      const seen = await pictures(page);
      expect(new Set(seen.map(({ zoom }) => zoom)).size).toBe(1);
      expect(seen.some(({ shot }) => shot)).toBe(false);
    });
});
