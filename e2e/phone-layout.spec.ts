import { expect, type Page } from "@playwright/test";
import { LOT_TOP, tileCenter } from "../src/client/scene/board-layout.js";
import type { PublicState } from "../src/shared/engine/index.js";
import { boardScreenPoint } from "./board-interactions.js";
import { onToaster } from "./graphics.js";
import { addBots } from "./lobby.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

/** The smallest phone and common ones, upright and lying down. */
const PHONES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 568, height: 320 },
  { width: 667, height: 375 },
  { width: 844, height: 390 },
] as const;

test.use({
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

/** A piece on its way in is smaller, and elsewhere: it is measured once there. */
const onceStill = (check: () => Promise<void>) =>
  expect(check).toPass({ intervals: [100, 200, 400], timeout: 6_000 });

/**
 * What a phone asks of any screen: nothing wider than the glass, words that can
 * be read, fields that do not make Safari zoom in, and room for a finger.
 */
const expectPhoneScreen = (page: Page, screen: string) =>
  onceStill(() => checkPhoneScreen(page, screen));
async function checkPhoneScreen(page: Page, screen: string) {
  const size = page.viewportSize();
  const faults = await page.evaluate(() => {
    const found: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > window.innerWidth)
      found.push(`page ${root.scrollWidth}px wide`);
    // A dialog makes everything behind it inert.
    const modal = [...document.querySelectorAll("dialog:modal")].at(-1);
    const name = (element: Element) =>
      `${element.tagName.toLowerCase()}.${element.classList.value || "-"} "${(
        element.getAttribute("aria-label") ??
        element.textContent ??
        ""
      )
        .trim()
        .slice(0, 30)}"`;
    const shown = (element: Element) =>
      element.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true,
      }) &&
      // The readings of development, that no player sees.
      !element.closest(
        "[inert], [aria-hidden='true'], .sr-only, .match-network, .frame-monitor, .network-status",
      );
    for (const control of (modal ?? document).querySelectorAll(
      "button, input, select, textarea, summary, a[href]",
    )) {
      if (!shown(control)) continue;
      const scale = control.currentCSSZoom ?? 1;
      const font = Number.parseFloat(getComputedStyle(control).fontSize);
      if (
        control.matches(
          "input:not([type='checkbox'], [type='radio'], [type='range']), select, textarea",
        ) &&
        font * scale < 16
      )
        found.push(`${name(control)} types at ${font * scale}px`);
      // A box to tick is pressed by its label, a word in a sentence by its line.
      const target = control.closest("label") ?? control;
      if (getComputedStyle(target).display === "inline") continue;
      const { width, height, left, right } = target.getBoundingClientRect();
      if (width < 1 || height < 1) continue;
      if (width < 43.5 || height < 43.5)
        found.push(
          `${name(control)} is ${Math.round(width)}x${Math.round(height)}`,
        );
      if (left < -1 || right > window.innerWidth + 1)
        found.push(`${name(control)} leaves the screen`);
    }
    const words = document.createTreeWalker(
      modal ?? document.body,
      NodeFilter.SHOW_TEXT,
    );
    while (words.nextNode()) {
      const element = words.currentNode.parentElement;
      if (!element || !words.currentNode.textContent?.trim()) continue;
      if (element.closest("svg, script, style")) continue;
      if (!shown(element)) continue;
      const font =
        Number.parseFloat(getComputedStyle(element).fontSize) *
        (element.currentCSSZoom ?? 1);
      // A button that keeps only its icon still says its name to a reader.
      if (font > 0 && font < 11.9)
        found.push(`${name(element)} reads at ${font}px`);
    }
    return [...new Set(found)];
  });
  expect(faults, `${screen} at ${size?.width}x${size?.height}`).toEqual([]);
}

/** Pieces that all have to be seen at once: whole, and none over another. */
const expectApart = (page: Page, selectors: readonly string[]) =>
  onceStill(() => checkApart(page, selectors));
