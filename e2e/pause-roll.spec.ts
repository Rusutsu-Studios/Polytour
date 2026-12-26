import { expect, type Page } from "@playwright/test";
import { PLAYER_COLORS } from "../src/client/ui/board-display.js";
import { DECISION_TIMING, SEATS } from "../src/shared/board/index.js";
import type { GameEvent } from "../src/shared/engine/index.js";
import { drawnObject } from "./board-interactions.js";
import { countFrames } from "./frames.js";
import { onPotatoPc } from "./graphics.js";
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

  // The pieces stand on the edge of the menu, their feet clear of its title.
  const crew = await page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`${selector} missing`);
      return element.getBoundingClientRect();
    };
    const feet = box(".player-crew").bottom;
    return {
      over: feet - box(".pause-dialog").top,
      title: box(".pause-dialog h2").top - feet,
    };
  });
  expect(crew.over).toBeGreaterThan(0);
  expect(crew.title).toBeGreaterThan(0);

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
  // The page itself times the end of the turn: on a slow machine, one look at
  // the dice from here can take as long as the whole roll.
  const turn = await page.evaluateHandle(() => {
    const player = () =>
      document.querySelector(".player-card.active")?.getAttribute("data-seat");
    const first = player();
    const start = performance.now();
    const passes = new Promise<number>((resolve) => {
      const look = () =>
        player() === first
          ? requestAnimationFrame(look)
          : resolve(performance.now() - start);
      look();
    });
    return { first, passes };
  });
  expect(await turn.evaluate(({ first }) => first)).toBe("0");
  table.events([
    {
      type: "GameResumed",
      seat: 0,
      pending: { kind: "roll", seat: 1, deadline: deadline() },
      matchDeadline: null,
    },
  ]);
  await expect.poll(moved, { intervals: [30] }).toBe(true);
  await expect(playing).toContainText("Atlas", { timeout: 15_000 });
  // The dice took their whole throw again before the turn passed.
  expect(await turn.evaluate(({ passes }) => passes)).toBeGreaterThan(
    DECISION_TIMING.diceAnimation,
  );
});

for (const potato of [false, true]) {
  test(`holding the roll button throws harder ${potato ? "on Potato PC" : "with every animation"}`, async ({
    page,
  }) => {
    if (potato) await onPotatoPc(page, "fr");
    const table = await tableOfEight(page, (state) => state);
    await expect(page.locator(".canvas-layer")).toHaveAttribute(
      "data-scene-ready",
      "true",
      { timeout: 30_000 },
    );
    const die = async () => (await drawnObject(page, "dice"))?.top ?? 0;
    const rest = await die();
    const away = async () => Math.abs((await die()) - rest) > 4;
    const roll = page.locator(".roll-button");
    const rolls = () =>
      table.sent.flatMap((message) =>
        "action" in message ? [message.action] : [],
      );

    // Held then left, the button throws nothing and the dice lie down again.
    await roll.hover();
    await page.mouse.down();
    if (potato) {
      await page.waitForTimeout(700);
      await expect(roll).not.toHaveAttribute("data-charging", "true");
      expect(await away()).toBe(false);
      await page.mouse.up();
      await expect.poll(rolls).toEqual([{ type: "Roll" }]);
      return;
    }
    await expect(roll).toHaveAttribute("data-charging", "true");
    await expect.poll(away).toBe(true);
    await page.mouse.move(720, 300);
    await expect(roll).not.toHaveAttribute("data-charging", "true");
    await expect.poll(away).toBe(false);
    await page.mouse.up();
    expect(rolls()).toEqual([]);

    // The keyboard charges with the space bar, and Escape changes its mind.
    await roll.focus();
    await page.keyboard.down("Space");
    await expect(roll).toHaveAttribute("data-charging", "true");
    await page.keyboard.press("Escape");
    await expect(roll).not.toHaveAttribute("data-charging", "true");
    await roll.blur();
    await page.keyboard.up("Space");
    expect(rolls()).toEqual([]);

    // Held to the end, it throws with all its power, once.
    await roll.hover();
    await page.mouse.down();
    await page.waitForTimeout(1_300);
    await page.mouse.up();
    await expect.poll(rolls).toEqual([{ type: "Roll", power: 100 }]);
    await expect(roll).not.toHaveAttribute("data-charging", "true");
    table.events([
      { type: "DecisionClosed" },
      {
        type: "DiceRolled",
        seat: 0,
        dice: [2, 5],
        isDouble: false,
        purpose: "move",
        power: 100,
      },
    ]);
    // They land where any dice do.
    await page.waitForTimeout(400);
    await expect.poll(away, { timeout: 20_000 }).toBe(false);
  });
}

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

type DiceLook = { color: string; height: number; up: string };

/** Notes each colour, height and top face the dice show, frame after frame. */
async function watchDice(page: Page) {
  await page.evaluate(async () => {
    const modulePath = performance
      .getEntriesByType("resource")
      .find((entry) => entry.name.includes("/@react-three_fiber.js"))?.name;
    if (!modulePath) throw new Error("Expected the loaded R3F module");
    const { _roots } = (await import(
      modulePath
    )) as typeof import("@react-three/fiber");
    const canvas = document.querySelector<HTMLCanvasElement>(
      ".canvas-layer canvas",
    );
    const state = canvas && _roots.get(canvas)?.store.getState();
    const die = state?.scene.getObjectByName("dice")?.children[0];
    if (!die) throw new Error("Expected the dice on the board");
    const material = (die.children[0] as import("three").Mesh)
      .material as import("three").MeshToonMaterial;
    const seen: DiceLook[] = [];
    (window as unknown as { polytourDice: DiceLook[] }).polytourDice = seen;
    const note = () => {
      // How far each side of the die points up: 1 for the top face.
      const { elements } = die.matrix.compose(
        die.position,
        die.quaternion,
        die.scale,
      );
      seen.push({
        color: `#${material.color.getHexString()}`,
        height: Math.round(die.position.y * 1000) / 1000,
        up: [1, 5, 9]
          .map((row) => Math.round(elements[row] / die.scale.x) + 0)
          .join(),
      });
      requestAnimationFrame(note);
    };
    note();
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { polytourDice: DiceLook[] }).polytourDice,
    );
}

for (const potato of [false, true]) {
  test(`the dice take the next player's colour ${potato ? "on Potato PC" : "with every animation"}`, async ({
    page,
  }) => {
    if (potato) await onPotatoPc(page, "fr");
    const table = await tableOfEight(page, (state) => ({
      ...state,
      lastRoll: { seat: 0, dice: [3, 5] },
    }));
    await expect(page.locator(".canvas-layer")).toHaveAttribute(
      "data-scene-ready",
      "true",
      { timeout: 30_000 },
    );
    const looks = await watchDice(page);
    const last = async () => (await looks()).at(-1);
    const [first] = await looks();
    expect(first.color).toBe(PLAYER_COLORS[0]);

    table.events([
      { type: "DecisionClosed" },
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
    // Back on the lawn, on the same face, in the colour of the next player.
    await expect.poll(last).toEqual({ ...first, color: PLAYER_COLORS[1] });
    const seen = await looks();
    const between = seen.filter(
      ({ color }) => color !== PLAYER_COLORS[0] && color !== PLAYER_COLORS[1],
    );
    if (potato) expect(between).toEqual([]);
    else expect(between.length).toBeGreaterThan(0);
    expect(new Set(seen.map(({ up }) => up))).toEqual(new Set([first.up]));
    expect(seen.some(({ height }) => height > first.height + 0.05)).toBe(
      !potato,
    );
  });
}
