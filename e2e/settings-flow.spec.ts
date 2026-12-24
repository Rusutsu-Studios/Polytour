import { expect, test } from "@playwright/test";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { countFrames } from "./frames.js";
import { chooseLanguage } from "./language.js";
import { addBots } from "./lobby.js";

type Pictures = Window & {
  polytourFrames: number;
  polytourPictures: string[];
};

test.use({ reducedMotion: "no-preference" });

test("the shared personal panel fits desktop sizes and supports tab keys", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  const gear = page.locator(".personal-settings-trigger");
  await gear.press("Enter");
  const video = page.getByRole("tab", { name: "Vidéo", exact: true });
  await video.focus();
  await video.press("ArrowRight");
  const accessibility = page.getByRole("tab", {
    name: "Accessibilité",
    exact: true,
  });
  await expect(accessibility).toBeFocused();
  await expect(accessibility).toHaveAttribute("aria-selected", "true");
  await accessibility.press("Home");
  await expect(video).toBeFocused();
  await video.press("ArrowDown");
  await expect(accessibility).toBeFocused();
  await accessibility.press("ArrowUp");
  await expect(video).toBeFocused();
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    for (const [name, tab] of [
      ["video", video],
      ["accessibility", accessibility],
    ] as const) {
      await tab.click();
      const layout = await page.locator(".pause-dialog").evaluate((element) => {
        const rect = element.getBoundingClientRect();
        return {
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
          pageWidth: document.documentElement.scrollWidth,
          panelWidth: element.querySelector(".pause-dialog-body")?.clientWidth,
          panelScrollWidth:
            element.querySelector(".pause-dialog-body")?.scrollWidth,
        };
      });
      expect(layout.top).toBeGreaterThanOrEqual(0);
      expect(layout.left).toBeGreaterThanOrEqual(0);
      expect(layout.right).toBeLessThanOrEqual(viewport.width);
      expect(layout.bottom).toBeLessThanOrEqual(viewport.height);
      expect(layout.pageWidth).toBe(viewport.width);
      expect(layout.panelScrollWidth).toBe(layout.panelWidth);
      // Each category shows whole, without scrolling.
      expect(
        await page
          .locator(".settings-panel:not([hidden])")
          .evaluate((panel) => panel.scrollHeight - panel.clientHeight),
      ).toBeLessThanOrEqual(0);
      await page.screenshot({
        path: `.local/verification/settings-${testInfo.project.name}-${name}-${viewport.width}.png`,
      });
    }
  }
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  await expect(gear).toBeFocused();
});

test("the home page opens on the garden and remembers another board center", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  const board = page.locator(".welcome-board-preview .canvas-layer");
  const picker = page.getByRole("group", {
    name: "Centre du plateau",
    exact: true,
  });
  const garden = picker.getByRole("radio", { name: "Jardin", exact: true });
  const map = picker.getByRole("radio", { name: "Carte", exact: true });
  const centers = ["Jardin", "Ville 3D", "Classique", "Carte", "Tapis", "Ciel"];
  await expect(picker.locator(".center-tile")).toHaveText(centers);
  await expect(garden).toBeChecked();
  await expect(board).toHaveAttribute("data-board-center", "garden");
  await garden.focus();
  await page.keyboard.press("ArrowRight");
  await expect(board).toHaveAttribute("data-board-center", "town");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(map).toBeFocused();
  await expect(map).toBeChecked();
  await expect(board).toHaveAttribute("data-board-center", "map");
  for (const viewport of DESKTOP_SIZES) {
    await page.setViewportSize(viewport);
    const box = await picker.boundingBox();
    const footer = await page.locator(".lobby-footer").boundingBox();
    const form = await page.locator(".welcome-copy").boundingBox();
    if (!box || !footer || !form) throw new Error("Home page panels expected");
    expect(box.x).toBeGreaterThanOrEqual(form.x + form.width);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(footer.y);
    await page.screenshot({
      path: `.local/verification/board-center-${testInfo.project.name}-${viewport.width}.png`,
    });
  }
  await page.reload();
  await expect(map).toBeChecked();
  await expect(board).toHaveAttribute("data-board-center", "map");
  // The settings hold the same choice, for the lobby and the match.
  await page.locator(".personal-settings-trigger").click();
  const setting = page
    .locator(".pause-dialog")
    .getByRole("group", { name: "Centre du plateau", exact: true });
  await expect(setting.locator(".center-tile")).toHaveText(centers);
  await expect(
    setting.getByRole("radio", { name: "Carte", exact: true }),
  ).toBeChecked();
  await setting.getByRole("radio", { name: "Ciel", exact: true }).focus();
  await page.keyboard.press("Space");
  await expect(board).toHaveAttribute("data-board-center", "sky");
  await page.keyboard.press("Escape");
  await expect(
    picker.getByRole("radio", { name: "Ciel", exact: true }),
  ).toBeChecked();
  await map.check();
  // An invitation asks for a name only, on the board this player prefers.
  await page.goto("/?room=ABCD23");
  await expect(board).toHaveAttribute("data-board-center", "map");
  await expect(picker).toHaveCount(0);
});

