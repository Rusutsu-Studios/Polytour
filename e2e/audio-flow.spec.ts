import {
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
  test,
} from "@playwright/test";
import {
  audioUrl,
  MUSIC,
  type MusicId,
  recordingsOf,
  SOUND_IDS,
} from "../src/client/audio/catalogue.js";
import { MIX, volumeGain } from "../src/client/audio/mix.js";
import { airingAt } from "../src/client/audio/timeline.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { addBots } from "./lobby.js";

type AudioWindow = Window & {
  polytourMusic: () => {
    path: string;
    place: number;
    /** When this piece started, by the clock of the machine, in milliseconds. */
    startedAt: number;
    paused: boolean;
    volume: number;
  }[];
};

/** Follows the music players the page creates; they are never in the DOM. */
async function watchMusic(page: Page) {
  await page.addInitScript(() => {
    // A piece plays from memory: remember which file each address there holds.
    const files = new WeakMap<Blob, string>();
    const paths = new Map<string, string>();
    const { blob } = Response.prototype;
    Response.prototype.blob = async function () {
      const file = await blob.call(this);
      files.set(file, new URL(this.url).pathname);
      return file;
    };
    const { createObjectURL } = URL;
    URL.createObjectURL = (file) => {
      const url = createObjectURL.call(URL, file);
      const path = file instanceof Blob ? files.get(file) : undefined;
      if (path) paths.set(url, path);
      return url;
    };
    const players: HTMLMediaElement[] = [];
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function () {
      if (!players.includes(this)) players.push(this);
      return play.call(this);
    };
    const { timeOrigin } = performance;
    (window as unknown as AudioWindow).polytourMusic = () =>
      players.flatMap((media) => {
        const path = paths.get(media.src);
        if (!path?.startsWith("/assets/audio/")) return [];
        const place = media.currentTime;
        return {
          path,
          place,
          startedAt: timeOrigin + performance.now() - place * 1_000,
          paused: media.paused,
          volume: media.volume,
        };
      });
  });
  const files: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/assets/audio/")) files.push(pathname);
  });
  const pieces = () =>
    page.evaluate(() => (window as unknown as AudioWindow).polytourMusic());
  const heard = async () =>
    (await pieces()).filter(({ paused, volume }) => !paused && volume > 0);
  return {
    files,
    pieces,
    heard,
    audible: async () => (await heard()).map(({ path }) => path),
  };
}

test("serves every audio file the game can play", async ({ request }) => {
  for (const id of [...(Object.keys(MUSIC) as MusicId[]), ...SOUND_IDS]) {
    const response = await request.get(audioUrl(id));
    expect(response.status(), id).toBe(200);
    expect(response.headers()["content-type"], id).toMatch(/webm/);
  }
});

test("waits for a first click, changes music with the match and remembers the mute", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const { files, audible } = await watchMusic(page);
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Jouer", exact: true }),
  ).toBeVisible();
  await page.waitForLoadState("load");
  expect(files).toEqual([]);

  const elevator = audioUrl("local-forecast-elevator");
  await page.locator("#player-name").click();
  await expect.poll(audible).toEqual([elevator]);
  await page.locator("#player-name").fill("Ada");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await addBots(page, 1);
  // The same piece goes on. It is silent for an instant when it finds its place again.
  await expect.poll(audible).toEqual([elevator]);

  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  const matchMusic = (Object.keys(MUSIC) as MusicId[])
    .filter((id) => id !== "local-forecast-elevator")
    .map(audioUrl);
  await expect
    .poll(async () => {
      const playing = await audible();
      return playing.length === 1 && matchMusic.includes(playing[0] ?? "");
    })
    .toBe(true);

  await expect(page.locator(".start-order-dialog[open]")).toHaveCount(0);
  const mute = page.locator(".game-tools .sound-toggle");
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await mute.dispatchEvent("click");
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect.poll(audible).toEqual([]);

  await page.reload();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  files.length = 0;
  await page.mouse.click(5, 5);
  await page.waitForTimeout(500);
  expect(files).toEqual([]);
  await mute.dispatchEvent("click");
  await page.mouse.click(5, 5);
  await expect.poll(async () => (await audible()).length).toBe(1);
  expect(errors).toEqual([]);
});