async function checkApart(page: Page, selectors: readonly string[]) {
  const pieces = await page.evaluate(
    (all) =>
      all.flatMap((selector) =>
        [...document.querySelectorAll(selector)]
          .filter((element) =>
            element.checkVisibility({ visibilityProperty: true }),
          )
          .map((element, index) => {
            const { left, right, top, bottom } =
              element.getBoundingClientRect();
            return { name: `${selector} ${index}`, left, right, top, bottom };
          }),
      ),
    selectors,
  );
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const where = `${size.width}x${size.height}`;
  for (const [index, piece] of pieces.entries()) {
    expect(piece.left, `${piece.name}, ${where}`).toBeGreaterThanOrEqual(-1);
    expect(piece.top, `${piece.name}, ${where}`).toBeGreaterThanOrEqual(-1);
    expect(piece.right, `${piece.name}, ${where}`).toBeLessThanOrEqual(
      size.width + 1,
    );
    expect(piece.bottom, `${piece.name}, ${where}`).toBeLessThanOrEqual(
      size.height + 1,
    );
    for (const other of pieces.slice(index + 1))
      expect(
        piece.right <= other.left + 1 ||
          other.right <= piece.left + 1 ||
          piece.bottom <= other.top + 1 ||
          other.bottom <= piece.top + 1,
        `${piece.name} over ${other.name}, ${where}`,
      ).toBe(true);
  }
}

/** Presses a space of the board with a finger, as its middle appears. */
async function touchSpace(page: Page, tile: number) {
  const [x, z] = tileCenter(tile);
  const point = await boardScreenPoint(page, { x, y: LOT_TOP, z });
  await page.touchscreen.tap(point.x, point.y);
}

/** Cities 1, 3 and 6 are Camille's, with a house each. */
function settled(state: PublicState): PublicState {
  return {
    ...state,
    properties: state.properties.map((property) =>
      [1, 3, 6].includes(property.tile)
        ? { ...property, owner: 0, level: 1 }
        : property,
    ),
    players: state.players.map((player) =>
      player.seat === 0 ? { ...player, properties: [1, 3, 6] } : player,
    ),
  };
}

test("the pages before a match fit a phone held either way", async ({
  page,
}) => {
  await page.goto("/");
  const name = page.getByLabel("Votre nom de joueur");
  for (const size of PHONES) {
    await page.setViewportSize(size);
    await expect(name).toBeVisible();
    await expectPhoneScreen(page, "Home");
    // Safari, which does not run here, places a legend by this alone: anything
    // else sends this one off the right edge.
    await expect(page.locator(".board-center-picker legend")).toHaveCSS(
      "text-align",
      "center",
    );
  }
  await page.locator(".personal-settings-trigger").tap();
  await expect(page.locator(".pause-dialog")).toBeVisible();
  for (const size of PHONES) {
    await page.setViewportSize(size);
    await expectPhoneScreen(page, "Settings");
    await expectApart(page, [".pause-dialog"]);
  }
  await page.keyboard.press("Escape");
  await name.fill("Camille");
  await page.getByRole("button", { name: "Jouer", exact: true }).tap();
  await addBots(page, 7);
  const start = page.getByRole("button", { name: "Démarrer la partie" });
  for (const size of PHONES) {
    await page.setViewportSize(size);
    await expectPhoneScreen(page, "Lobby");
    // Eight places are longer than the screen; the button waits at its foot.
    await expect(start).toBeInViewport({ ratio: 1 });
  }
});

test("a phone offers its player's place first, by the code and by the address", async ({
  page,
}) => {
  await page.route("**/api/rooms/ABCD35", (route) =>
    route.fulfill({ json: { status: "playing", locked: false } }),
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      "polytour-seats-v1",
      JSON.stringify([
        {
          roomCode: "ABCD35",
          seat: 2,
          token: "ab".repeat(32),
          name: "Camille",
          until: Date.now() + 600_000,
        },
      ]),
    );
  });
  const back = page.getByRole("button", { name: "Reprendre la partie" });
  for (const [index, address] of [
    "/?room=ABCD35",
    "/?room=ABCD35&tv",
    "/",
  ].entries()) {
    await page.goto(address);
    for (const size of PHONES) {
      await page.setViewportSize(size);
      await expect(back).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".resume-offer")).toContainText("Camille");
      await expectApart(page, [".topbar", ".resume-offer"]);
      await expectPhoneScreen(page, address);
      await page.screenshot({
        path: `.local/verification/phone-offer-${index}-${size.width}x${size.height}.png`,
      });
    }
  }
  // A phone that passed to somebody else is not stuck with that place.
  await page.goto("/?room=ABCD35");
  await expect(page.getByLabel("Votre nom de joueur")).toBeEditable();
});

