import { expect, type Page } from "@playwright/test";

type Drawing = Window & { polytourFrames: number };

/** Counts what the 3D board draws, on any build. Call it before the page opens. */
export async function countFrames(page: Page) {
  await page.addInitScript(() => {
    const surface = window as unknown as Drawing;
    surface.polytourFrames = 0;
    const { clear } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.clear = function (mask) {
      surface.polytourFrames += 1;
      clear.call(this, mask);
    };
  });
  const frames = () =>
    page.evaluate(() => (window as unknown as Drawing).polytourFrames);
  return {
    frames,
    async moves() {
      const before = await frames();
      await expect.poll(frames).toBeGreaterThan(before + 5);
    },
    async rests() {
      // The page may finish the frames that are under way.
      await expect
        .poll(async () => {
          const before = await frames();
          await page.waitForTimeout(400);
          return (await frames()) - before;
        })
        .toBe(0);
    },
  };
}
