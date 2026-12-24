import { expect } from "@playwright/test";
import {
  BASE_HALF,
  BOARD_BOTTOM,
  LOT_TOP,
  tileCenter,
} from "../src/client/scene/board-layout.js";
import { boardScreenPoint, drawnObject } from "./board-interactions.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

test.use({ reducedMotion: "reduce" });

const CORNERS = [0, 8, 16, 24] as const;

test("the whole board shows between the top bar, the portraits and the roll button", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const table = await tableOfEight(page, (state) => state);
  table.events([
    { type: "ChampionshipChanged", host: { tile: 1, multiplier: 3 } },
    { type: "DecisionClosed" },
    {
      type: "DecisionOpened",
      pending: { kind: "roll", seat: 0, deadline: Date.now() + 60_000 },
    },
  ]);
  const roll = page.locator(".roll-button");
  await expect(roll).toBeVisible();
  const frame = page.locator(
    ".game-tools, .match-clock, .championship-chip, .player-card",
  );
  const pieces = () =>
    frame.evaluateAll((elements) =>
      elements.map((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { name: element.className, left, right, top, bottom };
      }),
    );
  for (const size of DESKTOP_SIZES) {
    await page.setViewportSize(size);
    // The foot of each corner of the base, and the top of the stadium.
    const outline: { x: number; y: number }[] = [];
    for (const tile of CORNERS) {
      const [x, z] = tileCenter(tile);
      outline.push(
        await boardScreenPoint(page, {
          x: Math.sign(x) * BASE_HALF,
          y: BOARD_BOTTOM,
          z: Math.sign(z) * BASE_HALF,
        }),
        await boardScreenPoint(page, { x, y: LOT_TOP, z }),
      );
    }
    const stadium = await drawnObject(page, "stadium");
    if (!stadium) throw new Error("Expected the stadium");
    const middle = (stadium.left + stadium.right) / 2;
    outline.push({ x: middle, y: stadium.top });

    const around = await pieces();
    expect(around.length).toBeGreaterThanOrEqual(11);
    for (const point of outline) {
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(size.width);
      for (const piece of around)
        expect(
          point.x > piece.left &&
            point.x < piece.right &&
            point.y > piece.top &&
            point.y < piece.bottom,
          `${piece.name} over the board at ${size.width}x${size.height}`,
        ).toBe(false);
    }
    const button = await roll.boundingBox();
    const front = Math.max(...outline.map(({ y }) => y));
    expect(front).toBeLessThan(button?.y ?? 0);
    // Large, not merely clear: it fills most of what lies in between.
    const height = front - stadium.top;
    expect(height / size.height).toBeGreaterThan(0.7);
  }

  // Beside the stadium, the cup of the championship stays in sight as well.
  for (const tile of [15, 17]) {
    table.events([
      { type: "ChampionshipChanged", host: { tile, multiplier: 3 } },
    ]);
    for (const size of DESKTOP_SIZES) {
      await page.setViewportSize(size);
      await boardScreenPoint(page, { x: 0, y: 0, z: 0 });
      await expect
        .poll(
          async () => {
            const cup = await drawnObject(page, "championship-cup");
            const chip = await page.locator(".championship-chip").boundingBox();
            if (!cup || !chip) return null;
            return (
              cup.right < chip.x ||
              cup.left > chip.x + chip.width ||
              cup.top > chip.y + chip.height
            );
          },
          { timeout: 20_000 },
        )
        .toBe(true);
    }
  }
});
