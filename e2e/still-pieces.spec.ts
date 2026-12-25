import { expect, type Page } from "@playwright/test";
import { DECISION_TIMING, SEATS } from "../src/shared/board/index.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

const saved = (settings: object) => (page: Page) =>
  page.addInitScript(
    (value) => localStorage.setItem("polytour.settings.v1", value),
    JSON.stringify({ version: 1, locale: "fr", ...settings }),
  );
const withoutWebGl = (page: Page) =>
  page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, id: string, options?: unknown) {
        return id.includes("webgl")
          ? null
          : Reflect.apply(getContext, this, [id, options]);
      },
    });
  });

// A result shown at once would tell nobody what the dice or the pawn did.
for (const [name, motion, prepare] of [
  ["a device that asks for less motion", "reduce", saved({})],
  ["reduced motion", "no-preference", saved({ reducedMotion: "on" })],
  ["Potato PC", "no-preference", saved({ graphics: "potato" })],
  ["the simple board", "no-preference", withoutWebGl],
] as const)
  test(`a roll and its walk keep their time with ${name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await prepare(page);
    const table = await tableOfEight(page, (state) => state);
    const flat = page.locator(".flat-board");
    await expect(
      page.locator('.canvas-layer[data-scene-ready="true"], .flat-board'),
    ).toBeVisible({ timeout: 30_000 });
    const playing = page.locator(".player-card.active");
    await expect(playing).toContainText("Camille");
    // A space holds the pawn for a third of a second: the page itself takes note.
    const simple = prepare === withoutWebGl;
    if (simple)
      await flat.evaluate((board) => {
        const way: number[] = [];
        Object.assign(window, { polytourWay: way });
        new MutationObserver(() => {
          const alone = [...board.querySelectorAll("button")].findIndex(
            (space) => space.querySelectorAll(".player-avatar").length === 1,
          );
          if (alone > 0 && way.at(-1) !== alone) way.push(alone);
        }).observe(board, { childList: true, subtree: true });
      });
    const sentAt = Date.now();
    table.events([
      { type: "DecisionClosed" },
      {
        type: "DiceRolled",
        seat: 0,
        dice: [3, 4],
        isDouble: false,
        purpose: "move",
      },
      {
        type: "PlayerMoved",
        seat: 0,
        from: 0,
        steps: 7,
        position: 7,
        laps: 0,
      },
      {
        type: "TurnAdvanced",
        activeSeat: 1,
        round: 1,
        roundSeatsRemaining: SEATS.slice(1),
      },
      {
        type: "DecisionOpened",
        pending: { kind: "roll", seat: 1, deadline: Date.now() + 60_000 },
      },
    ]);
    if (simple) await expect(flat.locator(".dice-faces")).toBeVisible();
    await expect(playing).toContainText("Atlas", { timeout: 30_000 });
    // The time everybody else at the table needs to see the same.
    expect(Date.now() - sentAt).toBeGreaterThan(
      DECISION_TIMING.diceAnimation + 7 * DECISION_TIMING.stepAnimation - 100,
    );
    if (!simple) return;
    await expect(flat.locator(".dice-faces")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { polytourWay: number[] }).polytourWay,
      ),
    ).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
