import { expect } from "@playwright/test";
import { SEATS } from "../src/shared/board/index.js";
import type { GameEvent } from "../src/shared/engine/index.js";
import { drawnObject } from "./board-interactions.js";
import { countFrames } from "./frames.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

const ISLAND = 8;

test("a pause during a roll on the Island plays the roll again afterwards", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const deadline = () => Date.now() + 60_000;
  const board = await countFrames(page);
  // Camille plays alone against bots, and is stuck on the Island.
  const table = await tableOfEight(page, (state) => ({
    ...state,
    players: state.players.map((player) =>
      player.seat === 0
        ? { ...player, position: ISLAND, onIsland: true }
        : { ...player, control: "bot" as const },
    ),
    pending: { kind: "island", seat: 0, fee: 200_000, deadline: deadline() },
  }));
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-scene-ready",
    "true",
    { timeout: 30_000 },
  );
  const playing = page.locator(".player-card.active");
  await expect(playing).toContainText("Camille");
  const die = async () => (await drawnObject(page, "dice"))?.top ?? 0;
  const rest = await die();
  const moved = async () => Math.abs((await die()) - rest) > 4;

  const roll: GameEvent[] = [
    { type: "DecisionClosed" },
    {
      type: "DiceRolled",
      seat: 0,
      dice: [2, 5],
      isDouble: false,
      purpose: "escape",
    },
    { type: "IslandEscapeFailed", seat: 0, islandTurns: 1 },
    {
      type: "TurnAdvanced",
      activeSeat: 1,
      round: 1,
      roundSeatsRemaining: SEATS.slice(1),
    },
    {
      type: "DecisionOpened",
      pending: { kind: "roll", seat: 1, deadline: deadline() },
    },
  ];
  // The room itself pauses in the middle of the roll: on a slow machine, a click
  // on the menu could come when the roll is already over.
  table.events(roll);
  await page.waitForTimeout(250);
  table.events([
    {
      type: "PauseChanged",
      pause: { kind: "paused", requestedBy: 0, startedAt: Date.now() },
      pauseCooldownUntil: 0,
    },
  ]);
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await expect(page.locator(".pause-note")).toContainText("en pause");

  // Longer than the whole roll: nothing goes on behind the menu, decor included.
  await expect.poll(moved).toBe(false);
  await board.rests();
  const drawn = await board.frames();
  await page.waitForTimeout(2_500);
  // The development page measures its connection meanwhile, and draws once more.
  expect((await board.frames()) - drawn).toBeLessThanOrEqual(4);
  await expect(playing).toContainText("Camille");
  expect(await moved()).toBe(false);

  // The figurines stand behind the edge of the menu, its outline whole.
  const crew = await page.evaluate(() => {
    const crew = document.querySelector(".player-crew");
    const menu = document.querySelector(".pause-dialog");
    if (!crew || !menu) throw new Error("Expected the pause menu's figurines");
    return {
      gap:
        menu.getBoundingClientRect().top - crew.getBoundingClientRect().bottom,
      cut: getComputedStyle(crew).overflowY,
    };
  });
  expect(Math.abs(crew.gap)).toBeLessThan(0.05);
  expect(crew.cut).toBe("clip");

  await page
    .locator(".pause-dialog")
    .getByRole("button", { name: "Reprendre la partie", exact: true })
    .click();
  // The room answers the request, or the page waits for it.
  const asked = () => table.sent.find((message) => "action" in message);
  await expect.poll(asked).toMatchObject({ action: { type: "ResumeGame" } });
  const request = asked();
  if (request && "id" in request)
    table.message({ type: "ack", id: String(request.id) });
  table.events([
    {
      type: "GameResumed",
      seat: 0,
      pending: { kind: "roll", seat: 1, deadline: deadline() },
      matchDeadline: null,
    },
  ]);
  await expect.poll(moved, { intervals: [30] }).toBe(true);
  await expect(playing).toContainText("Camille");
  await expect(playing).toContainText("Atlas", { timeout: 15_000 });
});

test("pauses during a walk past Start pay the salary once", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const deadline = () => Date.now() + 60_000;
  const table = await tableOfEight(page, (state) => ({
    ...state,
    players: state.players.map((player) =>
      player.seat === 0
        ? { ...player, position: 27, cash: 1_000_000 }
        : { ...player, control: "bot" as const },
    ),
  }));
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-scene-ready",
    "true",
    { timeout: 30_000 },
  );
  const cash = page.locator(".player-card").filter({ hasText: "Camille" });
  await expect(cash).toContainText(/1\s000\s000/);
  table.events([
    { type: "DecisionClosed" },
    { type: "PlayerMoved", seat: 0, from: 27, position: 3, steps: 8, laps: 1 },
    { type: "SalaryPaid", seat: 0, amount: 400_000, cash: 1_400_000 },
  ]);
  for (let pause = 0; pause < 2; pause++) {
    // Start is five hops away: the pause comes before it.
    await page.waitForTimeout(500);
    table.events([
      {
        type: "PauseChanged",
        pause: { kind: "paused", requestedBy: 0, startedAt: Date.now() },
        pauseCooldownUntil: 0,
      },
    ]);
    await page.waitForTimeout(600);
    await expect(cash).toContainText(/1\s000\s000/);
    table.events([
      {
        type: "GameResumed",
        seat: 0,
        pending: { kind: "roll", seat: 1, deadline: deadline() },
        matchDeadline: null,
      },
    ]);
  }
  await expect(cash).toContainText(/1\s400\s000/);
  // Longer than what is left of the walk.
  await page.waitForTimeout(3_000);
  await expect(cash).toContainText(/1\s400\s000/);
});
