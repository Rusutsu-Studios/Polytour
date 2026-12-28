import { test as base } from "@playwright/test";
import { onLowGraphics } from "./graphics.js";

/**
 * The development server sends each module on its own, and the browser only
 * remembers the first 250 downloads. Tests look their modules up in that list,
 * so it must hold them all.
 */
export const test = base.extend<{ lowGraphics: boolean }>({
  /** For tests that look at the game itself, not at the life of the decor. */
  lowGraphics: [false, { option: true }],
  context: async ({ context, lowGraphics }, use) => {
    if (lowGraphics) await onLowGraphics(context);
    await use(context);
  },
  page: async ({ page }, use) => {
    await page.addInitScript(() =>
      performance.setResourceTimingBufferSize(2000),
    );
    await use(page);
  },
});