test("a chosen middle is complete in the first picture drawn of it", async ({
  context,
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const drawn = await countFrames(page);
  await page.addInitScript(() => {
    const surface = window as unknown as Pictures;
    surface.polytourPictures = [];
    const nextFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      nextFrame((time) => {
        const before = surface.polytourFrames;
        callback(time);
        const board = document.querySelector<HTMLCanvasElement>(
          ".canvas-layer canvas",
        );
        if (board && surface.polytourFrames !== before)
          surface.polytourPictures.push(board.toDataURL());
      });
    // A busy computer: React's later work comes after the next picture.
    const { postMessage } = MessagePort.prototype;
    MessagePort.prototype.postMessage = function (...message: unknown[]) {
      setTimeout(() => Reflect.apply(postMessage, this, message), 50);
    };
  });
  await page.goto("/");
  const board = page.locator('.canvas-layer[data-scene-ready="true"]');
  await expect(board).toBeVisible();
  // Chosen in another tab: no click here for the board to answer at once.
  const other = await context.newPage();
  await other.goto("/");
  await page.bringToFront();
  for (const [name, center] of [
    ["Ville 3D", "town"],
    ["Jardin", "garden"],
    ["Ville 3D", "town"],
    ["Jardin", "garden"],
    ["Ville 3D", "town"],
  ]) {
    await drawn.rests();
    await page.evaluate(() => {
      const surface = window as unknown as Pictures;
      surface.polytourPictures = surface.polytourPictures.slice(-1);
    });
    await other.getByRole("radio", { name, exact: true }).check();
    await expect(board).toHaveAttribute("data-board-center", center);
    await drawn.rests();
    // The middle shown before, then the new one: never one half in its place.
    expect(
      await page.evaluate(
        () => new Set((window as unknown as Pictures).polytourPictures).size,
      ),
    ).toBe(2);
  }
});

test("the home page has its final layout before the board arrives", async ({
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
  // On a slow start the page's `load` waits for the held board, and never comes.
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator(".scene-loading")).toBeVisible();
  const place = page.locator(".welcome-board-preview");
  const picker = page.locator(".board-center-picker");
  // Its six pictures are there first too.
  await expect
    .poll(() =>
      picker
        .locator("img")
        .evaluateAll((images: HTMLImageElement[]) =>
          images.map((image) => image.naturalWidth),
        ),
    )
    .toEqual(Array(6).fill(320));
  const before = [await place.boundingBox(), await picker.boundingBox()];
  release();
  await expect(place.locator(".canvas-layer")).toHaveAttribute(
    "data-scene-ready",
    "true",
  );
  expect([await place.boundingBox(), await picker.boundingBox()]).toEqual(
    before,
  );
});

test("the home page offers no middle for a board drawn without WebGL", async ({
  page,
}) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await expect(page.locator(".flat-board")).toBeVisible();
  await expect(page.locator(".board-center-picker")).toHaveCount(0);
});

