import { expect } from "@playwright/test";
import { SEATS } from "../src/shared/board/index.js";
import type { GameEvent } from "../src/shared/engine/index.js";
import { drawnObject } from "./board-interactions.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

const ISLAND = 8;

test("a pause during a roll on the Island plays the roll again afterwards", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const deadline = () => Date.now() + 60_000;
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
  table.events(roll);
  await expect.poll(moved, { intervals: [30] }).toBe(true);
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  const asked = () =>
    table.sent.flatMap((message) =>
      "action" in message ? [(message.action as { type: string }).type] : [],
    );
  await expect.poll(asked).toEqual(["RequestPause"]);
  // The room answers each request, or the page waits for it.
  const answer = () => {
    const last = table.sent.at(-1);
    if (last && "id" in last)
      table.message({ type: "ack", id: String(last.id) });
  };
  answer();
  const startedAt = Date.now();
  table.events([
    {
      type: "PauseChanged",
      pause: { kind: "paused", requestedBy: 0, startedAt },
      pauseCooldownUntil: 0,
    },
  ]);
  await expect(page.locator(".pause-note")).toContainText("en pause");

  // Longer than the whole roll: nothing goes on behind the menu.
  await expect.poll(moved).toBe(false);
  await page.waitForTimeout(2_500);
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
  await expect.poll(asked).toEqual(["RequestPause", "ResumeGame"]);
  answer();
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
