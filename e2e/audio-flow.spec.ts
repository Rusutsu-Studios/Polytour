import { expect, type Page, test } from "@playwright/test";
import {
  audioUrl,
  MUSIC,
  type MusicId,
  recordingsOf,
  SOUND_IDS,
} from "../src/client/audio/catalogue.js";
import { MIX, volumeGain } from "../src/client/audio/mix.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { addBots } from "./lobby.js";

type AudioWindow = Window & { polytourMedia: HTMLMediaElement[] };

/** Records the music players the page creates; they are never in the DOM. */
async function watchMusic(page: Page) {
  await page.addInitScript(() => {
    const surface = window as unknown as AudioWindow;
    surface.polytourMedia = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!surface.polytourMedia.includes(this))
        surface.polytourMedia.push(this);
      return play.call(this);
    };
  });
  const files: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/assets/audio/")) files.push(pathname);
  });
  return {
    files,
    audible: () =>
      page.evaluate(() =>
        (window as unknown as AudioWindow).polytourMedia
          .filter((media) => !media.paused && media.volume > 0)
          .map((media) => media.src.replace(location.origin, ""))
          .filter((path) => path.startsWith("/assets/audio/")),
      ),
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
  expect(await audible()).toEqual([elevator]);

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

test("resumes a piece where it was, however slowly it starts again", async ({
  page,
}) => {
  await watchMusic(page);
  // The first start is normal. The next ones take longer than the fade-in.
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    let starts = 0;
    HTMLMediaElement.prototype.play = async function () {
      if (this.src.includes("/assets/audio/")) starts += 1;
      if (starts > 1) await new Promise((done) => setTimeout(done, 500));
      return play.call(this);
    };
  });
  const music = () =>
    page.evaluate(() => {
      const media = (window as unknown as AudioWindow).polytourMedia.find(
        ({ src }) => src.includes("/assets/audio/"),
      );
      return media
        ? { at: media.currentTime, paused: media.paused, volume: media.volume }
        : { at: 0, paused: true, volume: 0 };
    });
  await page.goto("/");
  await page.locator("#player-name").click();
  // The piece has to download first, which can be slow online.
  await expect
    .poll(async () => (await music()).at, { timeout: 20_000 })
    .toBeGreaterThan(3);
  // A busy machine is still fading in here: wait for the full level.
  const volume = MIX.music * volumeGain(0.5);
  await expect.poll(async () => (await music()).volume).toBeCloseTo(volume, 2);

  const mute = page.locator(".sound-toggle");
  const hide = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  for (const [stop, resume] of [
    [() => mute.click(), () => mute.click()],
    [() => hide(true), () => hide(false)],
  ] as const) {
    await stop();
    await expect.poll(async () => (await music()).paused).toBe(true);
    const { at } = await music();
    await resume();
    await expect
      .poll(async () => (await music()).volume)
      .toBeCloseTo(volume, 2);
    expect((await music()).at).toBeGreaterThan(at);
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