test("header, board, caption and choices each have their room in a browser window", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(
    page.locator(".welcome-board-preview .canvas-layer"),
  ).toHaveAttribute("data-scene-ready", "true");
  for (const locale of ["en", "fr"] as const) {
    await chooseLanguage(page, locale);
    // What the tabs and the address bar leave of a desktop screen, then the
    // narrowest windows, where the width limits the board and the choices.
    for (const viewport of [
      { width: 1920, height: 945 },
      { width: 1536, height: 730 },
      { width: 1366, height: 650 },
      { width: 1280, height: 720 },
      { width: 1280, height: 900 },
      { width: 1280, height: 1024 },
      { width: 1280, height: 1300 },
    ]) {
      await page.setViewportSize(viewport);
      // The canvas follows the window a moment later.
      await expect
        .poll(() =>
          page.locator(".welcome-board-preview").evaluate((frame) => {
            const canvas = frame.querySelector("canvas");
            return canvas
              ? Math.abs(canvas.clientHeight - frame.clientHeight)
              : Number.POSITIVE_INFINITY;
          }),
        )
        .toBeLessThanOrEqual(1);
      const room = await page.evaluate(() => {
        const box = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) throw new Error(`${selector} missing`);
          return element.getBoundingClientRect();
        };
        const canvas = box(".welcome-board-preview canvas");
        // The framing keeps this much of the canvas free round the board.
        const stadium = canvas.top + canvas.height * 0.03;
        const corner = canvas.left + canvas.width * 0.03;
        const levels = document.querySelector(
          ".room-settings--quick .toy-segments",
        );
        if (!levels) throw new Error("Bot levels missing");
        const caption = box(".board-center-picker legend");
        const tiles = box(".board-center-picker .center-tiles");
        const panel = box(".welcome-copy");
        const logo = box(".topbar .brand");
        const pieces = [...document.querySelectorAll(".player-crew img")].map(
          (piece) => piece.getBoundingClientRect(),
        );
        if (pieces.length !== 4) throw new Error("Four pieces expected");
        return {
          scroll: document.documentElement.scrollHeight - innerHeight,
          header: stadium - box(".topbar-right").bottom,
          caption: caption.top - canvas.bottom,
          panel: caption.left - panel.right,
          corner: corner - panel.right,
          edge: innerWidth - tiles.right,
          levels: levels.scrollWidth - levels.clientWidth,
          choices: Math.min(
            tiles.top - canvas.bottom,
            tiles.left - caption.right,
          ),
          footer:
            box(".lobby-footer").top - Math.max(tiles.bottom, panel.bottom),
          pieces: Math.min(...pieces.map((piece) => piece.top - logo.bottom)),
          board: canvas.height / innerHeight,
        };
      });
      const where = `${locale} ${viewport.width}x${viewport.height}`;
      expect(room.scroll, `${where} scrolls`).toBeLessThanOrEqual(0);
      expect(room.header, `${where} header`).toBeGreaterThan(8);
      expect(room.caption, `${where} caption`).toBeGreaterThan(0);
      expect(room.panel, `${where} panel`).toBeGreaterThan(20);
      expect(room.corner, `${where} corner`).toBeGreaterThan(8);
      expect(room.edge, `${where} edge`).toBeGreaterThan(20);
      expect(room.levels, `${where} levels`).toBeLessThanOrEqual(0);
      expect(room.choices, `${where} choices`).toBeGreaterThanOrEqual(0);
      expect(room.footer, `${where} footer`).toBeGreaterThanOrEqual(0);
      expect(room.pieces, `${where} pieces`).toBeGreaterThan(0);
      expect(room.board, `${where} board`).toBeGreaterThan(0.68);
      await page.screenshot({
        path: `.local/verification/home-window-${testInfo.project.name}-${locale}-${viewport.width}x${viewport.height}.png`,
      });
    }
  }
});

