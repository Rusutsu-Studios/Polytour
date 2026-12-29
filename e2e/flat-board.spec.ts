import { expect, type Locator, type Page } from "@playwright/test";
import { LOCALE_LIST } from "../src/client/locales.js";
import { DECISION_TIMING, SEATS } from "../src/shared/board/index.js";
import type { GameEvent } from "../src/shared/engine/index.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { onToaster } from "./graphics.js";
import { chooseLanguage } from "./language.js";
import { addBots } from "./lobby.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

const walk = (seat: 0 | 1, from: number, steps: number): GameEvent[] => [
  { type: "DecisionClosed" },
  {
    type: "DiceRolled",
    seat,
    dice: [3, 4],
    isDouble: false,
    purpose: "move",
  },
  {
    type: "PlayerMoved",
    seat,
    from,
    steps,
    position: from + steps,
    laps: 0,
  },
  {
    type: "TurnAdvanced",
    activeSeat: seat === 0 ? 1 : 2,
    round: 1,
    roundSeatsRemaining: SEATS.slice(seat + 1),
  },
  {
    type: "DecisionOpened",
    pending: {
      kind: "roll",
      seat: seat === 0 ? 1 : 2,
      deadline: Date.now() + 60_000,
    },
  },
];

async function openVideo(page: Page) {
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
}

test("Grille-pain plays without a 3D board and walks the pawns space by space", async ({
  page,
}) => {
  const scenes: string[] = [];
  page.on("request", (request) => {
    if (/BoardScene|board-spots/.test(request.url()))
      scenes.push(request.url());
  });
  await onToaster(page);
  const table = await tableOfEight(page, (state) => state);
  const board = page.locator(".board-stage .flat-board");
  await expect(board).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  const pawn = board.locator('.flat-pawn[data-seat="0"]');
  await expect(pawn).toHaveAttribute("data-tile", "0");
  // The page itself takes note of every space, and of where the pawn is drawn.
  await pawn.evaluate((element) => {
    const way: number[] = [];
    const drawn = new Set<string>();
    Object.assign(window, { polytourWay: way, polytourDrawn: drawn });
    new MutationObserver(() => {
      const tile = Number(element.getAttribute("data-tile"));
      if (way.at(-1) !== tile) way.push(tile);
    }).observe(element, { attributeFilter: ["data-tile"] });
    const look = () => {
      const { x, y } = element.getBoundingClientRect();
      drawn.add(`${Math.round(x)}/${Math.round(y)}`);
      requestAnimationFrame(look);
    };
    look();
  });
  const sentAt = Date.now();
  table.events(walk(0, 0, 7));
  await expect(board.locator(".dice-faces")).toBeVisible();
  await expect(page.locator(".player-card.active")).toContainText("Atlas", {
    timeout: 30_000,
  });
  expect(Date.now() - sentAt).toBeGreaterThan(
    DECISION_TIMING.diceAnimation + 7 * DECISION_TIMING.stepAnimation - 100,
  );
  const seen = await page.evaluate(() => {
    const { polytourWay, polytourDrawn } = window as unknown as {
      polytourWay: number[];
      polytourDrawn: Set<string>;
    };
    return { way: polytourWay, places: polytourDrawn.size };
  });
  expect(seen.way).toEqual([1, 2, 3, 4, 5, 6, 7]);
  // It slides from one space to the next: more places than spaces.
  expect(seen.places).toBeGreaterThan(8);
  expect(scenes).toEqual([]);
});

