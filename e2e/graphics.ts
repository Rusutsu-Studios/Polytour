import type { BrowserContext, Page } from "@playwright/test";
import type { Locale } from "../src/client/locales.js";

/** Low graphics: every animation, but a still decor that draws fast. */
export function onLowGraphics(target: Page | BrowserContext) {
  return target.addInitScript(() =>
    localStorage.setItem("polytour.lowGraphics", "true"),
  );
}

/** Potato PC, the one choice that goes without animations. */
export function onPotatoPc(target: Page | BrowserContext, locale: Locale) {
  return target.addInitScript(
    (saved) => localStorage.setItem("polytour.settings.v1", saved),
    JSON.stringify({ version: 1, graphics: "potato", locale }),
  );
}

/** The choice under Potato PC: no 3D board at all, unless the page says otherwise. */
export function onToaster(target: Page | BrowserContext) {
  return target.addInitScript(() => {
    if (localStorage.getItem("polytour.settings.v1")) return;
    localStorage.setItem(
      "polytour.settings.v1",
      JSON.stringify({ version: 1, graphics: "toaster", locale: "fr" }),
    );
  });
}