test("legacy preferences migrate intact and shared settings update another open tab", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("polytour.locale", "en");
    localStorage.setItem("polytour.lowGraphics", "true");
    localStorage.setItem("polytour.reducedMotion", "false");
  });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await page.locator(".personal-settings-trigger").click();
  await expect(
    page.getByRole("radio", { name: "Low", exact: true }),
  ).toBeChecked();
  await page.getByRole("tab", { name: "Accessibility", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: "Off", exact: true }),
  ).toBeChecked();
  expect(
    await page.evaluate(() => ({
      saved: JSON.parse(localStorage.getItem("polytour.settings.v1") ?? "null"),
      locale: localStorage.getItem("polytour.locale"),
      graphics: localStorage.getItem("polytour.lowGraphics"),
      motion: localStorage.getItem("polytour.reducedMotion"),
    })),
  ).toEqual({
    saved: {
      version: 1,
      locale: "en",
      graphics: "low",
      boardCenter: "garden",
      boardCenterChosen: false,
      boardZoom: 1,
      boardViewLocked: false,
      reducedMotion: "off",
      muted: false,
      musicVolume: 0.5,
      soundVolume: 0.7,
    },
    locale: "en",
    graphics: "true",
    motion: "false",
  });

  const otherTab = await context.newPage();
  await otherTab.goto("/");
  await otherTab.locator(".personal-settings-trigger").click();
  await expect(
    otherTab.getByRole("radio", { name: "Low", exact: true }),
  ).toBeChecked();
  await otherTab.getByRole("radio", { name: "High", exact: true }).check();
  await page.getByRole("tab", { name: "Video", exact: true }).click();
  await expect(
    page.getByRole("radio", { name: "High", exact: true }),
  ).toBeChecked();
  await otherTab.getByRole("radio", { name: "Potato PC", exact: true }).check();
  await expect(
    page.getByRole("radio", { name: "Potato PC", exact: true }),
  ).toBeChecked();
  await otherTab.getByLabel("Language", { exact: true }).selectOption("fr");
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(page.getByLabel("Langue", { exact: true })).toHaveValue("fr");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await page.locator(".personal-settings-trigger").click();
  await expect(
    page.getByRole("radio", { name: "Potato PC", exact: true }),
  ).toBeChecked();
  await otherTab.close();
});

test("settings rows keep their ink, show keyboard focus and say when the view is locked", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".personal-settings-trigger").click();
  const dialog = page.locator(".pause-dialog");
  const shortcuts = dialog.locator(".settings-shortcuts");
  await expect(shortcuts).not.toContainText("La vue est verrouillée");
  await dialog
    .getByLabel("Verrouiller la vue du plateau", { exact: true })
    .check();
  await expect(shortcuts).toContainText("La vue est verrouillée");
  await dialog.locator(".settings-language select").focus();
  await page.keyboard.press("Tab");
  const panel = dialog.locator(".settings-panel:not([hidden])");
  await expect(panel).toBeFocused();
  // The sheet clips what leaves the page, so the ring is drawn inside it.
  await expect(panel).toHaveCSS("outline-style", "solid");
  await expect(panel).toHaveCSS("outline-offset", "-5px");
  // White, not ink: the header buttons sit on the violet bar.
  const close = dialog.getByRole("button", { name: "Fermer les réglages" });
  await close.focus();
  await expect(close).toHaveCSS("outline-color", "rgb(255, 255, 255)");
  await dialog.getByRole("tab", { name: "Accessibilité", exact: true }).click();
  const streamer = dialog.getByRole("button", {
    name: "Mode streamer",
    exact: true,
  });
  const ink = await panel.evaluate(
    (element) => getComputedStyle(element).color,
  );
  await streamer.click();
  await expect(streamer).toHaveAttribute("aria-pressed", "true");
  await expect(streamer).toHaveCSS("color", ink);
});

test("every setting stays reachable in a very short window", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".personal-settings-trigger").click();
  const dialog = page.locator(".pause-dialog");
  // A 1366x768 laptop at 175 % and 200 % browser zoom.
  for (const viewport of [
    { width: 780, height: 371 },
    { width: 683, height: 325 },
  ]) {
    await page.setViewportSize(viewport);
    for (const target of [
      dialog.getByRole("tab", { name: "Accessibilité", exact: true }),
      dialog.locator(".settings-language select"),
      dialog.getByRole("button", { name: "Plein écran", exact: true }),
    ]) {
      await target.scrollIntoViewIfNeeded();
      await expect(target).toBeInViewport({ ratio: 1 });
    }
  }
});

