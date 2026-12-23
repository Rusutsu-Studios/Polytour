import { expect, type Locator, type Page, test } from "@playwright/test";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { chooseLanguage } from "./language.js";

test.use({ reducedMotion: "reduce" });

const DESKTOPS = [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
] as const;

async function dismissHelp(page: Page, dialog?: Locator) {
  await expect(page.locator("#disabled-action-hint")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#disabled-action-hint")).not.toBeVisible();
  await page.mouse.move(2, 2);
  if (dialog) await expect(dialog).toBeVisible();
}

/** Help stays on screen and never covers the setting it explains. */
async function expectHelpBeside(page: Page, setting: Locator) {
  const viewport = page.viewportSize();
  const help = await page.locator("#disabled-action-hint").boundingBox();
  const anchor = await setting.boundingBox();
  if (!viewport || !help || !anchor)
    throw new Error("Visible help popup expected");
  expect(help.x).toBeGreaterThanOrEqual(0);
  expect(help.y).toBeGreaterThanOrEqual(0);
  expect(help.x + help.width).toBeLessThanOrEqual(viewport.width);
  expect(help.y + help.height).toBeLessThanOrEqual(viewport.height);
  expect(
    help.y + help.height <= anchor.y || help.y >= anchor.y + anchor.height,
  ).toBe(true);
}

for (const locale of ["fr", "en"] as const) {
  test(`bot difficulty and streamer help work while quick settings stay spaced in ${locale}`, async ({
    page,
  }) => {
    const words =
      locale === "fr"
        ? {
            cash: "Capital de départ",
            defaults: "Niveau des bots",
            easy: "Facile",
            medium: "Moyen",
            hard: "Difficile",
            player: "Votre nom de joueur",
            play: "Jouer",
            streamer: "Mode streamer",
            accessibility: "Accessibilité",
            rules: "Règles",
            building: "Les bots peuvent construire",
            easyCopy: "profite moins bien de certaines occasions",
            hardCopy: "garde une réserve pour les loyers",
            noBuilding: "Construction désactivée pour tous les niveaux.",
          }
        : {
            cash: "Starting cash",
            defaults: "Default bot difficulty",
            easy: "Easy",
            medium: "Medium",
            hard: "Hard",
            player: "Player name",
            play: "Play",
            streamer: "Streamer mode",
            accessibility: "Accessibility",
            rules: "Rules",
            building: "Bots can build",
            easyCopy: "occasionally misses opportunities",
            hardCopy: "keeps cash for rent",
            noBuilding: "Building is disabled at every level.",
          };
    const popup = page.locator("#disabled-action-hint");
    await page.goto("/");
    await chooseLanguage(page, locale);
    await expect(page.locator('[data-icon="help"], .setting-help')).toHaveCount(
      0,
    );
    const quick = page.locator(".welcome-quick-settings");
    await expect(quick.locator("[data-help-title]")).toHaveCount(3);
    for (const viewport of DESKTOPS) {
      await page.setViewportSize(viewport);
      for (const heading of await quick
        .locator(".room-setting-heading")
        .all()) {
        const label = await heading.locator("label").boundingBox();
        const value = await heading.locator("output").boundingBox();
        if (!label || !value)
          throw new Error("Visible label and value expected");
        expect(value.y - (label.y + label.height)).toBeGreaterThanOrEqual(3);
        expect(value.x).toBeGreaterThanOrEqual(label.x - 1);
      }
      await page.screenshot({
        path: `.local/verification/quick-settings-${locale}-${viewport.width}.png`,
      });
    }
    await quick.getByRole("slider", { name: words.cash, exact: true }).hover();
    await expect(popup).not.toBeVisible();
    const streamer = page.getByRole("button", {
      name: words.streamer,
      exact: true,
    });
    await streamer.hover();
    await expect(popup.locator("strong")).toHaveText(words.streamer);
    await dismissHelp(page);
    await quick.getByRole("slider", { name: words.cash, exact: true }).focus();
    await streamer.focus();
    await expect(popup).toContainText(
      locale === "fr" ? "Masque le code" : "Hides the room code",
    );
    await expect(streamer).toHaveAttribute(
      "aria-describedby",
      /disabled-action-hint/,
    );
    await expect(streamer).not.toHaveAttribute("aria-expanded");
    await expect(streamer).not.toHaveAttribute("title");
    await dismissHelp(page);
    const quickDefault = quick.getByRole("group", {
      name: words.defaults,
      exact: true,
    });
    const medium = quickDefault.getByRole("radio", {
      name: words.medium,
      exact: true,
    });
    const easy = quickDefault.getByRole("radio", {
      name: words.easy,
      exact: true,
    });
    await medium.locator("..").hover();
    await expect(popup.locator("strong")).toHaveText(words.medium);
    await expect(popup).toContainText(
      locale === "fr" ? "petite réserve" : "small cash reserve",
    );
    await expect(medium).toBeChecked();
    await dismissHelp(page);
    await easy.focus();
    await expect(popup).toContainText(words.easyCopy);
    await expect(easy).toHaveAttribute(
      "aria-describedby",
      /disabled-action-hint/,
    );
    await expect(easy).not.toHaveAttribute("aria-expanded");
    await easy.check();
    await expect(popup).not.toBeVisible();
    await expect(easy).toBeChecked();
    await page.getByLabel(words.player).fill(`Setting help ${locale}`);
    await page.getByRole("button", { name: words.play, exact: true }).click();
    await expect(page.locator(".lobby-seat.bot")).toHaveCount(3);
    await page.locator(".settings-trigger").click();
    const dialog = page.locator(".pause-dialog");
    await expect(
      dialog.locator('.setting-help, [data-icon="help"]'),
    ).toHaveCount(0);
    await expect(
      dialog.locator(".room-settings [data-help-title]"),
    ).toHaveCount(3);
    const settingsStreamer = dialog.getByRole("button", {
      name: words.streamer,
      exact: true,
    });
    await dialog
      .getByRole("tab", { name: words.accessibility, exact: true })
      .click();
    for (const viewport of DESKTOP_SIZES) {
      await page.setViewportSize(viewport);
      await settingsStreamer.hover();
      await expect(popup.locator("strong")).toHaveText(words.streamer);
      await expectHelpBeside(page, settingsStreamer);
      await dismissHelp(page, dialog);
    }
    await dialog.getByRole("tab", { name: words.rules, exact: true }).click();
    await dialog.getByRole("slider", { name: words.cash, exact: true }).focus();
    await expect(popup).not.toBeVisible();
    const building = dialog.getByRole("checkbox", {
      name: words.building,
      exact: true,
    });
    await building.hover();
    await building.focus();
    await expect(popup).not.toBeVisible();
    const defaults = dialog.getByRole("group", {
      name: words.defaults,
      exact: true,
    });
    const hard = defaults.getByRole("radio", { name: words.hard, exact: true });
    await hard.check();
    await building.uncheck();
    for (const viewport of DESKTOP_SIZES) {
      await page.setViewportSize(viewport);
      await hard.locator("..").scrollIntoViewIfNeeded();
      await hard.focus();
      await hard.locator("..").hover();
      await expect(popup.locator("strong")).toHaveText(words.hard);
      await expect(popup).toContainText(words.hardCopy);
      await expect(popup).toContainText(words.noBuilding);
      await expect(hard).toBeChecked();
      await expectHelpBeside(page, hard.locator(".."));
      await page.screenshot({
        path: `.local/verification/settings-help-${locale}-${viewport.width}.png`,
      });
      await dismissHelp(page, dialog);
    }
  });
}

test("help stays under the pointer after its page scrolled, and leaves with its setting", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Scroll help");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await page.locator(".settings-trigger").click();
  const panel = page.locator(".settings-panel:not([hidden])");
  const hard = panel
    .getByRole("group", { name: "Niveau des bots", exact: true })
    .getByRole("radio", { name: "Difficile", exact: true })
    .locator("..");
  const popup = page.locator("#disabled-action-hint");
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.mouse.move(2, 2);
    await panel.evaluate((element) => element.scrollTo(0, 0));
    await expect(popup).not.toBeVisible();
    // Pointing at it scrolls the page: that late scroll must not hide the help.
    await hard.hover();
    await expect(popup).toBeVisible();
    await panel.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await expect(popup).toBeVisible();
    await expectHelpBeside(page, hard);
  }
  await page.mouse.wheel(0, -2000);
  await expect(popup).not.toBeVisible();
});

