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
            defaults: "Niveau par défaut",
            easy: "Facile",
            medium: "Moyen",
            hard: "Difficile",
            player: "Votre nom de joueur",
            play: "Jouer",
            streamer: "Mode streamer",
            accessibility: "Accessibilité",
            rules: "Règles",
            gifts: "Les cadeaux peuvent causer une faillite",
            easyCopy: "profite moins bien de certaines occasions",
            hardCopy: "garde une réserve pour les loyers",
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
            gifts: "Gifts can cause bankruptcy",
            easyCopy: "occasionally misses opportunities",
            hardCopy: "keeps cash for rent",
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
    const gifts = dialog.getByRole("checkbox", {
      name: words.gifts,
      exact: true,
    });
    await gifts.hover();
    await gifts.focus();
    await expect(popup).not.toBeVisible();
    const defaults = dialog.getByRole("group", {
      name: words.defaults,
      exact: true,
    });
    const hard = defaults.getByRole("radio", { name: words.hard, exact: true });
    await hard.check();
    for (const viewport of DESKTOP_SIZES) {
      await page.setViewportSize(viewport);
      await hard.locator("..").scrollIntoViewIfNeeded();
      await hard.focus();
      await hard.locator("..").hover();
      await expect(popup.locator("strong")).toHaveText(words.hard);
      await expect(popup).toContainText(words.hardCopy);
      await expect(hard).toBeChecked();
      await expectHelpBeside(page, hard.locator(".."));
      await page.screenshot({
        path: `.local/verification/settings-help-${locale}-${viewport.width}.png`,
      });
      await dismissHelp(page, dialog);
    }
  });
}

test("turning Hotels off also turns direct Hotels off and says why", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("No hotels");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await page.locator(".settings-trigger").click();
  const dialog = page.locator(".pause-dialog");
  const box = (name: string) =>
    dialog.getByRole("checkbox", { name, exact: true });
  const allowed = box("Hôtels autorisés");
  const direct = box("Hôtels directement achetables");
  await expect(allowed).toBeChecked();
  await direct.check();
  await allowed.uncheck();
  await expect(direct).toBeDisabled();
  await expect(direct).not.toBeChecked();
  await direct.locator("..").hover();
  await expect(page.locator("#disabled-action-hint")).toContainText(
    "Autorisez d’abord les hôtels.",
  );
  await page.keyboard.press("Escape");
  await allowed.check();
  await expect(direct).toBeEnabled();
  await expect(direct).toBeChecked();
});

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
    .getByRole("group", { name: "Niveau par défaut", exact: true })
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

test("the rules on the home screen pay Grand Tour 1.5 times the chosen salary", async ({
  page,
}) => {
  await page.goto("/");
  const salary = page.getByRole("slider", {
    name: "Salaire au départ",
    exact: true,
  });
  const card = page.locator(".luck-card-dialog");
  // A room that keeps the default pays 400 k; the slider moves both amounts.
  await expect(salary).toHaveValue("400000");
  for (const [amount, passing, landing] of [
    ["400000", "400 k", "600 k"],
    ["500000", "500 k", "750 k"],
  ] as const) {
    await salary.fill(amount);
    await page
      .getByRole("button", { name: "Comment jouer", exact: true })
      .click();
    await page
      .locator(".help-cards .luck-card-button")
      .filter({ hasText: "Grand tour" })
      .click();
    await expect(card.locator(".luck-card-description")).toContainText(
      `Rejoignez le Départ : vous touchez 1,5 fois votre salaire de ${passing}, soit ${landing}, et vous rejouez.`,
    );
    await expect(card).toContainText("1,5 fois votre salaire");
    for (const size of DESKTOPS) {
      await page.setViewportSize(size);
      const box = await card.boundingBox();
      if (!box) throw new Error("Visible luck card expected");
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    }
    await page.screenshot({
      path: `.local/verification/grand-tour-${amount}.png`,
    });
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator(".help-dialog")).not.toBeVisible();
  }
});
