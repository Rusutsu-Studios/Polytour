import { test as base } from "@playwright/test";

/**
 * The development server sends each module on its own, and the browser only
 * remembers the first 250 downloads. Tests look their modules up in that list,
 * so it must hold them all.
 */
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() =>
      performance.setResourceTimingBufferSize(2000),
    );
    await use(page);
  },
});