test("a match of eight keeps the board clear on a phone, and answers a finger", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await tableOfEight(page, (state) => ({
    ...settled(state),
    pending: {
      kind: "roll",
      seat: 0,
      again: "start",
      deadline: Date.now() + 170_000,
    },
  }));
  const own = page.locator('.player-card[data-seat="0"]');
  const roll = page.locator(".roll-button");
  const card = page.locator(".city-card-dialog");
  for (const size of PHONES) {
    await page.setViewportSize(size);
    await expect(roll).toBeInViewport({ ratio: 1 });
    await expect(own.locator(".player-cash")).toBeInViewport({ ratio: 1 });
    await expectPhoneScreen(page, "Match");
    await expectApart(page, [".player-card", ".scoreboard", ".roll-button"]);
    await page.screenshot({
      path: `.local/verification/phone-match-${size.width}x${size.height}.png`,
    });
    await expectApart(page, [
      ".player-card[data-own] .player-cash",
      ".roll-again",
      ".board-closer",
    ]);

    // A lot is narrower than a fingertip: its middle opens it all the same.
    await touchSpace(page, 6);
    await expect(card).toBeVisible();
    await expectPhoneScreen(page, "City");
    await expectApart(page, [".city-card-dialog"]);
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);

    // What a mouse reads by hovering a player's set.
    await page.locator('.player-card[data-seat="5"] .player-open').tap();
    const sheet = page.locator(".player-sheet");
    await expect(sheet).toContainText("Milo");
    await expectPhoneScreen(page, "Player");
    await expectApart(page, [".player-sheet"]);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
  }
});

test("a phone mutes the match in two touches, held either way", async ({
  page,
}) => {
  await tableOfEight(page, settled);
  const more = page.locator(".game-tool-more");
  const mute = page
    .locator(".game-tools")
    .getByRole("button", { name: "Couper le son" });
  for (const [index, size] of [
    ...PHONES,
    // A tablet upright keeps the same bar.
    { width: 768, height: 1024 },
  ].entries()) {
    await page.setViewportSize(size);
    await expect(mute).toBeHidden();
    await more.tap();
    await expect(mute).toBeInViewport({ ratio: 1 });
    await expectPhoneScreen(page, "Tools");
    await page.screenshot({
      path: `.local/verification/phone-tools-${size.width}x${size.height}.png`,
    });
    const muted = index % 2 === 0;
    await mute.tap();
    await expect(mute).toHaveAttribute("aria-pressed", String(muted));
    await more.tap();
  }
});

test("a finger chooses a space of the board on a phone", async ({ page }) => {
  test.setTimeout(150_000);
  const targets = [1, 6, 13, 22, 29];
  const table = await tableOfEight(page, (state) => ({
    ...settled(state),
    pending: {
      kind: "travel",
      seat: 0,
      fee: 50_000,
      targets,
      deadline: Date.now() + 120_000,
    },
  }));
  const strip = page.locator(".decision-strip");
  const go = strip.getByRole("button", { name: /^Voyager/ });
  for (const size of PHONES) {
    await page.setViewportSize(size);
    await expect(strip).toBeInViewport({ ratio: 1 });
    await expectPhoneScreen(page, "Travel");
    await expectApart(page, [
      ".player-card[data-own] .player-cash",
      ".scoreboard",
      ".strip-ribbon",
      ".strip-art",
      ".strip-hint",
      ".strip-side .button",
    ]);
    for (const tile of [22, 6]) {
      await touchSpace(page, tile);
      await expect(go).toBeInViewport({ ratio: 1 });
      await expectPhoneScreen(page, "Travel, chosen");
      await expectApart(page, [
        ".player-card[data-own] .player-cash",
        ".scoreboard",
        ".strip-ribbon",
        ".strip-piece",
        ".strip-side .button",
        ".strip-confirm",
      ]);
    }
  }
  await go.tap();
  await expect
    .poll(() => table.sent.find(({ type }) => type === "intent")?.action)
    .toMatchObject({ type: "Travel", tile: 6 });
});

