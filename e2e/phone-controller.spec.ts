import {
  type Browser,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { addBots } from "./lobby.js";

/** A phone in one hand, a computer or a television that shows the board. */
test.use({
  reducedMotion: "reduce",
  viewport: { width: 1280, height: 720 },
  actionTimeout: 12_000,
});

const PHONE = {
  viewport: { width: 393, height: 852 },
  screen: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
  locale: "fr-CH",
  reducedMotion: "reduce",
} as const;
/** The plain board: the 3D one is not what these tests look at. */
const plain = () =>
  localStorage.setItem(
    "polytour.settings.v1",
    JSON.stringify({ version: 1, locale: "fr", graphics: "potato" }),
  );

async function phoneOf(browser: Browser, contexts: BrowserContext[]) {
  const context = await browser.newContext(PHONE);
  contexts.push(context);
  await context.addInitScript(plain);
  const page = await context.newPage();
  // The controller must stay light: no 3D engine, no board. It has its sounds.
  const heavy: string[] = [];
  const sounds: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/three|BoardScene/.test(url)) heavy.push(url);
    if (/\/audio\/.*\.(webm|ogg|mp3)/.test(url)) sounds.push(url);
  });
  return { page, heavy, sounds };
}

/** The link that the QR code holds, as "Copy the link" gives it. */
async function linkOn(page: Page): Promise<string> {
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          document.documentElement.dataset.copied = text;
        },
      },
    });
  });
  await page.getByRole("button", { name: "Copier le lien" }).click();
  const link = await page.locator("html").getAttribute("data-copied");
  expect(link).toMatch(/\/\?room=[A-Z0-9]{6}#link=[a-f0-9]{32}$/);
  return link as string;
}

const devices = (page: Page) => page.getByRole("dialog", { name: "Mode TV" });

