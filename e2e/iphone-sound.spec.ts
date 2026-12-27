import {
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { audioUrl, SOUND_IDS } from "../src/client/audio/catalogue.js";
import { MIX, volumeGain } from "../src/client/audio/mix.js";
import { mp3Url } from "../src/client/audio/mp3.js";
import {
  type Airing,
  airingAt,
  type MusicScene,
} from "../src/client/audio/timeline.js";
import { IPHONE, imitateIPhone, phoneSound } from "./iphone.js";
import { addBots } from "./lobby.js";

/** Milliseconds. Two sounds this close in one room make no echo. */
const TOGETHER = 50;

const settings = (values: object = {}) =>
  JSON.stringify({ version: 1, locale: "fr", graphics: "toaster", ...values });

/** An imitated iPhone on the production build, and every sound file it asks for. */
async function openPhone(context: BrowserContext, saved = settings()) {
  await imitateIPhone(context);
  await context.addInitScript((values) => {
    if (!localStorage.getItem("polytour.settings.v1"))
      localStorage.setItem("polytour.settings.v1", values);
  }, saved);
  const page = await context.newPage();
  const files: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/assets/audio/")) files.push(pathname);
  });
  return { page, files, errors };
}
const read = <Answer>(
  page: Page,
  ask: Parameters<Awaited<ReturnType<typeof phoneSound>>["evaluate"]>[0],
) => phoneSound(page).then((sound) => sound.evaluate(ask)) as Promise<Answer>;
const levelOf = (page: Page) =>
  read<number | null>(page, (sound) => sound.level());
const stateOf = (page: Page) => read<string>(page, (sound) => sound.state());

/** What comes out of the phone, against a piece that started at this time. */
const heard = async (page: Page, { id, startsAt }: Airing) =>
  (await phoneSound(page)).evaluate(
    (sound, [file, start]) => sound.compare(file, start),
    [mp3Url(audioUrl(id)), startsAt] as const,
  );
/** Three times in a row: that piece, at the place of everybody else. */
async function expectTogether(page: Page, airing: () => Airing) {
  let times = 0;
  await expect
    .poll(
      async () => {
        const { late, alike } = await heard(page, airing());
        times = alike > 0.6 && Math.abs(late) < TOGETHER ? times + 1 : 0;
        return times;
      },
      { timeout: 30_000, intervals: [300] },
    )
    .toBeGreaterThanOrEqual(3);
}
const now = (scene: MusicScene) => () => airingAt(scene, Date.now()).current;

/** This much later than the computer: the clock alone decides what plays. */
const setAhead = (page: Page, ahead: number) =>
  page.addInitScript((by) => {
    const { now } = Date;
    Date.now = () => now() + by;
  }, ahead);

