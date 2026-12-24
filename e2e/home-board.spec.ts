import { expect, type Page } from "@playwright/test";
import { addBots } from "./lobby.js";
import { test } from "./test.js";

test.use({ reducedMotion: "no-preference" });

type Drawing = Window & { polytourFrames: number };

const READY = '.canvas-layer[data-scene-ready="true"]';

/** Counts what the 3D board draws, on any build. */
async function countFrames(page: Page) {
  await page.addInitScript(() => {
    const surface = window as unknown as Drawing;
    surface.polytourFrames = 0;
    const { clear } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.clear = function (mask) {
      surface.polytourFrames += 1;
      clear.call(this, mask);
    };
  });
  const frames = () =>
    page.evaluate(() => (window as unknown as Drawing).polytourFrames);
  return {
    async moves() {
      const before = await frames();
      await expect.poll(frames).toBeGreaterThan(before + 5);
    },
    async rests() {
      // The page may finish the frames that are under way.
      await expect
        .poll(async () => {
          const before = await frames();
          await page.waitForTimeout(400);
          return (await frames()) - before;
        })
        .toBe(0);
    },
  };
}

test("the home board lives like the one of a match, and rests when nobody looks", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const board = await countFrames(page);
  await page.goto("/");
  const place = page.locator(".welcome-board-preview");
  await expect(place.locator(READY)).toBeVisible();
  const town = page.getByRole("radio", { name: "Ville 3D", exact: true });
  for (const center of ["garden", "town"]) {
    if (center === "town") await town.check();
    await expect(place.locator(READY)).toHaveAttribute(
      "data-board-center",
      center,
    );
    await board.moves();
    const before = await place.screenshot();
    await expect
      .poll(async () => (await place.screenshot()).equals(before))
      .toBe(false);
  }

  // Under a dialog it holds its breath, then goes on.
  await page.locator(".personal-settings-trigger").click();
  await expect(page.locator(".pause-dialog")).toBeVisible();
  await board.rests();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  await board.moves();

  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await board.rests();
  await page.evaluate(() => {
    Reflect.deleteProperty(document, "visibilityState");
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await board.moves();

  await page.emulateMedia({ reducedMotion: "reduce" });
  await board.rests();
  const still = await place.screenshot();
  await page.waitForTimeout(500);
  expect((await place.screenshot()).equals(still)).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await board.moves();

  await page.locator(".personal-settings-trigger").click();
  await page.getByRole("radio", { name: "Faible", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  await board.rests();
  expect(errors).toEqual([]);
});

test("the board of the lobby and of an invitation live too", async ({
  page,
  context,
}) => {
  const board = await countFrames(page);
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Ada");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(`.room-preview ${READY}`)).toBeVisible();
  await board.moves();
  await page.getByRole("button", { name: "Comment jouer" }).click();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await board.rests();

  const guest = await context.newPage();
  const invitation = await countFrames(guest);
  await guest.goto(`/?room=${new URL(page.url()).searchParams.get("room")}`);
  await expect(guest.locator(`.invitation-entry ${READY}`)).toBeVisible();
  await invitation.moves();
});

/** The code of a match, and some of its pictures, by name on any build. */
const MATCH_FILES = /\/(MatchView|audit|gift|doubles|victory)[-.][^/]*$/;

function matchFiles(page: Page) {
  const files: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    // The development server also sends the address of a picture as a script.
    const type = pathname.endsWith(".webp") ? "image" : "script";
    if (MATCH_FILES.test(pathname) && request.resourceType() === type)
      files.push(pathname);
  });
  return files;
}

test("the home page fetches the match behind the board, once", async ({
  page,
}) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*BoardScene*", async (route) => {
    await held;
    await route.continue();
  });
  await page.addInitScript(() => {
    const surface = window as unknown as { polytourContexts: number };
    surface.polytourContexts = 0;
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        surface.polytourContexts += 1;
      }
    };
  });
  const files = matchFiles(page);
  const sounds: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/assets/audio/"))
      sounds.push(request.url());
  });
  await page.goto("/");
  await expect(page.locator(".scene-loading")).toBeVisible();
  await page.waitForTimeout(500);
  expect(files).toEqual([]);

  release();
  // The podium comes last.
  await expect
    .poll(() => files.some((path) => path.includes("/victory")), {
      timeout: 60_000,
    })
    .toBe(true);
  expect(sounds).toEqual([]);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { polytourContexts: number }).polytourContexts,
    ),
  ).toBe(0);

  await page.getByLabel("Votre nom de joueur").fill("Ada");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(page.locator(`.board-stage ${READY}`)).toBeVisible();
  await page.waitForTimeout(1000);
  expect(files.length).toBeGreaterThanOrEqual(5);
  expect(files).toEqual([...new Set(files)]);
});

test("a browser that saves data fetches the match only when it opens", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const { connection } = navigator as unknown as { connection: object };
    Object.defineProperty(connection, "saveData", { value: true });
  });
  const files = matchFiles(page);
  await page.goto("/");
  await expect(page.locator(`.welcome-board-preview ${READY}`)).toBeVisible();
  await page.waitForTimeout(3000);
  expect(files).toEqual([]);
  await page.getByLabel("Votre nom de joueur").fill("Ada");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(page.locator(`.board-stage ${READY}`)).toBeVisible();
  expect(files.some((path) => path.includes("MatchView"))).toBe(true);
  expect(files.some((path) => path.endsWith(".webp"))).toBe(false);
});