test.describe("Phone as a controller", () => {
  const contexts: BrowserContext[] = [];
  test.afterEach(async () => {
    for (const context of contexts.splice(0)) await context.close();
  });

  test("a player links a phone during the match and answers from it", async ({
    page,
    browser,
  }) => {
    await page.addInitScript(plain);
    await page.goto("/");
    await page.getByLabel("Votre nom").fill("Camille");
    await page.getByRole("button", { name: "Jouer", exact: true }).click();
    await addBots(page, 1);
    await page.getByRole("button", { name: "Démarrer la partie" }).click();
    await expect(page.locator(".player-card")).toHaveCount(2);

    await page.getByRole("button", { name: "Mode TV" }).click();
    await expect(
      devices(page).getByRole("img", { name: /Code QR/ }),
    ).toBeVisible();
    const link = await linkOn(page);

    const { page: phone, heavy, sounds } = await phoneOf(browser, contexts);
    await phone.goto(link);
    await expect(phone.locator(".ctl")).toBeVisible();
    // The same player: name, cash, and the address without its key.
    await expect(phone.locator(".ctl-who")).toContainText("Camille");
    await expect(phone.locator(".ctl-cash")).toContainText("2 000 000");
    expect(new URL(phone.url()).hash).toBe("");
    await expect(
      devices(page).getByText("Votre appareil est connecté."),
    ).toBeVisible();
    await expect(
      devices(page).getByText("2 appareils jouent pour vous."),
    ).toBeVisible();
    await devices(page).getByRole("button", { name: "Fermer" }).click();

    // The bot may start: the phone waits for its turn, then rolls.
    const roll = phone.getByRole("button", { name: /^Lancer/ });
    await expect(roll).toBeEnabled({ timeout: 60_000 });
    // Held down, it fills up to the inner edge of its outline, corners included.
    const gap = await roll.evaluate((button) => {
      const outer = getComputedStyle(button);
      const edge =
        Number.parseFloat(outer.borderTopLeftRadius) -
        Number.parseFloat(outer.borderTopWidth);
      button.setAttribute("data-charging", "true");
      const fill = getComputedStyle(button, "::before").borderTopLeftRadius;
      button.removeAttribute("data-charging");
      return edge - Number.parseFloat(fill);
    });
    expect(gap).toBeCloseTo(0);
    await roll.click();
    await expect(roll).toBeHidden();
    // The computer follows: its own button goes, and the dice are told.
    await expect(page.getByRole("button", { name: /^Lancer/ })).toBeHidden();
    await expect(page.locator(".game-shell")).toBeVisible();
    await expect(
      phone.getByText(/Camille lance \d \+ \d/).first(),
    ).toBeVisible();
    expect(heavy).toEqual([]);
    // It was touched: the music and the sound effects come like anywhere else.
    await expect
      .poll(() => sounds.some((url) => url.includes("music-")))
      .toBe(true);
    await expect
      .poll(() => sounds.some((url) => !url.includes("music-")))
      .toBe(true);

    // From the phone, the board is one touch away, and so is the way back.
    await phone.getByRole("button", { name: "Mode TV" }).tap();
    await devices(phone)
      .getByRole("button", { name: /^Plateau/ })
      .tap();
    await expect(phone.locator(".player-card").first()).toBeVisible();
    // Whatever the board shows by then, a question of the match included.
    await phone.getByRole("button", { name: "Mode TV" }).dispatchEvent("click");
    await devices(phone)
      .getByRole("button", { name: /^Manette/ })
      .tap();
    await expect(phone.locator(".ctl")).toBeVisible();
    // The choice belongs to the tab.
    await phone.reload();
    await expect(phone.locator(".ctl")).toBeVisible();
    await expect(phone.locator(".ctl-who")).toContainText("Camille");
  });

  test("a phone mutes itself in two touches and finds its volumes in two", async ({
    page,
    browser,
  }) => {
    await page.addInitScript(plain);
    await page.goto("/");
    await page.getByLabel("Votre nom").fill("Camille");
    await page.getByRole("button", { name: "Jouer", exact: true }).click();
    await addBots(page, 1);
    await page.getByRole("button", { name: "Mode TV" }).click();
    const link = await linkOn(page);
    const { page: phone } = await phoneOf(browser, contexts);
    await phone.goto(link);
    // Before the match it is in the bar at the top.
    await expect(phone.locator(".ctl-lobby")).toBeVisible();
    const inBar = phone.getByRole("button", { name: "Couper le son" });
    const bar = await inBar.boundingBox();
    expect(bar?.width).toBeGreaterThanOrEqual(44);
    expect(bar?.height).toBeGreaterThanOrEqual(44);
    await devices(page).getByRole("button", { name: "Fermer" }).click();
    await page.getByRole("button", { name: "Démarrer la partie" }).click();
    await expect(phone.locator(".ctl-who")).toContainText("Camille");

    const pause = phone.getByRole("button", {
      name: "Menu pause",
      exact: true,
    });
    const menu = phone.locator(".pause-dialog");
    const sound = menu.locator(".sound-toggle");
    for (const [index, [width, height]] of [
      [390, 844],
      [320, 568],
      [844, 390],
    ].entries()) {
      await phone.setViewportSize({ width, height });
      await pause.tap();
      await expect(sound).toBeInViewport({ ratio: 1 });
      const box = await sound.boundingBox();
      const close = await menu.locator(".pause-close").boundingBox();
      if (!box || !close) throw new Error("No menu");
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      // Opposite the close button, and it moves nothing.
      expect(box.y).toBeCloseTo(close.y, 0);
      expect(box.x + box.width).toBeLessThan(close.x);
      const muted = index % 2 === 0;
      await sound.tap();
      await expect(sound).toHaveAttribute("aria-pressed", String(muted));
      const after = await sound.boundingBox();
      expect(after).toEqual(box);
      await menu.locator(".pause-close").tap();
      await expect(menu).toBeHidden();
    }
    await pause.tap();
    await menu.getByRole("button", { name: "Réglages", exact: true }).tap();
    await expect(menu.getByRole("tab", { name: "Audio" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(menu.getByRole("slider")).toHaveCount(2);
    // The mute belongs to this device: the computer still plays.
    await expect(menu.getByLabel("Couper le son")).toBeChecked();
    await expect(page.locator(".game-tools .sound-toggle")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("a friend on the same computer moves to their own phone", async ({
    page,
    browser,
  }) => {
    await page.addInitScript(plain);
    await page.goto("/");
    await page.getByLabel("Votre nom").fill("Camille");
    await page.getByRole("button", { name: "Jouer", exact: true }).click();
    await page
      .getByRole("button", { name: "Ajouter un joueur sur ce PC à la place 2" })
      .click();
    await page.locator(".seat-local-form input").fill("Zoé");
    await page.locator(".seat-local-form input").press("Enter");
    await expect(page.locator(".lobby-seat.filled")).toHaveCount(2);

    await page.getByRole("button", { name: "Mode TV" }).click();
    await devices(page).getByRole("button", { name: "Zoé" }).click();
    await expect(devices(page).getByText(/Zoé quitte cet écran/)).toBeVisible();
    await expect(
      devices(page).getByRole("img", { name: /téléphone de Zoé/ }),
    ).toBeVisible();
    const link = await linkOn(page);

    const { page: phone } = await phoneOf(browser, contexts);
    await phone.goto(link);
    await expect(phone.locator(".ctl-lobby")).toBeVisible();
    await expect(phone.locator(".ctl-lobby-you")).toContainText("Zoé");
    await expect(
      devices(page).getByText("Zoé joue maintenant avec son téléphone."),
    ).toBeVisible();
    // Nobody else on this computer: the choice of a player goes with Zoé.
    await expect(
      devices(page).getByRole("button", { name: "Zoé" }),
    ).toHaveCount(0);
    await devices(page).getByRole("button", { name: "Fermer" }).click();
    await page.getByRole("button", { name: "Démarrer la partie" }).click();
    await expect(phone.locator(".ctl-who")).toContainText("Zoé");
    await expect(page.locator(".player-card")).toHaveCount(2);

    // An empty battery, then the same code again: it worked once, and the
    // phone still finds its place.
    const context = phone.context();
    await phone.close();
    const again = await context.newPage();
    await again.goto(link);
    await expect(again.getByText(/Ce code QR a déjà servi/)).toBeVisible();
    await again.getByRole("button", { name: "Reprendre la partie" }).tap();
    await expect(again.locator(".player-card, .ctl-who").first()).toBeVisible();
  });
});
