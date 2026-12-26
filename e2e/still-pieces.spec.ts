import { expect, type Page } from "@playwright/test";
import { DECISION_TIMING, SEATS } from "../src/shared/board/index.js";
import type { GameEvent } from "../src/shared/engine/index.js";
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

/** Camille rolls a 7 and walks, then Atlas is next. */
const rollOfSeven = (): GameEvent[] => [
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
];

// A result shown at once would tell nobody what the dice or the pawn did.
for (const [name, motion, prepare] of [
  ["a device that asks for less motion", "reduce", saved({})],
  [
    "an old answer asking for less motion",
    "reduce",
    saved({ reducedMotion: "on" }),
  ],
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
          const pawn = board.querySelector('.flat-pawn[data-seat="0"]');
          const tile = Number(pawn?.getAttribute("data-tile"));
          if (tile > 0 && way.at(-1) !== tile) way.push(tile);
        }).observe(board, { subtree: true, attributeFilter: ["data-tile"] });
      });
    const sentAt = Date.now();
    table.events(rollOfSeven());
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

// Nothing on it moves away, so nothing may stay beside what comes next.
test("Toaster swaps an answered choice for the next one in a single picture", async ({
  page,
}) => {
  await saved({ graphics: "toaster" })(page);
  const deadline = Date.now() + 60_000;
  const table = await tableOfEight(page, (state) => ({
    ...state,
    properties: state.properties.map((property) =>
      property.tile === 3 ? { ...property, owner: 0, level: 1 } : property,
    ),
    players: state.players.map((player) =>
      player.seat === 0 ? { ...player, properties: [3] } : player,
    ),
    pending: { kind: "host", seat: 0, targets: [3], deadline },
  }));
  await expect(page.locator(".decision-pick")).toBeVisible();
  await page.evaluate(() => {
    const pictures: string[] = [];
    Object.assign(window, { polytourPictures: pictures });
    const look = () => {
      const shown = [".decision-pick", ".roll-button"]
        .filter((piece) => document.querySelector(piece)?.checkVisibility())
        .join(" and ");
      if (pictures.at(-1) !== shown) pictures.push(shown);
      requestAnimationFrame(look);
    };
    return new Promise((started) => {
      requestAnimationFrame(() => started(look()));
    });
  });
  // A double: Camille leaves the championship where it is, and rolls again.
  table.events([
    { type: "DecisionClosed" },
    { type: "TurnPhaseChanged", phase: "roll" },
    { type: "DecisionOpened", pending: { kind: "roll", seat: 0, deadline } },
  ]);
  await expect(page.locator(".roll-button")).toBeEnabled();
  await expect(page.locator(".decision-pick")).toHaveCount(0);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { polytourPictures: string[] }).polytourPictures,
    ),
  ).toEqual([".decision-pick", ".roll-button"]);
});

// A computer without a graphics card may need most of a second for each image.
test("a board drawn less than twice a second still follows the table", async ({
  page,
}) => {
  await saved({})(page);
  const table = await tableOfEight(page, (state) => state);
  await expect(
    page.locator('.canvas-layer[data-scene-ready="true"]'),
  ).toBeVisible({ timeout: 30_000 });
  const playing = page.locator(".player-card.active");
  await expect(playing).toContainText("Camille");
  await page.evaluate(() => {
    const draw = () => {
      const start = performance.now();
      while (performance.now() - start < 600);
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  });
  table.events(rollOfSeven());
  await expect(playing).toContainText("Atlas", { timeout: 20_000 });
});
