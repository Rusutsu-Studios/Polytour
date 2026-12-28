import { expect, type Page } from "@playwright/test";
import { airingAt } from "../src/client/audio/timeline.js";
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

  /** What people in front of the television heard, one entry for each stretch. */
  type Stretch = { from: number; to: number };
  type OnePlayer = Window & {
    polytourTelevision: { stretches: Stretch[]; most: number };
  };
  /**
   * What LG says of its televisions, and what a film of one showed: a media that
   * gets a file stops the one that plays, a jump takes a while, and so does a
   * change of speed. The page is not told of the last two.
   */
  const onePlayer = () => {
    const { prototype } = HTMLMediaElement;
    const { play, pause } = prototype;
    const native = Object.getOwnPropertyDescriptor(prototype, "paused");
    const silent = (media: HTMLMediaElement) =>
      native?.get?.call(media) as boolean;
    /** What the page wants to hear, and until when each media has to wait. */
    const wanted = new Set<HTMLMediaElement>();
    const waits = new Map<HTMLMediaElement, number>();
    let player: HTMLMediaElement | null = null;
    let turn = 0;
    const take = (media: HTMLMediaElement) => {
      if (player && player !== media) player.pause();
      player = media;
    };
    const wait = (media: HTMLMediaElement, delay: number) => {
      pause.call(media);
      turn += 1;
      const until = performance.now() + delay + ((turn * 370) % 600);
      waits.set(media, Math.max(waits.get(media) ?? 0, until));
    };
    prototype.play = function () {
      take(this);
      wanted.add(this);
      return waits.has(this) ? Promise.resolve() : play.call(this);
    };
    prototype.pause = function () {
      wanted.delete(this);
      waits.delete(this);
      pause.call(this);
    };
    Object.defineProperty(prototype, "paused", {
      ...native,
      get(this: HTMLMediaElement) {
        return silent(this) && !(wanted.has(this) && waits.has(this));
      },
    });
    for (const [name, then] of [
      ["src", take],
      ["currentTime", (media: HTMLMediaElement) => wait(media, 700)],
      ["playbackRate", (media: HTMLMediaElement) => wait(media, 1_500)],
    ] as const) {
      const own = Object.getOwnPropertyDescriptor(prototype, name);
      Object.defineProperty(prototype, name, {
        ...own,
        set(this: HTMLMediaElement, value: unknown) {
          const before = own?.get?.call(this);
          own?.set?.call(this, value);
          if (before !== value) then(this);
        },
      });
    }
    const seen = { stretches: [] as Stretch[], most: 0 };
    (window as unknown as OnePlayer).polytourTelevision = seen;
    let heard = false;
    setInterval(() => {
      for (const [media, until] of waits)
        if (performance.now() >= until) {
          waits.delete(media);
          if (wanted.has(media)) void play.call(media).catch(() => {});
        }
      const files = [...document.querySelectorAll("video")].filter(
        (video) => video.networkState !== HTMLMediaElement.NETWORK_EMPTY,
      );
      seen.most = Math.max(seen.most, files.length);
      const sound = files.some(
        (video) =>
          !silent(video) &&
          !video.muted &&
          video.volume > 0.01 &&
          video.readyState > 2,
      );
      const last = seen.stretches.at(-1);
      if (sound && heard && last) last.to = Date.now();
      else if (sound) seen.stretches.push({ from: Date.now(), to: Date.now() });
      heard = sound;
    }, 50);
  };

  test("a television with one player hears each piece in one go", async ({
    page,
  }) => {
    await lightBoard(page);
    // Twenty seconds before the next piece, by the clock of this page.
    const change = airingAt("lobby", Date.now()).next.startsAt;
    await page.addInitScript(
      (wrongBy) => {
        const { now } = Date;
        Date.now = () => now() + wrongBy;
      },
      change - 20_000 - Date.now(),
    );
    await page.addInitScript(onePlayer);
    const heard = () =>
      page.evaluate(() => {
        const { stretches, most } = (window as unknown as OnePlayer)
          .polytourTelevision;
        return { stretches, most, now: Date.now() };
      });
    await page.goto("/tv");
    await expect.poll(() => videos(page)).toEqual(SILENT);
    await page.keyboard.press("ArrowDown");
    await expect
      .poll(async () => (await heard()).now, { timeout: 60_000 })
      .toBeGreaterThan(change + 15_000);
    const { stretches, most, now } = await heard();
    expect(most).toBe(1);
    expect(stretches).toHaveLength(2);
    const [before, after] = stretches as [Stretch, Stretch];
    expect(Math.abs(before.to - change)).toBeLessThan(500);
    expect(after.from - before.to).toBeLessThan(3_000);
    expect(now - after.to).toBeLessThan(500);
    // Something else on the television stops it: it comes back by itself.
    await page.evaluate(() => document.querySelector("video")?.pause());
    await expect
      .poll(async () => (await heard()).stretches.length)
      .toBeGreaterThan(2);
    await expect.poll(() => videos(page)).toEqual(MUSICAL);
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