test("plays the same music at the same moment in two matches", async ({
  browser,
  baseURL,
}) => {
  const players = await Promise.all(
    // The second computer is nine seconds slow.
    [0, -9_000].map(async (skew) => {
      const context = await browser.newContext({ baseURL });
      const page = await context.newPage();
      await page.addInitScript((wrongBy) => {
        const now = Date.now;
        Date.now = () => now() + wrongBy;
      }, skew);
      return { context, page, music: await watchMusic(page) };
    }),
  );
  /** How late each screen is, in seconds, or null without the right piece. */
  const late = (scene: "lobby" | "game") =>
    Promise.all(
      players.map(async ({ music }) => {
        const [piece, ...others] = await music.heard();
        const { current } = airingAt(scene, Date.now());
        return piece && !others.length && piece.path === audioUrl(current.id)
          ? (piece.startedAt - current.startsAt) / 1_000
          : null;
      }),
    );
  const together = (scene: "lobby" | "game") =>
    expect
      .poll(
        async () =>
          (await late(scene)).every(
            (seconds) => seconds !== null && Math.abs(seconds) < 0.1,
          ),
        { timeout: 30_000 },
      )
      .toBe(true);

  for (const [index, { page }] of players.entries()) {
    await page.goto("/");
    await page.locator("#player-name").fill(`Ada ${index + 1}`);
    await page.getByRole("button", { name: "Jouer", exact: true }).click();
    await addBots(page, 1);
  }
  await together("lobby");
  for (const { page } of players)
    await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await together("game");
  for (const { context } of players) await context.close();
});

/** The browser of an LG television of 2025, as LG documents it. */
const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";