test.describe("an iPhone", () => {
  let context: BrowserContext;
  test.beforeEach(async ({ browser, baseURL }) => {
    context = await browser.newContext({ ...IPHONE, baseURL });
  });
  test.afterEach(async () => {
    await context.close();
  });

  test("is heard after one touch, as loud as its sliders say", async () => {
    const { page, files, errors } = await openPhone(context);
    const response = await page.goto("/");
    // Without this right, a phone in silent mode refuses what we ask of it.
    expect(response?.headers()["permissions-policy"] ?? "").not.toContain(
      "microphone",
    );
    await page.waitForLoadState("load");
    await expect(page.locator("#player-name")).toBeVisible();
    expect(files).toEqual([]);
    expect(await read(page, (sound) => sound.contexts)).toBe(0);

    await page.locator("#player-name").tap();
    await expectTogether(page, now("lobby"));
    expect(await read(page, (sound) => sound.sessions)).toEqual(["playback"]);
    const loud = async () => (await heard(page, now("lobby")())).gain;
    const expected = (volume: number) => MIX.music * volumeGain(volume);
    // As an amplitude, within half a decibel.
    const expectLoud = (volume: number) =>
      expect
        .poll(async () => Math.abs((await loud()) / expected(volume) - 1))
        .toBeLessThan(0.06);
    await expectLoud(0.5);

    await page.locator(".personal-settings-trigger").tap();
    await page.getByRole("tab", { name: "Audio", exact: true }).tap();
    const music = page.getByRole("slider", { name: "Musique", exact: true });
    await music.press("End");
    await expectLoud(1);
    for (let step = 0; step < 15; step += 1) await music.press("ArrowLeft");
    await expectLoud(0.25);

    // Without music, the player's own goes on and the game has nothing to say.
    await music.press("Home");
    await expect.poll(() => levelOf(page)).toBeNull();
    expect(await stateOf(page)).toBe("running");
    const mute = page.getByRole("checkbox", { name: "Couper le son" });
    await mute.check();
    await expect.poll(() => stateOf(page)).toBe("suspended");
    expect(await read(page, (sound) => sound.sessions)).toEqual([
      "playback",
      "ambient",
      "auto",
    ]);
    await mute.uncheck();
    await music.press("End");
    await expectTogether(page, now("lobby"));

    // One output, no other player, and no file it cannot be sure of.
    expect(
      await read(page, (sound) => [sound.contexts, sound.players]),
    ).toEqual([1, 0]);
    expect(files.filter((file) => !file.endsWith(".mp3"))).toEqual([]);
    expect(new Set(files).size).toBe(SOUND_IDS.length + 1);
    expect(errors).toEqual([]);
  });

  test("goes from piece to piece and through a call without a touch", async () => {
    const { page, files } = await openPhone(context);
    // The next piece starts in twenty seconds.
    const { next } = airingAt("lobby", Date.now());
    const ahead = next.startsAt - 20_000 - Date.now();
    await setAhead(page, ahead);
    /** By the clock of this test: only what the page reads is ahead. */
    const airing = () => {
      const { current } = airingAt("lobby", Date.now() + ahead);
      return { ...current, startsAt: current.startsAt - ahead };
    };
    await page.goto("/");
    await page.locator("#player-name").tap();
    await expectTogether(page, airing);
    const before = airing().startsAt;
    await expect.poll(airing, { timeout: 30_000 }).not.toMatchObject({
      startsAt: before,
    });
    // Once the piece before has left.
    await page.waitForTimeout(4_000);
    await expectTogether(page, airing);
    expect(new Set(files.filter((file) => file.includes("music-"))).size).toBe(
      1,
    );

    // A call, then an alarm after which the phone leaves the page asleep.
    for (const comesBack of [true, false]) {
      await (await phoneSound(page)).evaluate((sound) => sound.interrupt());
      expect(await stateOf(page)).toBe("interrupted");
      await page.waitForTimeout(2_000);
      expect(await levelOf(page)).toBeNull();
      await (await phoneSound(page)).evaluate(
        (sound, again) => sound.release(again),
        comesBack,
      );
      await expectTogether(page, airing);
    }
    expect(await read(page, (sound) => sound.players)).toBe(0);
  });

  test("plays the music and the sounds of a match with its board", async () => {
    test.setTimeout(180_000);
    const { page, files, errors } = await openPhone(context);
    await page.goto("/");
    await page.locator("#player-name").fill("Ada");
    await page.getByRole("button", { name: "Jouer", exact: true }).tap();
    await addBots(page, 1);
    await page.getByRole("button", { name: "Démarrer la partie" }).tap();
    await expect(page.locator(".roll-button")).toBeVisible({ timeout: 60_000 });
    await expectTogether(page, now("game"));

    // Without the music, what is left is the sounds of the board.
    await page.evaluate(
      (values) => {
        localStorage.setItem("polytour.settings.v1", values);
      },
      settings({ musicVolume: 0, soundVolume: 1 }),
    );
    await page.reload();
    const roll = page.locator(".roll-button");
    await expect(roll).toBeVisible({ timeout: 60_000 });
    files.length = 0;
    await roll.tap();
    let loudest = Number.NEGATIVE_INFINITY;
    await expect
      .poll(
        async () => {
          loudest = Math.max(loudest, (await levelOf(page)) ?? loudest);
          // A button on its way out must not hold up the listening: on the island
          // no other one comes.
          if (await roll.isVisible())
            await roll.tap({ timeout: 500 }).catch(() => {});
          return loudest;
        },
        { timeout: 60_000, intervals: [150] },
      )
      .toBeGreaterThan(-45);
    expect(await read(page, (sound) => sound.sessions)).toEqual(["ambient"]);
    expect(files.filter((file) => !file.endsWith(".mp3"))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("tries the file of the others when it cannot read its own", async () => {
    const { page, files } = await openPhone(context);
    // Far from a change of piece: there the next one asks for its file as well.
    const { next } = airingAt("lobby", Date.now());
    await setAhead(page, next.startsAt - 100_000 - Date.now());
    const piece = audioUrl("local-forecast-elevator");
    await page.route(`**${mp3Url(piece)}`, (route) =>
      route.fulfill({ contentType: "audio/mpeg", body: "not a sound" }),
    );
    await page.goto("/");
    await page.locator("#player-name").tap();
    await expect.poll(() => levelOf(page), { timeout: 30_000 }).not.toBeNull();
    expect(files.filter((file) => file.endsWith(".webm"))).toEqual([piece]);
  });

  test("says in one picture what keeps it silent", async () => {
    const { page } = await openPhone(context);
    // A phone that ignores what we ask of its silent mode, without a word.
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "audioSession", {
        value: Object.freeze({ type: "auto" }),
      });
    });
    const code = /\/web-audio-[^/]*\.js$/;
    const piece = `**${mp3Url(audioUrl("local-forecast-elevator"))}`;
    await page.route(code, (route) => route.abort());
    await page.route(piece, (route) => route.abort());
    await page.goto("/");
    const report = page.locator(".pause-debug-sound");
    const openReport = async () => {
      await page.locator(".personal-settings-trigger").tap();
      await page.getByRole("tab", { name: "Débogage" }).tap();
    };
    await openReport();
    await expect(report).toContainText("Web Audio (iPhone) · 26.6");
    await expect(report).toContainText("running");
    await expect(report).toContainText("Pas encore chargée");
    await expect(report).toContainText("load: TypeError");
    await expect(report).toContainText("auto, playback refusé");

    // The code comes with the next page, but the music does not. Some browsers ask
    // for a missing file again at the next touch; iPhones only do since 2026:
    // https://bugs.webkit.org/show_bug.cgi?id=319492
    await page.unroute(code);
    await page.reload();
    await openReport();
    await expect(report).toContainText("14 / 14");
    await expect(report).toContainText("local-forecast-elevator: TypeError");
    await expect(report).toBeInViewport({ ratio: 1 });
  });
});

