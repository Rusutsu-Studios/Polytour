import { expect, type Page } from "@playwright/test";
import { countFrames } from "./frames.js";
import { addBots } from "./lobby.js";
import { test } from "./test.js";

const READY = '.canvas-layer[data-scene-ready="true"]';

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

  // Many desktops ask for less motion on their own: the board lives on.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await board.moves();

  const settings = page.locator(".pause-dialog");
  for (const name of ["Potato PC", "Faible"]) {
    await page.locator(".personal-settings-trigger").click();
    await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
    await page.getByRole("radio", { name, exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(settings).toHaveCount(0);
    await board.rests();
    const still = await place.screenshot();
    await page.waitForTimeout(500);
    expect((await place.screenshot()).equals(still)).toBe(true);
  }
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
  // On a slow start the page's `load` waits for the held board, and never comes.
  await page.goto("/", { waitUntil: "domcontentloaded" });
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

/** One file of the match's code, on any build. */
const MATCH_CODE = /\/MatchView[-.][^/]*(js|tsx)(\?|$)/;
const BUILDINGS_CODE = /\/LotImage[-.][^/]*(js|tsx)(\?|$)/;

async function startMatch(page: Page) {
  await page.getByLabel("Votre nom de joueur").fill("Ada");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
}

for (const [name, code] of [
  ["interface", MATCH_CODE],
  ["buildings", BUILDINGS_CODE],
] as const)
  test(`a match whose ${name} code was lost on the way opens after one reload`, async ({
    page,
  }) => {
    let opened = 0;
    page.on("request", (request) => {
      if (request.isNavigationRequest()) opened += 1;
    });
    // Out of reach until the page opens again: a recent browser asks for it a
    // second time at once.
    let lost = 0;
    await page.route(code, (route) => {
      if (opened > 1) return route.continue();
      lost += 1;
      return route.abort();
    });
    await page.goto("/");
    await expect.poll(() => lost, { timeout: 60_000 }).toBeGreaterThan(0);
    await startMatch(page);
    await expect.poll(() => opened, { timeout: 45_000 }).toBe(2);
    await expect(page.locator(`.board-stage ${READY}`)).toBeVisible({
      timeout: 45_000,
    });
    await expect(page.locator(".player-card")).toHaveCount(2);
    await page.waitForTimeout(1000);
    expect(opened).toBe(2);
  });

test("a match whose code never comes says so, and offers to reload", async ({
  page,
}) => {
  await page.route(MATCH_CODE, (route) => route.abort());
  let opened = 0;
  page.on("domcontentloaded", () => {
    opened += 1;
  });
  await page.goto("/");
  await startMatch(page);
  const lost = page.getByRole("alert").filter({ hasText: "Le plateau" });
  await expect(lost).toBeVisible({ timeout: 45_000 });
  // The page opened itself again once, no more.
  await page.waitForTimeout(1000);
  expect(opened).toBe(2);

  await page.unroute(MATCH_CODE);
  await lost.getByRole("button", { name: "Recharger la page" }).click();
  await expect(page.locator(".player-card")).toHaveCount(2, {
    timeout: 45_000,
  });
});
