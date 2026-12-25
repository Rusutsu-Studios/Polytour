import { expect, type Page } from "@playwright/test";
import { test } from "./test.js";

/** The browser of an LG television of 2025, as LG documents it. */
const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";

const lightBoard = (page: Page) =>
  page.addInitScript(() => {
    if (!localStorage.getItem("polytour.settings.v1"))
      localStorage.setItem(
        "polytour.settings.v1",
        '{"version":1,"graphics":"potato"}',
      );
  });

/** Every video of the page, and what a television looks at before it sleeps. */
const videos = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("video")]
      .filter((video) => !video.paused)
      .map((video) => {
        const { x, y, width, height } = video.getBoundingClientRect();
        const middle = document.elementFromPoint(
          innerWidth / 2,
          innerHeight / 2,
        );
        return {
          whole:
            x === 0 &&
            y === 0 &&
            width === innerWidth &&
            height === innerHeight,
          picture: video.videoWidth > 0 && video.readyState > 2,
          covered: middle !== video,
          music: !video.muted && video.volume > 0,
        };
      }),
  );
const SILENT = [{ whole: true, picture: true, covered: true, music: false }];
const MUSICAL = [{ whole: true, picture: true, covered: true, music: true }];

test.describe("on a television's own browser", () => {
  test.use({
    userAgent: TELEVISION,
    viewport: { width: 1920, height: 1080 },
  });

  test("one video behind the page keeps the screen on, with the music in it", async ({
    page,
  }) => {
    await lightBoard(page);
    await page.goto("/tv");
    await expect.poll(() => videos(page)).toEqual(SILENT);
    // The first press of the remote starts the music: never two media at once.
    await page.keyboard.press("ArrowDown");
    await expect.poll(() => videos(page), { timeout: 30_000 }).toEqual(MUSICAL);
    // Without music, the silent clip comes back.
    const settings = await page.context().newPage();
    await settings.goto("/robots.txt");
    await settings.evaluate(() =>
      localStorage.setItem(
        "polytour.settings.v1",
        '{"version":1,"graphics":"potato","muted":true}',
      ),
    );
    await settings.close();
    await expect.poll(() => videos(page), { timeout: 30_000 }).toEqual(SILENT);
  });

  test("a television that cannot join music and picture keeps its music", async ({
    page,
  }) => {
    await lightBoard(page);
    await page.addInitScript(() => {
      MediaSource.prototype.addSourceBuffer = () => {
        throw new DOMException("No", "NotSupportedError");
      };
    });
    await page.goto("/tv");
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(() => videos(page), { timeout: 30_000 })
      .toEqual([expect.objectContaining({ music: true })]);
  });

  test("a page nobody touches lets the screen rest", async ({ page }) => {
    await lightBoard(page);
    await page.clock.install();
    await page.goto("/tv");
    const root = page.locator("html");
    await expect(root).toHaveAttribute("data-screen-on");
    await page.clock.fastForward("19:00");
    await expect(root).toHaveAttribute("data-screen-on");
    await page.clock.fastForward("02:00");
    await expect(root).not.toHaveAttribute("data-screen-on");
    await expect(page.locator("video")).toHaveCount(0);
    // A room brings it back, and so does the same page after that room.
    await page.getByRole("button", { name: /Nouvelle partie/ }).click();
    await expect(page.locator(".join-ticket-room")).toBeVisible();
    await expect(root).toHaveAttribute("data-screen-on");
    await page.getByRole("button", { name: "Quitter" }).click();
    await expect(page.locator(".tv-choices")).toBeVisible();
    await expect(root).toHaveAttribute("data-screen-on");
  });
});

test("a computer that shows the table plays no video", async ({ page }) => {
  await lightBoard(page);
  const clips: string[] = [];
  page.on("request", (request) => {
    // The development server also sends the address of the clip, as a module.
    if (/black-picture(?!.*\?import)/.test(request.url()))
      clips.push(request.url());
  });
  await page.goto("/tv");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".tv-choices")).toBeVisible();
  await page.waitForTimeout(1_500);
  await expect(page.locator("video")).toHaveCount(0);
  expect(clips).toEqual([]);
});