test("the graphics change during a walk without stopping the match", async ({
  page,
}) => {
  await onToaster(page);
  const table = await tableOfEight(page, (state) => state);
  const flat = page.locator(".board-stage .flat-board");
  const active = page.locator(".player-card.active");
  await expect(flat).toBeVisible();
  await openVideo(page);
  const graphics = page.getByRole("group", { name: "Graphismes", exact: true });
  const quality = (name: string) =>
    graphics.getByRole("radio", { name, exact: true });
  await expect(quality("Grille-pain")).toBeChecked();
  // The flat board has no middle to choose, and no view to move.
  await expect(page.locator(".center-setting")).toHaveCount(0);
  table.events(walk(0, 0, 7));
  await quality("Faible").check();
  await expect(
    page.locator('.canvas-layer[data-scene-ready="true"]'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(flat).toHaveCount(0);
  await expect(page.locator(".center-setting")).toBeVisible();
  await expect(active).toContainText("Atlas", { timeout: 30_000 });

  table.events(walk(1, 0, 5));
  await quality("Grille-pain").check();
  await expect(flat).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(active).toContainText("Noa", { timeout: 30_000 });
  await expect(flat.locator('.flat-pawn[data-seat="0"]')).toHaveAttribute(
    "data-tile",
    "7",
  );
  await expect(flat.locator('.flat-pawn[data-seat="1"]')).toHaveAttribute(
    "data-tile",
    "5",
  );
  await page.reload();
  await expect(flat).toBeVisible();
});

/** What a space cuts or lets out: its name, its amount or its buildings. */
const spoiled = (spaces: Locator) =>
  spaces.evaluateAll((buttons) =>
    buttons.flatMap((button) => {
      const text = button.querySelector(".flat-text");
      if (!text) return ["no text"];
      const outside = (part: Element, frame: Element, air: number) => {
        const [a, b] = [
          part.getBoundingClientRect(),
          frame.getBoundingClientRect(),
        ];
        return (
          a.left < b.left - air ||
          a.right > b.right + air ||
          a.top < b.top - air ||
          a.bottom > b.bottom + air
        );
      };
      const band = button.querySelector(".flat-band");
      return [
        ...[...text.children].filter(
          (part) =>
            part.scrollWidth > part.clientWidth || outside(part, button, 0),
        ),
        ...[...button.querySelectorAll(".flat-buildings svg")].filter(
          (building) => !band || outside(building, band, 0.5),
        ),
      ].map((part) => `${button.textContent}: ${part.className}`);
    }),
  );

test("the wheel really draws the first player on Grille-pain", async ({
  page,
}) => {
  await onToaster(page);
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Alice");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await addBots(page, 2);
  // Every angle of the pointer until the wheel gives its answer.
  const turning = page.evaluate(
    () =>
      new Promise<{ angles: number; ms: number }>((resolve) => {
        const angles = new Set<string>();
        let since = 0;
        const look = (now: number) => {
          const wheel = document.querySelector<HTMLElement>(
            ".start-order-dialog[open]",
          );
          const pointer = wheel?.querySelector(".start-order-pointer");
          if (pointer) since ||= now;
          if (wheel?.dataset.revealed === "true") {
            resolve({ angles: angles.size, ms: now - since });
            return;
          }
          if (pointer) angles.add(getComputedStyle(pointer).transform);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }),
  );
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  const { angles, ms } = await turning;
  expect(angles).toBeGreaterThan(10);
  expect(ms).toBeGreaterThan(900);
  await expect(page.locator(".start-order-result")).toContainText("commence !");
});

test("the 2D board shows a Shield for as long as it protects", async ({
  page,
}) => {
  await onToaster(page);
  const table = await tableOfEight(page, (state) => ({
    ...state,
    players: state.players.map((player) => ({ ...player, laps: 2 })),
    properties: state.properties.map((property) =>
      [3, 5, 6].includes(property.tile)
        ? {
            ...property,
            owner: 1,
            // The Shield of this one ended with the lap of its owner.
            ...(property.tile === 6 && { shieldUntilLap: 2 }),
          }
        : property,
    ),
  }));
  const shielded = () =>
    page
      .locator(".flat-board button")
      .evaluateAll((spaces) =>
        spaces.flatMap((space, tile) =>
          space.querySelector('[data-pin="shield"]') ? [tile] : [],
        ),
      );
  await expect(page.locator(".flat-board button")).toHaveCount(32);
  expect(await shielded()).toEqual([]);
  table.events([
    { type: "ShieldRaised", seat: 1, tile: 3, untilLap: 5 },
    // An older match keeps a Shield that lasts until an attack.
    { type: "ShieldRaised", seat: 1, tile: 5 },
  ]);
  await expect.poll(shielded).toEqual([3, 5]);
});

/** The seats whose pawn is drawn over, then under, a part of the page they meet. */
const pawnsAgainst = (page: Page, selector: string) =>
  page.evaluate((part) => {
    const pawns = document.querySelector<HTMLElement>(".flat-pawns");
    if (!pawns) throw new Error("No pawns on the 2D board");
    // Clicks go through the pawns: they are pointed at for this look only.
    pawns.style.pointerEvents = "auto";
    const over: number[] = [];
    const under: number[] = [];
    for (const pawn of pawns.querySelectorAll<HTMLElement>(".flat-pawn")) {
      const box = pawn.querySelector(".player-avatar")?.getBoundingClientRect();
      if (!box) throw new Error("A pawn without its piece");
      const seat = Number(pawn.dataset.seat);
      const steps = [0.04, 0.2, 0.35, 0.5, 0.65, 0.8, 0.96];
      for (const x of steps)
        for (const y of steps) {
          // Everything at this point, from the front to the back.
          const stack = document.elementsFromPoint(
            box.left + x * box.width,
            box.top + y * box.height,
          );
          const pawnAt = stack.findIndex((element) => pawn.contains(element));
          const partAt = stack.findIndex((element) => element.closest(part));
          if (pawnAt < 0 || partAt < 0) continue;
          const side = pawnAt < partAt ? over : under;
          if (!side.includes(seat)) side.push(seat);
        }
    }
    pawns.style.pointerEvents = "";
    return { over, under };
  }, selector);

test("a panel covers the pawns of the 2D board, which stand above its spaces", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await onToaster(page);
  // The log opens over the left side of the board, and the room over its top.
  const spots = [11, 9, 10, 12, 13, 19, 20, 21];
  await tableOfEight(page, (state) => ({
    ...state,
    players: state.players.map((player) => ({
      ...player,
      position: spots[player.seat],
    })),
  }));
  // The pawn in turn is larger: it reaches over the edge of its space, even
  // when the mouse brings that space forward.
  const space = page.locator(".flat-board > button").nth(spots[0]);
  await space.hover();
  await expect(space).toHaveCSS("z-index", "1");
  await expect
    .poll(() => pawnsAgainst(page, ".flat-board > button"))
    .toEqual({ over: expect.arrayContaining([0]), under: [] });
  for (const { button, panel, pawns } of [
    {
      button: "Inviter des joueurs",
      panel: page.locator(".tool-drawer--room"),
      pawns: 8,
    },
    {
      button: "Carnet de voyage",
      panel: page.locator(".tool-drawer--journal"),
      pawns: 1,
    },
  ]) {
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(panel).toHaveCSS("opacity", "1");
    // The panel before it is gone.
    await expect(page.locator(".tool-drawer")).toHaveCount(1);
    const { over, under } = await pawnsAgainst(page, ".tool-drawer");
    expect(over).toEqual([]);
    expect(under.length).toBeGreaterThanOrEqual(pawns);
  }
});

test("the 2D board keeps its shape on the home page and in the lobby", async ({
  page,
}) => {
  await onToaster(page);
  const keepsItsShape = async (place: string) => {
    for (const size of [
      ...DESKTOP_SIZES,
      // Wide screens leave it much more room than it needs.
      { width: 2560, height: 1080 },
      { width: 3440, height: 1440 },
    ]) {
      await page.setViewportSize(size);
      const shape = () =>
        page.locator(place).evaluate((room) => {
          const board = room.querySelector(".flat-board");
          if (!board) throw new Error("No 2D board");
          const [a, b] = [
            board.getBoundingClientRect(),
            room.getBoundingClientRect(),
          ];
          return {
            wide: a.width > 1.7 * a.height,
            inside:
              a.left >= b.left &&
              a.right <= b.right &&
              a.top >= b.top &&
              a.bottom <= b.bottom,
            // It keeps 16 px more on the side of the panel, enlarged on a 4K screen.
            centred: Math.abs(a.left + a.right - b.left - b.right) <= 33,
          };
        });
      await expect
        .poll(shape, { message: `${place} at ${size.width}x${size.height}` })
        .toEqual({ wide: false, inside: true, centred: true });
    }
  };
  await page.goto("/");
  await keepsItsShape(".welcome-board-preview");
  await page.getByLabel("Votre nom de joueur").fill("Alice");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await keepsItsShape(".room-preview");
});

for (const locale of LOCALE_LIST)
  test(`every space of the 2D board reads whole in ${locale}`, async ({
    page,
  }) => {
    await onToaster(page);
    // Everything is owned and built, and a pawn or two stand on each side.
    const spots = [3, 3, 13, 0, 8, 19, 28, 28];
    await tableOfEight(page, (state) => ({
      ...state,
      festivalTiles: [2, 13, 21],
      players: state.players.map((player) => ({
        ...player,
        position: spots[player.seat],
      })),
      properties: state.properties.map((property) => ({
        ...property,
        owner: SEATS[property.tile % 8],
        level: [4, 14, 18, 25].includes(property.tile)
          ? 0
          : (([2, 3, 4] as const)[property.tile % 3] ?? 2),
      })),
    }));
    await chooseLanguage(page, locale);
    const board = page.locator(".board-stage .flat-board");
    const spaces = board.locator("button");
    await expect(spaces).toHaveCount(32);
    await expect(board.locator('[data-pin="flag"]')).toHaveCount(3);
    for (const size of DESKTOP_SIZES) {
      await page.setViewportSize(size);
      await expect.poll(() => spoiled(spaces)).toEqual([]);
      // No player's panel lies on the board, and no pawn on a name.
      const covered = () =>
        page.evaluate(() => {
          const boxes = (selector: string) =>
            [...document.querySelectorAll(selector)].map((element) => ({
              name: `${element.closest("[data-tile]")?.getAttribute("data-tile") ?? ""} ${element.className} ${element.textContent}`,
              box: element.getBoundingClientRect(),
            }));
          const over = (a: DOMRect, b: DOMRect) =>
            a.left < b.right - 1 &&
            b.left < a.right - 1 &&
            a.top < b.bottom - 1 &&
            b.top < a.bottom - 1;
          const meet = (
            pieces: ReturnType<typeof boxes>,
            grounds: ReturnType<typeof boxes>,
          ) =>
            pieces
              .filter(({ box }) =>
                grounds.some((ground) => over(box, ground.box)),
              )
              .map(({ name }) => name);
          return [
            ...meet(
              boxes(".player-card *, .roll-button").filter(
                ({ box }) => box.width > 0,
              ),
              boxes(".flat-board"),
            ),
            ...meet(
              boxes(".flat-pawn .player-avatar"),
              boxes(".flat-text > *"),
            ),
          ];
        });
      // The pawns glide to their places when the window changes.
      await expect.poll(covered).toEqual([]);
    }
  });
