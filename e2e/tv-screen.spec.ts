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
        // The page takes every press, so ask for the video a moment.
        video.style.pointerEvents = "auto";
        const seen = [0.01, 0.25, 0.5, 0.75, 0.99].flatMap((across) =>
          [0.01, 0.5, 0.99].filter(
            (down) =>
              document.elementFromPoint(
                across * innerWidth,
                down * innerHeight,
              ) === video,
          ),
        );
        video.style.pointerEvents = "";
        return {
          whole:
            x === 0 &&
            y === 0 &&
            width === innerWidth &&
            height === innerHeight,
          picture: video.videoWidth > 0 && video.readyState > 2,
          covered: seen.length === 0,
          // Heard, not only started: it begins at next to nothing.
          music: !video.muted && video.volume > 0.01 && video.readyState > 2,
        };
      }),
  );
/** The page, once two pictures of it in a row are the same. */
async function stillPage(page: Page) {
  let last = await page.screenshot();
  await expect
    .poll(async () => {
      const before = last;
      last = await page.screenshot();
      return last.equals(before);
    })
    .toBe(true);
  return last;
}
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
    // Nothing of it shows: another colour there changes no pixel.
    const plain = await stillPage(page);
    await page.addStyleTag({
      content:
        ".screen-video { background: #f0f; object-position: -9999px 0 !important; object-fit: none !important; }",
    });
    expect((await stillPage(page)).equals(plain)).toBe(true);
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

  for (const [name, cannotJoin] of [
    [
      "refuses to join",
      () => {
        MediaSource.prototype.addSourceBuffer = () => {
          throw new DOMException("No", "NotSupportedError");
        };
      },
    ],
    [
      // What LG says of its own: accepted does not mean played.
      "joins but cannot play",
      () => {
        const { endOfStream } = MediaSource.prototype;
        MediaSource.prototype.endOfStream = function () {
          endOfStream.call(this, "decode");
        };
      },
    ],
  ] as const)
    test(`a television that ${name} music and picture keeps its music`, async ({
      page,
    }) => {
      await lightBoard(page);
      await page.addInitScript(cannotJoin);
      await page.goto("/tv");
      // A press before the page listens would start nothing.
      await expect.poll(() => videos(page)).toEqual(SILENT);
      await page.keyboard.press("ArrowDown");
      await expect
        .poll(() => videos(page), { timeout: 45_000 })
        .toEqual([expect.objectContaining({ music: true, picture: false })]);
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
    if (/black-picture|screen-video/.test(request.url()))
      clips.push(request.url());
  });
  const music = page.waitForRequest(/assets\/audio\/music-/);
  await page.goto("/tv");
  await expect(page.locator(".tv-choices")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await music;
  await page.waitForTimeout(1_500);
  await expect(page.locator("video")).toHaveCount(0);
  expect(clips).toEqual([]);
});