test("a phone plays along with a television that starts late", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const contexts: BrowserContext[] = [];
  const open = async (options: BrowserContextOptions) => {
    const context = await browser.newContext({
      ...options,
      baseURL,
      locale: "fr-CH",
    });
    contexts.push(context);
    await context.addInitScript(() => {
      localStorage.setItem(
        "polytour.settings.v1",
        JSON.stringify({ version: 1, locale: "fr", graphics: "toaster" }),
      );
    });
    return context.newPage();
  };
  const tv = await open({
    viewport: { width: 1280, height: 720 },
    userAgent: TELEVISION,
  });
  // Its sound comes 0.8 s after a jump, then 0.8 s later each time: it starts the
  // next piece as much earlier as this one was late.
  await tv.addInitScript(() => {
    const { prototype } = HTMLMediaElement;
    const { play, pause } = prototype;
    const own = Object.getOwnPropertyDescriptor(prototype, "currentTime");
    const stopped = Object.getOwnPropertyDescriptor(prototype, "paused");
    const waits = new Set<HTMLMediaElement>();
    let jumps = 0;
    Object.defineProperty(prototype, "currentTime", {
      ...own,
      set(this: HTMLMediaElement, place: number) {
        own?.set?.call(this, place);
        pause.call(this);
        waits.add(this);
        jumps += 1;
        setTimeout(() => {
          waits.delete(this);
          void play.call(this).catch(() => {});
        }, jumps * 800);
      },
    });
    Object.defineProperty(prototype, "paused", {
      ...stopped,
      get(this: HTMLMediaElement) {
        return !waits.has(this) && stopped?.get?.call(this);
      },
    });
    prototype.play = function () {
      return waits.has(this) ? Promise.resolve() : play.call(this);
    };
  });
  await tv.goto("/tv");
  await tv.keyboard.press("ArrowDown");
  await tv.getByRole("button", { name: /Nouvelle partie/ }).click();
  const ticket = tv.locator(".join-ticket-room");
  await expect(ticket).toHaveText(/^[A-Z0-9]{6}$/);
  const code = await ticket.textContent();
  const join = async (name: string) => {
    const page = await open({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const music = await watchMusic(page);
    await page.goto(`/?room=${code}&tv`);
    await page.locator("input").first().fill(name);
    await page.locator("input").first().press("Enter");
    await expect(page.locator(".ctl-lobby")).toBeVisible();
    return { page, music };
  };
  /** Three times in a row: late on the television, and there on each phone. */
  const together = async (
    scene: "lobby" | "game",
    phones: Awaited<ReturnType<typeof join>>[],
  ) => {
    let times = 0;
    await expect
      .poll(
        async () => {
          const [shown, ...heard] = await Promise.all([
            tv.evaluate(() => {
              const video = document.querySelector("video");
              return video && !video.muted && video.volume > 0.01
                ? performance.timeOrigin +
                    performance.now() -
                    video.currentTime * 1_000
                : null;
            }),
            ...phones.map(({ music }) => music.heard()),
          ]);
          const { current } = airingAt(scene, Date.now());
          const right =
            shown !== null &&
            shown - current.startsAt > 500 &&
            heard.every(
              ([piece, ...others]) =>
                piece?.path === audioUrl(current.id) &&
                others.length === 0 &&
                Math.abs(piece.startedAt - shown) < 100,
            );
          times = right ? times + 1 : 0;
          return times;
        },
        { timeout: 45_000, intervals: [300] },
      )
      .toBeGreaterThanOrEqual(3);
  };

  const anna = await join("Anna");
  await together("lobby", [anna]);
  // The television has said it by now: the room tells whoever comes later.
  const ben = await join("Ben");
  await together("lobby", [anna, ben]);
  await anna.page.getByRole("button", { name: /Démarrer/ }).click();
  await together("game", [anna, ben]);
  for (const context of contexts) await context.close();
});

test("comes back where the others are, however slowly it starts again", async ({
  page,
}) => {
  const { pieces } = await watchMusic(page);
  // The clock alone decides what plays: here a piece began a moment ago, so the
  // next one, which starts at another time, stays far from this test.
  const { startsAt } = airingAt("lobby", Date.now()).current;
  await page.addInitScript(
    (ahead) => {
      const { now } = Date;
      Date.now = () => now() + ahead;
    },
    startsAt + 5_000 - Date.now(),
  );
  // The first start is normal. The next ones take longer than the fade-in.
  await page.addInitScript(() => {
    const { play } = HTMLMediaElement.prototype;
    let starts = 0;
    HTMLMediaElement.prototype.play = async function () {
      if (this.src.startsWith("blob:")) starts += 1;
      if (starts > 1) await new Promise((done) => setTimeout(done, 500));
      return play.call(this);
    };
  });
  const music = async () =>
    (await pieces()).at(-1) ?? { startedAt: 0, paused: true, volume: 0 };
  await page.goto("/");
  await page.locator("#player-name").click();
  // The piece has to download first, which can be slow online.
  const volume = MIX.music * volumeGain(0.5);
  await expect
    .poll(async () => (await music()).volume, { timeout: 30_000 })
    .toBeCloseTo(volume, 2);

  const mute = page.locator(".sound-toggle");
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  const { startedAt } = await music();
  for (const [stop, resume] of [
    [() => mute.click(), () => mute.click()],
    [() => hide(true), () => hide(false)],
  ] as const) {
    await stop();
    await expect.poll(async () => (await music()).paused).toBe(true);
    await page.waitForTimeout(1_000);
    await resume();
    await expect
      .poll(async () => (await music()).volume)
      .toBeCloseTo(volume, 2);
    // It went on for the others meanwhile: the piece still started when it did.
    expect(
      Math.abs((await music()).startedAt - startedAt) / 1_000,
    ).toBeLessThan(0.1);
  }
});

test("sets both volumes and shows the music credits in the audio settings", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await page.locator(".personal-settings-trigger").click();
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  const music = panel.getByRole("slider", { name: "Musique", exact: true });
  const effects = panel.getByRole("slider", { name: "Bruitages", exact: true });
  await expect(music).toHaveValue("0.5");
  await expect(effects).toHaveValue("0.7");
  await music.press("ArrowLeft");
  await effects.press("End");
  await expect(music).toHaveAttribute("aria-valuetext", "45 %");
  await expect(effects).toHaveAttribute("aria-valuetext", "100 %");
  await panel.getByRole("checkbox", { name: "Couper le son" }).check();
  await expect(music).toBeDisabled();
  await panel.getByText("Crédits audio", { exact: true }).click();
  await expect(panel).toContainText("Kevin MacLeod (incompetech.com)");
  await expect(
    panel.getByRole("link", { name: /Creative Commons: By Attribution 4\.0/ }),
  ).toHaveAttribute("href", "https://creativecommons.org/licenses/by/4.0/");
  for (const { title } of [
    ...Object.values(MUSIC),
    ...SOUND_IDS.flatMap(recordingsOf),
  ])
    await expect(panel).toContainText(title);
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    const layout = await page.locator(".pause-dialog").evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const body = element.querySelector(".pause-dialog-body");
      return {
        top: rect.top,
        bottom: rect.bottom,
        pageWidth: document.documentElement.scrollWidth,
        overflow: (body?.scrollWidth ?? 0) - (body?.clientWidth ?? 0),
      };
    });
    expect(layout.top).toBeGreaterThanOrEqual(0);
    expect(layout.bottom).toBeLessThanOrEqual(viewport.height);
    expect(layout.pageWidth).toBe(viewport.width);
    expect(layout.overflow).toBe(0);
    await page.screenshot({
      path: `.local/verification/audio-${testInfo.project.name}-${viewport.width}.png`,
    });
  }
  await page.reload();
  await page.locator(".personal-settings-trigger").click();
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  await expect(
    panel.getByRole("checkbox", { name: "Couper le son" }),
  ).toBeChecked();
  await expect(music).toHaveValue("0.45");
  await expect(effects).toHaveValue("1");
});