/** The browser of an LG television of 2025, as LG documents it. */
const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";
/** How late the sound of this television comes after each start. */
const TELEVISION_DELAY = 800;

test("an iPhone plays along with a television that starts late", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const contexts: BrowserContext[] = [];
  const contextOf = async (options: BrowserContextOptions) => {
    const context = await browser.newContext({
      locale: "fr-CH",
      ...options,
      baseURL,
    });
    contexts.push(context);
    return context;
  };
  const tvContext = await contextOf({
    viewport: { width: 1280, height: 720 },
    userAgent: TELEVISION,
  });
  await tvContext.addInitScript((values) => {
    localStorage.setItem("polytour.settings.v1", values);
  }, settings());
  const tv = await tvContext.newPage();
  await tv.addInitScript((delay) => {
    const { prototype } = HTMLMediaElement;
    const { play, pause } = prototype;
    const place = Object.getOwnPropertyDescriptor(prototype, "currentTime");
    const paused = Object.getOwnPropertyDescriptor(prototype, "paused");
    const waits = new Set<HTMLMediaElement>();
    Object.defineProperty(prototype, "currentTime", {
      ...place,
      set(this: HTMLMediaElement, to: number) {
        place?.set?.call(this, to);
        pause.call(this);
        waits.add(this);
        setTimeout(() => {
          waits.delete(this);
          void play.call(this).catch(() => {});
        }, delay);
      },
    });
    Object.defineProperty(prototype, "paused", {
      ...paused,
      get(this: HTMLMediaElement) {
        return !waits.has(this) && paused?.get?.call(this);
      },
    });
    prototype.play = function () {
      return waits.has(this) ? Promise.resolve() : play.call(this);
    };
  }, TELEVISION_DELAY);
  await tv.goto("/tv");
  await tv.keyboard.press("ArrowDown");
  await tv.getByRole("button", { name: /Nouvelle partie/ }).click();
  const ticket = tv.locator(".join-ticket-room");
  await expect(ticket).toHaveText(/^[A-Z0-9]{6}$/);
  const code = await ticket.textContent();

  const { page, files } = await openPhone(await contextOf(IPHONE));
  await page.goto(`/?room=${code}&tv`);
  await page.locator("input").first().fill("Anna");
  // The one touch of the whole evening before the match.
  await page.getByRole("button", { name: /^Rejoindre/ }).tap();
  await expect(page.locator(".ctl-lobby")).toBeVisible();

  /** When the piece of the television would have started, by what it plays now. */
  const shown = () =>
    tv.evaluate(() => {
      const video = document.querySelector("video");
      return video && !video.muted && !video.paused && video.volume > 0.01
        ? performance.timeOrigin + performance.now() - video.currentTime * 1_000
        : null;
    });
  const together = async (
    scene: MusicScene,
    /** Whether the television is that many milliseconds behind the radio. */
    expected: (lateness: number) => boolean,
  ) => {
    let times = 0;
    await expect
      .poll(
        async () => {
          const startsAt = await shown();
          const { id, ...airing } = airingAt(scene, Date.now()).current;
          if (startsAt === null) return 0;
          const { late, alike } = await heard(page, { id, startsAt });
          const right =
            expected(startsAt - airing.startsAt) &&
            alike > 0.6 &&
            Math.abs(late) < TOGETHER;
          times = right ? times + 1 : 0;
          return times;
        },
        { timeout: 45_000, intervals: [300] },
      )
      .toBeGreaterThanOrEqual(3);
  };
  await together("lobby", (lateness) => lateness > TELEVISION_DELAY / 2);
  await addBots(page, 1);
  await page.getByRole("button", { name: /Démarrer/ }).tap();
  // It knows its delay by now, and starts that much earlier: on time, or a few
  // milliseconds before it, and it stays there.
  await together(
    "game",
    (lateness) => Math.abs(lateness) < TELEVISION_DELAY / 2,
  );

  // One picture of this page tells a developer what the sound does.
  await page.getByRole("button", { name: "Menu pause", exact: true }).tap();
  const menu = page.locator(".pause-dialog");
  await menu.getByRole("button", { name: "Réglages", exact: true }).tap();
  await menu.getByRole("tab", { name: "Débogage" }).tap();
  const report = menu.locator(".pause-debug-sound");
  await expect(report).toContainText("Web Audio (iPhone)");
  await expect(report).toContainText("active (running)");
  await expect(report).toContainText("joue");
  await expect(report).toContainText(
    `${SOUND_IDS.length} / ${SOUND_IDS.length}`,
  );
  await expect(report).toContainText("playback");
  await expect(report).toContainText(/-\d+ dB/);
  await expect(report).toContainText("MP3, 0 ms");
  await expect(report).toBeInViewport({ ratio: 1 });
  expect(files.filter((file) => !file.endsWith(".mp3"))).toEqual([]);
  for (const context of contexts) await context.close();
});