test("the help of a choice returns after a click, and Escape first closes the panel", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Choice help");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(".lobby-seat.bot")).toHaveCount(3);
  await page.locator(".settings-trigger").click();
  const dialog = page.locator(".pause-dialog");
  const levels = dialog.getByRole("group", {
    name: "Niveau des bots",
    exact: true,
  });
  const popup = page.locator("#disabled-action-hint");
  const hard = levels.getByRole("radio", { name: "Difficile", exact: true });
  await hard.locator("..").click();
  await expect(hard).toBeChecked();
  await expect(popup).not.toBeVisible();
  // The pointer never left the pill: moving on it asks for the help again.
  const box = await hard.locator("..").boundingBox();
  if (!box) throw new Error("Expected the level");
  await page.mouse.move(box.x + box.width / 2 + 6, box.y + box.height / 2);
  await expect(popup).toBeVisible();
  await expect(popup.locator("strong")).toHaveText("Difficile");
  await page.keyboard.press("Escape");
  await expect(popup).not.toBeVisible();
  await expect(dialog).toBeVisible();
  // With the arrows the choice is made at once; Escape then closes the panel.
  await page.mouse.move(2, 2);
  await hard.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(
    levels.getByRole("radio", { name: "Moyen", exact: true }),
  ).toBeChecked();
  await expect(popup).not.toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  // A plain button only acts: its help gives way to what it did.
  const sound = page.getByRole("button", { name: "Couper le son" });
  await sound.hover();
  await expect(popup).toBeVisible();
  await sound.click();
  await expect(popup).not.toBeVisible();
});
