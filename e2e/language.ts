import { expect, type Page } from "@playwright/test";
import de from "../src/client/languages/de.js";
import es from "../src/client/languages/es.js";
import it from "../src/client/languages/it.js";
import type { Locale } from "../src/client/locales.js";

/** A whole label, whatever the language of the page. */
export const inEveryLanguage = (fr: string, en: string) =>
  new RegExp(
    `^(${[fr, en, de[en], es[en], it[en]]
      .map((label) => {
        if (!label) throw new Error(`"${en}" is not in every language`);
        return label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      })
      .join("|")})$`,
  );

export async function chooseLanguage(page: Page, language: Locale) {
  if ((await page.locator("html").getAttribute("lang")) === language) return;
  const isMatch = await page.locator(".player-card").count();
  if (isMatch) {
    await page
      .getByRole("button", {
        name: inEveryLanguage("Menu pause", "Pause menu"),
      })
      .click();
    await page
      .locator(".pause-dialog")
      .getByRole("button", { name: inEveryLanguage("Réglages", "Settings") })
      .click();
  } else {
    await page.locator(".personal-settings-trigger").click();
  }
  await page
    .locator(".pause-dialog")
    .getByLabel(inEveryLanguage("Langue", "Language"))
    .selectOption(language);
  await page.keyboard.press("Escape");
  if (isMatch) await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("lang", language);
}