test("the settings sheet keeps its size and every category fits its entry", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Alice");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  const dialog = page.locator(".pause-dialog");
  for (const viewport of DESKTOP_SIZES) {
    await page.setViewportSize(viewport);
    await page.locator(".settings-trigger").click();
    for (const [locale, names] of [
      ["en", ["Rules", "Video", "Accessibility", "Audio", "Debug"]],
      ["fr", ["Règles", "Vidéo", "Accessibilité", "Audio", "Débogage"]],
    ] as const) {
      await dialog.locator(".settings-language select").selectOption(locale);
      await expect(dialog.getByRole("tab")).toHaveText([...names]);
      const boxes = [];
      for (const name of names) {
        await dialog.getByRole("tab", { name, exact: true }).click();
        boxes.push(await dialog.boundingBox());
        const layout = await dialog.evaluate((element) => {
          const panel = element.querySelector(".settings-panel:not([hidden])");
          if (!panel) throw new Error("Expected the selected page");
          return {
            sideways: panel.scrollWidth - panel.clientWidth,
            spilled: [...element.querySelectorAll("[role=tab] span")].filter(
              (label) => {
                const text = label.getBoundingClientRect();
                const entry = label.parentElement?.getBoundingClientRect();
                return !entry || text.right > entry.right - 8;
              },
            ).length,
          };
        });
        expect(layout).toEqual({ sideways: 0, spilled: 0 });
        // The yellow marker lies exactly under the chosen entry.
        await expect
          .poll(() =>
            dialog.evaluate((element) => {
              const top = (selector: string) =>
                element.querySelector(selector)?.getBoundingClientRect().top;
              return (
                (top(".settings-tab-marker") ?? Number.NaN) -
                (top('[role="tab"][aria-selected="true"]') ?? Number.NaN)
              );
            }),
          )
          .toBeCloseTo(0, 0);
      }
      for (const box of boxes) expect(box).toEqual(boxes[0]);
    }
    // The video page needs no scrolling on any supported desktop.
    await dialog.getByRole("tab", { name: "Vidéo", exact: true }).click();
    expect(
      await dialog
        .locator(".settings-panel:not([hidden])")
        .evaluate((panel) => panel.scrollHeight - panel.clientHeight),
    ).toBe(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

test("Potato PC reduces motion by default and no graphics choice changes the saved answer", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".personal-settings-trigger").click();
  const video = page.getByRole("tab", { name: "Vidéo", exact: true });
  const accessibility = page.getByRole("tab", {
    name: "Accessibilité",
    exact: true,
  });
  const graphics = page.getByRole("group", { name: "Graphismes", exact: true });
  const motion = page.getByRole("group", {
    name: "Réduire les animations",
    exact: true,
  });
  const answer = (name: string) =>
    motion.getByRole("radio", { name, exact: true });
  const quality = (name: string) =>
    graphics.getByRole("radio", { name, exact: true });
  const reduced = (value: "true" | "false") =>
    expect(page.locator("main")).toHaveAttribute("data-reduced-motion", value);
  await expect(graphics.locator("label")).toHaveText([
    "Potato PC",
    "Faible",
    "Élevé",
  ]);
  await quality("Potato PC").check();
  await reduced("true");
  await quality("Faible").check();
  await reduced("false");
  await quality("Potato PC").check();
  await accessibility.click();
  await expect(answer("Système")).toBeChecked();
  await answer("Désactivé").check();
  await reduced("false");
  await page.reload();
  await reduced("false");
  await page.locator(".personal-settings-trigger").click();
  await expect(quality("Potato PC")).toBeChecked();
  await accessibility.click();
  await expect(answer("Désactivé")).toBeChecked();
  await answer("Activé").check();
  await video.click();
  await quality("Élevé").check();
  await reduced("true");
  await accessibility.click();
  await expect(answer("Activé")).toBeChecked();
  await answer("Système").check();
  await reduced("false");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await reduced("true");
  await video.click();
  await quality("Faible").check();
  await quality("Élevé").check();
  await reduced("true");
});

test("System follows operating-system motion changes while explicit answers survive reload", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".personal-settings-trigger").click();
  await page.getByRole("tab", { name: "Accessibilité", exact: true }).click();
  const motion = page.getByRole("group", {
    name: "Réduire les animations",
    exact: true,
  });
  await expect(
    motion.getByRole("radio", { name: "Système", exact: true }),
  ).toBeChecked();
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "true",
  );
  await motion.getByRole("radio", { name: "Désactivé", exact: true }).check();
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await page.reload();
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await page.locator(".personal-settings-trigger").click();
  await page.getByRole("tab", { name: "Accessibilité", exact: true }).click();
  await expect(
    motion.getByRole("radio", { name: "Désactivé", exact: true }),
  ).toBeChecked();
  await motion.getByRole("radio", { name: "Activé", exact: true }).check();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "true",
  );
  await motion.getByRole("radio", { name: "Système", exact: true }).check();
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "true",
  );
});