test("a finger just beside a space opens it, in Safari too", async ({
  page,
}) => {
  test.setTimeout(120_000);
  // Safari says that a finger clicks like a mouse, or like nothing at all.
  await page.addInitScript(() => {
    const type = Object.getOwnPropertyDescriptor(
      PointerEvent.prototype,
      "pointerType",
    );
    Object.defineProperty(PointerEvent.prototype, "pointerType", {
      configurable: true,
      get() {
        return this.type === "click" ? "mouse" : type?.get?.call(this);
      },
    });
  });
  await tableOfEight(page, settled);
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-scene-ready",
    "true",
  );
  // The middle of a side of the board, then further and further outside.
  const middle = await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 });
  const [x, z] = tileCenter(4);
  const lot = await boardScreenPoint(page, { x, y: LOT_TOP, z });
  const far = Math.hypot(lot.x - middle.x, lot.y - middle.y);
  const card = page.locator(".city-card-dialog");
  const opens = async (beyond: number) => {
    await page.touchscreen.tap(
      lot.x + ((lot.x - middle.x) / far) * beyond,
      lot.y + ((lot.y - middle.y) / far) * beyond,
    );
    const open = await card
      .waitFor({ state: "visible", timeout: 1_500 })
      .then(() => true)
      .catch(() => false);
    if (open) {
      await page.keyboard.press("Escape");
      await expect(card).toHaveCount(0);
    }
    return open;
  };
  expect(await opens(0)).toBe(true);
  // The lot itself is about 20 px deep from its middle at this size.
  expect(await opens(26)).toBe(true);
  expect(await opens(60)).toBe(false);
});

test("the 2D board keeps its ring, its pawns and its dice on a phone", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await onToaster(page);
  await tableOfEight(page, (state) => ({
    ...settled(state),
    lastRoll: { seat: state.activeSeat, dice: [2, 5] },
  }));
  const board = page.locator(".board-stage .flat-board");
  await expect(board).toBeVisible();
  for (const size of [...PHONES, { width: 768, height: 1024 }]) {
    await page.setViewportSize(size);
    await expect(board.locator(".flat-pawn .player-avatar")).toHaveCount(8);
    await expect(board.locator(".dice-faces")).toBeInViewport({ ratio: 1 });
    await expectApart(page, [".player-card", ".scoreboard", ".flat-board"]);
    await onceStill(async () => {
      const faults = await board.evaluate((element) => {
        const found: string[] = [];
        const frame = element.getBoundingClientRect();
        const inside = (rect: DOMRect, outer: DOMRect, room: number) =>
          rect.left >= outer.left - room &&
          rect.right <= outer.right + room &&
          rect.top >= outer.top - room &&
          rect.bottom <= outer.bottom + room;
        for (const space of element.querySelectorAll("button")) {
          const rect = space.getBoundingClientRect();
          const name = space.textContent;
          if (!inside(rect, frame, 0)) found.push(`${name} leaves the ring`);
          if (rect.width < 20 || rect.height < 20)
            found.push(`${name} is ${rect.width}x${rect.height}`);
          const price = space.querySelector(".flat-text > b");
          if (price && !inside(price.getBoundingClientRect(), rect, 1))
            found.push(`the price of ${name} is cut`);
        }
        for (const pawn of element.querySelectorAll(".player-avatar"))
          if (!inside(pawn.getBoundingClientRect(), frame, 0))
            found.push("a pawn leaves the ring");
        return found;
      });
      expect(faults, `${size.width}x${size.height}`).toEqual([]);
    });
    await page.screenshot({
      path: `.local/verification/phone-flat-${size.width}.png`,
    });
  }
  // A space opens its card, as on the 3D board.
  await board.getByRole("button", { name: /Lyon/ }).tap();
  await expect(page.locator(".city-card-dialog")).toContainText("Lyon");
});

