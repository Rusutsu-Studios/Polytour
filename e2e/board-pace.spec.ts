import { expect } from "@playwright/test";
import { countFrames } from "./frames.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

// Low graphics: nothing moves at rest, so every picture comes from the animation.
test.use({ viewport: { width: 1280, height: 720 }, lowGraphics: true });

/** The browser of an LG television of 2025, as LG documents it. */
const TELEVISION =
  "Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.270 Safari/537.36 WebAppManager";

// The share of the refreshes of the screen that show a new picture. A television keeps
// to one in two for now: see scene/use-redraw.ts.
for (const [device, userAgent, least, most] of [
  ["every refresh on a computer", undefined, 0.9, 1],
  ["one refresh in two on a television", TELEVISION, 0.4, 0.6],
] as const)
  test.describe(`a walk is drawn at ${device}`, () => {
    if (userAgent) test.use({ userAgent });

    test("and the board rests before and after it", async ({ page }) => {
      const board = await countFrames(page);
      // The test moves the clock: a slow machine draws as many pictures as a fast one.
      await page.clock.install();
      const table = await tableOfEight(page, (state) => state);
      await expect(page.locator(".canvas-layer")).toHaveAttribute(
        "data-scene-ready",
        "true",
        { timeout: 30_000 },
      );
      await board.rests();
      await page.clock.pauseAt(Date.now() + 1_000);
      await page.evaluate(() => {
        const surface = window as unknown as { polytourRefreshes: number };
        surface.polytourRefreshes = 0;
        const count = () => {
          surface.polytourRefreshes += 1;
          requestAnimationFrame(count);
        };
        requestAnimationFrame(count);
      });
      /** What the board draws, and how often the screen refreshes, for a time. */
      const during = async (time: number) => {
        const look = async () => ({
          drawn: await board.frames(),
          refreshes: await page.evaluate(
            () =>
              (window as unknown as { polytourRefreshes: number })
                .polytourRefreshes,
          ),
        });
        const before = await look();
        await page.clock.runFor(time);
        const after = await look();
        return {
          drawn: after.drawn - before.drawn,
          refreshes: after.refreshes - before.refreshes,
        };
      };
      // A picture that a slow computer loads late may still come in.
      const rests = () =>
        expect.poll(async () => (await during(500)).drawn).toBe(0);
      await rests();

      table.events([
        {
          type: "PlayerMoved",
          seat: 0,
          from: 0,
          steps: 7,
          position: 7,
          laps: 0,
        },
      ]);
      // The walk takes 2.1 seconds: here from its first step to its fifth.
      await expect
        .poll(async () => (await during(50)).drawn)
        .toBeGreaterThan(0);
      const walk = await during(1_200);
      expect(walk.refreshes).toBeGreaterThan(60);
      expect(walk.drawn / walk.refreshes).toBeGreaterThanOrEqual(least);
      expect(walk.drawn / walk.refreshes).toBeLessThanOrEqual(most);

      await during(2_500);
      await rests();
    });
  });