test("Video enters and exits the browser fullscreen mode", async ({ page }) => {
  await page.goto("/");
  await page.locator(".personal-settings-trigger").click();
  const fullscreen = page.getByRole("button", {
    name: "Plein écran",
    exact: true,
  });
  if (!(await page.evaluate(() => document.fullscreenEnabled))) {
    await expect(fullscreen).toBeDisabled();
    return;
  }
  await fullscreen.click();
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(true);
  const exit = page.getByRole("button", {
    name: "Quitter le plein écran",
    exact: true,
  });
  await expect(exit).toHaveAttribute("aria-pressed", "true");
  await exit.click();
  await expect
    .poll(() => page.evaluate(() => Boolean(document.fullscreenElement)))
    .toBe(false);
  await expect(fullscreen).toHaveAttribute("aria-pressed", "false");
});

test("production measures the connection only while Debug is open, and shows badges only with the debug flag", async ({
  page,
}, testInfo) => {
  test.skip(
    testInfo.project.name !== "production",
    "Checks the production bundle, where DEV is false.",
  );
  let probes = 0;
  await page.route("**/connection-probe.txt**", (route) => {
    probes += 1;
    return route.fulfill({
      status: 200,
      body: "polytour-connection-probe-v1",
      contentType: "text/plain",
    });
  });
  // Any extra frame on the game socket is a diagnostic one.
  let diagnostics = 0;
  page.on("websocket", (socket) =>
    socket.on("framesent", ({ payload }) => {
      if (/debug/.test(String(payload))) diagnostics += 1;
    }),
  );
  const panel = page.locator(".pause-debug");
  const debugTab = page.getByRole("tab", { name: "Débogage", exact: true });
  /** Opens Debug, then checks that leaving it stops every measurement. */
  const readDebug = async (leave: () => Promise<void>) => {
    await expect(panel).toHaveCount(0);
    expect([probes, diagnostics]).toEqual([0, 0]);
    await debugTab.click();
    await expect(panel).toBeVisible();
    await expect.poll(() => probes).toBeGreaterThan(0);
    await leave();
    await expect(panel).toHaveCount(0);
    const measured = [probes, diagnostics];
    await page.waitForTimeout(5_500);
    expect([probes, diagnostics]).toEqual(measured);
    probes = diagnostics = 0;
  };
  await page.goto("/");
  await expect(page.locator(".lobby-network")).toHaveCount(0);
  await page.locator(".personal-settings-trigger").click();
  await expect(page.getByRole("tab")).toHaveText([
    "Vidéo",
    "Accessibilité",
    "Audio",
    "Débogage",
  ]);
  await readDebug(() => page.getByRole("tab", { name: "Vidéo" }).click());
  await page.keyboard.press("Escape");

  await page.getByLabel("Votre nom de joueur").fill("Alice");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(page.locator(".player-roster")).toBeVisible();
  await expect(page.locator(".match-network, .frame-monitor")).toHaveCount(0);
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page
    .locator(".pause-dialog")
    .getByRole("button", { name: "Réglages", exact: true })
    .click();
  await readDebug(async () => {
    await expect(page.locator(".room-debug-route")).toContainText("GameRoom");
    await expect.poll(() => diagnostics).toBeGreaterThan(0);
    await page
      .getByRole("button", { name: "Revenir au plateau", exact: true })
      .click();
  });

  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/?debug");
  await expect(page.locator(".lobby-network")).toBeVisible();
  await expect.poll(() => probes).toBeGreaterThan(0);
});