test("a purchase and the windows of a match fit a phone", async ({ page }) => {
  test.setTimeout(180_000);
  await tableOfEight(page, (state) => ({
    ...settled(state),
    phase: "resolve",
    pending: {
      kind: "buy",
      seat: 0,
      tile: 21,
      maxLevel: 3,
      deadline: Date.now() + 200_000,
    },
    players: settled(state).players.map((player) =>
      player.seat === 0 ? { ...player, position: 21, laps: 1 } : player,
    ),
  }));
  const tray = page.locator(".decision-popup-inner");
  const buy = tray.locator(".decision-confirm");
  const drawer = page.locator(".tool-drawer");
  const more = page.locator(".game-tool-more");
  const press = async (name: string) => {
    const button = page.locator(`.game-tools [aria-label^="${name}"]`);
    if (!(await button.isVisible())) await more.tap();
    await button.tap();
  };
  for (const size of PHONES) {
    await page.setViewportSize(size);
    // Every answer, and the money that is left, in view at once.
    for (const card of await tray.locator(".construction-choice").all())
      await expect(card).toBeInViewport({ ratio: 1 });
    await expect(buy).toBeInViewport({ ratio: 1 });
    await expect(tray.locator(".decision-decline")).toBeInViewport({
      ratio: 1,
    });
    await expectPhoneScreen(page, "Purchase");
    await expectApart(page, [".construction-choice", ".decision-confirmation"]);
    // The tools stay beside the tray and answer while it waits.
    await expectApart(page, [".game-tools", ".decision-popup-inner"]);
    const pause = page.locator(".pause-dialog[open]");
    await press("Menu pause");
    await expect(pause).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pause).toHaveCount(0);
    await press("Inviter des joueurs");
    await expect(drawer).toBeVisible();
    await drawer.locator(".tool-drawer-head .icon-button").tap();
    await expect(drawer).toHaveCount(0);
    // On the bar, or with the others where the clock takes its place.
    const television = page.getByRole("button", { name: "Mode TV" });
    const hidden = !(await television.isVisible());
    if (hidden) await more.tap();
    await television.tap({ trial: true });
    if (hidden) await more.tap();
    await expect(buy).toBeEnabled();
  }
  await tray.locator(".icon-button").tap();
  await expect(tray).toHaveCount(0);
  for (const size of PHONES) {
    await page.setViewportSize(size);
    for (const name of ["Carnet de voyage", "Inviter des joueurs"]) {
      await press(name);
      await expect(drawer).toBeVisible();
      await expectPhoneScreen(page, name);
      await expectApart(page, [".tool-drawer"]);
      await drawer.locator(".tool-drawer-head .icon-button").tap();
      await expect(drawer).toHaveCount(0);
    }
    for (const [name, dialog] of [
      ["Manuel", ".help-dialog[open]"],
      ["Règles de la partie", ".pause-dialog[open]"],
      ["Menu pause", ".pause-dialog[open]"],
    ] as const) {
      await press(name);
      await expect(page.locator(dialog)).toBeVisible();
      await expectPhoneScreen(page, name);
      await expectApart(page, [dialog]);
      // The settings first go back to the menu they belong to.
      await expect(async () => {
        await page.keyboard.press("Escape");
        await expect(page.locator(dialog)).toHaveCount(0, { timeout: 1000 });
      }).toPass();
    }
  }
});

type Awake = Window & { screenLocks: { released: boolean }[] };

test("a turn is played by touch alone, on a screen that stays on", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await page.addInitScript(() => {
    const locks: { released: boolean }[] = [];
    (window as unknown as Awake).screenLocks = locks;
    Object.defineProperty(navigator, "wakeLock", {
      value: {
        request: async () => {
          const lock = {
            released: false,
            release: async () => {
              lock.released = true;
            },
          };
          locks.push(lock);
          return lock;
        },
      },
    });
  });
  const locks = () =>
    page.evaluate(() =>
      (window as unknown as Awake).screenLocks.map(({ released }) => released),
    );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Camille");
  await page.getByRole("button", { name: "Jouer", exact: true }).tap();
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).tap();
  const roll = page.locator(".roll-button");
  await expect(roll).toBeVisible({ timeout: 90_000 });
  await expect(page.locator(".start-order-dialog[open]")).toHaveCount(0);
  const asked = await locks();
  expect(asked.at(-1)).toBe(false);
  // The browser takes the lock back while the page is hidden.
  await page.evaluate(() => {
    for (const lock of (window as unknown as Awake).screenLocks)
      lock.released = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(locks).toEqual([...asked.map(() => true), false]);
  await roll.tap();
  await expect(roll).toHaveCount(0);
  // Then whatever the dice bring: a choice, a card, a double, or the bot.
  const answer = page
    .locator(".decision-popup, .decision-strip")
    .locator("button.primary:not([aria-disabled='true'])")
    .first();
  await expect(async () => {
    if (await answer.isVisible()) await answer.tap({ timeout: 2000 });
    else if (await roll.isVisible()) await roll.tap({ timeout: 2000 });
    await expect(
      page.locator('.player-card.active:not([data-own="true"])'),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 90_000 });
  // Neither a tap nor a drag moved or zoomed the page under the board.
  expect(
    await page.evaluate(() => [
      window.scrollX,
      window.scrollY,
      window.visualViewport?.scale,
    ]),
  ).toEqual([0, 0, 1]);
  expect(errors).toEqual([]);
});
