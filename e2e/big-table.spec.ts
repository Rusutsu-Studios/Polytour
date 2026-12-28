import { expect, type Page, type WebSocketRoute } from "@playwright/test";
import { ofName } from "../src/client/i18n.js";
import { SEATS } from "../src/shared/board/index.js";
import type { PublicState } from "../src/shared/engine/index.js";
import {
  PROTOCOL_VERSION,
  type ServerMessage,
} from "../src/shared/protocol/index.js";
import {
  clickBoardSpace,
  expectClearOfBoard,
  framedSpaces,
} from "./board-interactions.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { onToaster } from "./graphics.js";
import { addBots, seatName } from "./lobby.js";
import { expectAtRest } from "./rest.js";
import { EIGHT, lobbyOf, tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

test.use({ lowGraphics: true });

/** As long as a name can be. */
const LONG_NAMES = [
  "Maximilienne Beauregard",
  "Jean-Sebastien Lacroix",
  "Wilhelmina Vandenberg",
  "Bartholomew Montgomery",
  "Anne-Sophie Delacroix",
  "Christopher Anderson",
  "Guillaume Rochefort",
  "Alexandrina Petrova",
];

/** Every player card on screen, apart from the others and from the middle. */
async function expectClearTable(page: Page, players: number) {
  const cards = page.locator(".player-roster .player-card");
  await expect(cards).toHaveCount(players);
  await expectAtRest(cards);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const boxes = await cards.evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    }),
  );
  for (const [index, box] of boxes.entries()) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(width);
    expect(box.bottom).toBeLessThanOrEqual(height);
    // The board keeps the middle half of the screen for itself.
    expect(box.right < width * 0.3 || box.left > width * 0.7).toBe(true);
    for (const other of boxes.slice(index + 1))
      expect(
        box.right <= other.left ||
          other.right <= box.left ||
          box.bottom <= other.top ||
          other.bottom <= box.top,
      ).toBe(true);
  }
}

test("friends take over bots in a running match of eight, and keep their seat", async ({
  page: leader,
  browser,
}) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  const watchErrors = (page: Page) =>
    page.on("pageerror", (error) => errors.push(error.message));
  watchErrors(leader);
  await leader.setViewportSize({ width: 1280, height: 720 });
  await leader.goto("/");
  await leader.getByLabel("Votre nom de joueur").fill("Alice");
  await leader.getByRole("button", { name: "Jouer", exact: true }).click();
  await addBots(leader, 7);
  await expect(leader.locator(".lobby-seat.filled")).toHaveCount(8);
  await expect(leader.locator(".lobby-seat.empty")).toHaveCount(0);

  // A pawn that a bot holds is free to take; the bot gets another one.
  await leader.getByRole("button", { name: "Changer de pion" }).click();
  const picker = leader.getByRole("dialog");
  await picker.getByRole("button", { name: /^Montgolfière/ }).click();
  await expect(
    leader.locator('.lobby-seat[data-seat="0"] [data-pawn="balloon"]'),
  ).toBeVisible();
  const held = await leader
    .locator(".lobby-seat.filled [data-pawn]")
    .evaluateAll((pawns) =>
      pawns.map((pawn) => pawn.getAttribute("data-pawn")),
    );
  expect(new Set(held).size).toBe(8);
  const [first, second, third] = await Promise.all(
    [1, 2, 3].map((seat) => seatName(leader, seat)),
  );
  const code = await leader.locator(".room-code-block strong").innerText();
  await leader.getByRole("button", { name: "Démarrer la partie" }).click();
  // The wheel names all eight, fits the window and closes by itself.
  // Read in one go: a slow machine has little time before it closes.
  const wheel = await leader.waitForFunction(() => {
    const dialog = document.querySelector(".start-order-dialog[open]");
    if (!dialog) return null;
    const { top, bottom } = dialog.getBoundingClientRect();
    return {
      names: dialog.querySelectorAll(".start-order-sequence li").length,
      buttons: dialog.querySelectorAll("button").length,
      fits: top >= 0 && bottom <= window.innerHeight,
    };
  });
  expect(await wheel.jsonValue()).toEqual({ names: 8, buttons: 0, fits: true });
  await expect(leader.locator(".start-order-dialog[open]")).toHaveCount(0, {
    timeout: 15_000,
  });
  await expectClearTable(leader, 8);

  const arrive = async (name: string) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
    });
    // Three 3D boards at once freeze a computer without a graphics card.
    await onToaster(context);
    const friend = await context.newPage();
    watchErrors(friend);
    await friend.goto(`/?room=${code}`);
    await friend.getByLabel("Votre nom de joueur").fill(name);
    await friend.getByRole("button", { name: "Rejoindre" }).click();
    await expect(
      friend.getByRole("heading", { name: "Prenez la place d’un bot" }),
    ).toBeVisible({ timeout: 20_000 });
    return friend;
  };
  const [lea, tom] = await Promise.all([arrive("Léa"), arrive("Tom")]);
  try {
    // Both want the same bot; the leader sees both and picks one.
    const ask = (friend: Page, bot: string) =>
      friend
        .getByRole("button", {
          name: new RegExp(`^Demander la place ${ofName(bot)} `),
        })
        .click();
    await ask(lea, first);
    await expect(tom.locator(".take-seat")).toContainText("Demandé par Léa");
    await ask(tom, first);
    await expect(lea.locator(".take-seat-bar")).toContainText(
      `Vous demandez la place ${ofName(first)}.`,
    );
    await expect(leader.locator(".seat-requests li")).toHaveCount(2);
    await leader
      .getByRole("button", { name: `Accepter que Léa remplace ${first}` })
      .click();
    const seat = lea.locator('.player-card[data-seat="1"]');
    await expect(seat).toContainText("Léa");
    await expect(seat).toContainText("Vous");
    await expect(leader.locator('.player-card[data-seat="1"]')).toContainText(
      "Léa",
    );
    await expect(leader.locator(".seat-requests li")).toHaveCount(0);
    await expect(tom.locator(".take-seat-news")).toHaveText(
      `La place ${ofName(first)} vient d’être prise.`,
    );

    await ask(tom, second);
    await leader
      .getByRole("button", { name: `Refuser que Tom remplace ${second}` })
      .click();
    await expect(tom.locator(".take-seat-news")).toHaveText(
      `Alice préfère garder ${second} pour le moment.`,
    );
    await tom.keyboard.press("Tab");
    await tom.getByRole("button", { name: "Regarder seulement" }).click();
    await expect(tom.locator(".take-seat")).toHaveCount(0);
    await expect(tom.locator(".take-seat-bar")).toContainText(
      "Vous regardez la partie.",
    );

    // The leader can also hand a bot's place to somebody beside them.
    await leader
      .getByRole("button", {
        name: new RegExp(`Remplacer ${third} par un ami$`),
      })
      .click();
    await leader
      .getByRole("button", {
        name: `Remplacer ${third} par un joueur sur ce PC`,
      })
      .click();
    await leader.getByLabel(`Qui remplace ${third} ?`).fill("Zoé");
    await leader
      .locator(".replace-bots")
      .getByRole("button", { name: "Remplacer", exact: true })
      .click();
    await expect(leader.locator('.player-card[data-seat="3"]')).toContainText(
      "Zoé",
    );

    await lea.reload();
    await expect(seat).toContainText("Vous", { timeout: 20_000 });
    await expectClearTable(lea, 8);
  } finally {
    await lea.context().close();
    await tom.context().close();
  }
  expect(errors).toEqual([]);
});

/** Cities 1 and 6 belong to this seat, one house each. */
function owning(state: PublicState, seat: 0 | 6): PublicState {
  return {
    ...state,
    properties: state.properties.map((property) =>
      [1, 6].includes(property.tile)
        ? { ...property, owner: seat, level: 1 }
        : property,
    ),
    players: state.players.map((player) =>
      player.seat === seat ? { ...player, properties: [1, 6] } : player,
    ),
  };
}

test("the championship and all eight players stay in view on every desktop", async ({
  page,
}) => {
  const table = await tableOfEight(page, (state) => owning(state, 6));
  const chip = page.locator(".championship-chip");
  await expect(chip).toHaveText("Pas de championnat");
  table.events([
    { type: "ChampionshipChanged", host: { tile: 1, multiplier: 2 } },
  ]);
  await expect(page.locator(".match-news")).toContainText(
    "Le championnat est à",
  );
  await expect(page.locator(".match-news")).toContainText("×2");
  await expect(chip).toContainText("loyer ×2");
  await expect(chip).toHaveAccessibleName(
    /^Championnat à .+, chez Cleo : loyer ×2, soit /,
  );
  for (const size of DESKTOP_SIZES) {
    await page.setViewportSize(size);
    await expectClearTable(page, 8);
    const box = await chip.boundingBox();
    const cards = await page.locator(".player-card").evaluateAll((elements) =>
      elements.map((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { left, right, top, bottom };
      }),
    );
    if (!box) throw new Error("Expected the championship chip");
    for (const card of cards)
      expect(
        box.x + box.width <= card.left ||
          card.right <= box.x ||
          box.y + box.height <= card.top ||
          card.bottom <= box.y,
      ).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await chip.click();
  await expect(page.locator(".city-card-dialog")).toContainText(
    "Championnat ×2",
  );
});

test("the player in turn and your own card stand out among eight", async ({
  page,
}) => {
  const table = await tableOfEight(page, (state) => owning(state, 6));
  const card = (seat: number) =>
    page.locator(`.player-card[data-seat="${seat}"]`);
  const label = page.locator(".player-turn");
  await expect(card(0)).toHaveAttribute("data-own", "true");
  await expect(page.locator(".player-card[data-own]")).toHaveCount(1);
  await expect(label).toHaveText("À vous !");
  await expect(
    card(6).getByRole("button", { name: "2 propriétés de Cleo" }),
  ).toBeVisible();
  await expect(card(0).getByRole("img", { name: "0 propriété" })).toBeVisible();

  // Every seat plays once, so every card is checked in its larger form.
  for (const seat of SEATS) {
    if (seat > 0)
      table.events([
        { type: "DecisionClosed" },
        {
          type: "TurnAdvanced",
          activeSeat: seat,
          round: 1,
          roundSeatsRemaining: SEATS.filter((other) => other >= seat),
        },
        {
          type: "DecisionOpened",
          pending: { kind: "roll", seat, deadline: Date.now() + 60_000 },
        },
      ]);
    await expect(card(seat)).toHaveClass(/\bactive\b/);
    await expect(page.locator(".player-card.active")).toHaveCount(1);
    await expect(label).toHaveCount(1);
    if (seat > 0) await expect(label).toHaveText("Lance les dés");
    // The smallest window is the tightest; seat 1 sits next to the clock.
    for (const size of seat === 1 ? DESKTOP_SIZES : DESKTOP_SIZES.slice(0, 1)) {
      await page.setViewportSize(size);
      await expectClearTable(page, 8);
      // The card grows and the bubble pops in when the turn passes.
      await expectAtRest(page.locator(".player-medallion, .player-turn"));
      const { active, medallions, others, turn, middle } = await page.evaluate(
        () => {
          const box = (element: Element) => {
            const { left, right, top, bottom } =
              element.getBoundingClientRect();
            return { left, right, top, bottom };
          };
          const all = (selector: string) =>
            [...document.querySelectorAll(selector)].map(box);
          return {
            active: all(".player-card.active .player-medallion")[0],
            medallions: all(".player-card:not(.active) .player-medallion"),
            others: all(".player-card:not(.active)"),
            turn: all(".player-turn")[0],
            middle: all(
              ".championship-chip, .match-clock, .brand, .game-tools",
            ),
          };
        },
      );
      expect(middle.length).toBeGreaterThanOrEqual(3);
      const width = active.right - active.left;
      for (const other of medallions)
        expect(width).toBeGreaterThan((other.right - other.left) * 1.05);
      expect(turn.left).toBeGreaterThanOrEqual(0);
      expect(turn.right).toBeLessThanOrEqual(size.width);
      expect(turn.bottom).toBeLessThanOrEqual(size.height);
      for (const other of [...others, ...middle])
        expect(
          turn.right <= other.left ||
            other.right <= turn.left ||
            turn.bottom <= other.top ||
            other.bottom <= turn.top,
        ).toBe(true);
    }
  }
});

test("a decision and a rent leave every card of a full table readable", async ({
  page,
}) => {
  // The longest names a player can take, in the corners beside the tray.
  const name = "Wilhelmina-Alexandra W";
  const table = await tableOfEight(page, (state) => {
    const owned = owning(state, 6);
    return {
      ...owned,
      players: owned.players.map((player) => ({
        ...player,
        name,
        heldCards: ["Guardian Angel", "Coupon", "Escape"],
      })),
    };
  });
  const box = (selector: string) =>
    page.locator(selector).evaluateAll((elements) =>
      elements.map((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { left, right, top, bottom };
      }),
    );
  type Box = Awaited<ReturnType<typeof box>>[number];
  const apart = (a: Box, b: Box) =>
    a.right <= b.left ||
    b.right <= a.left ||
    a.bottom <= b.top ||
    b.bottom <= a.top;

  table.events([
    { type: "DecisionClosed" },
    {
      type: "DecisionOpened",
      pending: {
        kind: "buy",
        seat: 0,
        tile: 3,
        maxLevel: 2,
        deadline: Date.now() + 60_000,
      },
    },
  ]);
  await expect(page.locator(".decision-popup[open]")).toBeVisible();
  // The neighbour in the same corner is away, which adds a word to their name.
  const lobby = lobbyOf(
    EIGHT.map((_, seat) => ({ name, control: seat % 2 ? "bot" : "human" })),
    "playing",
  );
  table.message({
    type: "lobby",
    lobby: {
      ...lobby,
      seats: lobby.seats.map((seat) =>
        seat.seat === 4 ? { ...seat, online: false, absent: true } : seat,
      ),
    },
  });
  await expect(page.locator('.player-card[data-seat="4"]')).toContainText(
    "Absent",
  );
  for (const size of DESKTOP_SIZES) {
    await page.setViewportSize(size);
    await expect(async () => {
      const trays = await box(
        ".decision-popup[open], .decision-popup[open] .tray-piece",
      );
      const pieces = [
        ...(await box(".player-card")),
        ...(await box(".player-turn")),
        ...(await box(".held-mini")),
      ];
      expect(pieces).toHaveLength(34);
      for (const piece of pieces)
        for (const tray of trays) expect(apart(tray, piece)).toBe(true);
    }).toPass({ timeout: 15_000 });
  }

  // Seats 0 and 4 share a corner, and one pays the other.
  await page.setViewportSize(DESKTOP_SIZES[0]);
  // The tags come and go, and a slow computer never sees their spring end: the
  // page itself reads where they hang once it is over.
  const reading = page.evaluate(
    () =>
      new Promise<boolean[]>((resolve) => {
        const look = () => {
          const cards = [...document.querySelectorAll(".player-card")];
          const tags = cards.flatMap((card) => {
            const tag = card.querySelector<HTMLElement>(".money-tag");
            if (!tag) return [];
            const { transform } = tag.style;
            tag.style.transform = "none";
            const box = tag.getBoundingClientRect();
            tag.style.transform = transform;
            return [{ card, box }];
          });
          if (tags.length < 2) {
            requestAnimationFrame(look);
            return;
          }
          resolve(
            tags.flatMap(({ card, box }) =>
              cards
                .filter((other) => other !== card)
                .flatMap((other) => [
                  ...other.querySelectorAll(".player-name, .player-cash"),
                ])
                .map((element) => element.getBoundingClientRect())
                .map(
                  (part) =>
                    box.right <= part.left ||
                    part.right <= box.left ||
                    box.bottom <= part.top ||
                    part.bottom <= box.top,
                ),
            ),
          );
        };
        look();
      }),
  );
  table.events([
    { type: "DecisionClosed" },
    { type: "RentPaid", seat: 0, owner: 4, tile: 1, amount: 240_000 },
  ]);
  // Two tags, each against the name and the cash of the seven others.
  expect(await reading).toEqual(Array(28).fill(true));
});

for (const count of [4, 8]) {
  test(`the fortune of ${count} players is read without pointing at it`, async ({
    page,
  }) => {
    const table = await tableOfEight(page, (state) => {
      const owned = owning(state, 0);
      return {
        ...owned,
        players: owned.players.slice(0, count).map((player) => ({
          ...player,
          // The widest amount: two digits, one after the comma.
          cash: player.seat === 1 ? 32_460_000 : player.cash,
          bankrupt: player.seat === 3,
        })),
      };
    });
    const worth = (seat: number) =>
      page.locator(`.player-card[data-seat="${seat}"] .player-worth`);
    // Two cities and their houses come on top of the cash.
    await expect(worth(0)).toHaveText(/^2,[1-9]\sM$/);
    await expect(worth(0)).toHaveAccessibleName(/^Fortune : 2,[1-9]\sM$/);
    await expect(worth(1)).toHaveText(/^32,5\sM$/);
    await expect(worth(2)).toHaveText(/^2\sM$/);
    // Somebody out of the game has none left.
    await expect(page.locator(".player-worth")).toHaveCount(count - 1);

    // Seat 1 sits at the top: what they do is said under their plate.
    table.events([
      { type: "DecisionClosed" },
      {
        type: "TurnAdvanced",
        activeSeat: 1,
        round: 1,
        roundSeatsRemaining: [1, 2],
      },
      {
        type: "DecisionOpened",
        pending: { kind: "roll", seat: 1, deadline: Date.now() + 60_000 },
      },
    ]);
    await expect(page.locator(".player-turn")).toHaveText("Lance les dés");
    for (const size of DESKTOP_SIZES) {
      await page.setViewportSize(size);
      await expect(async () => {
        const { plates, parts } = await page.evaluate(() => {
          const boxes = (selector: string) =>
            [...document.querySelectorAll(selector)].map((element) => {
              const { left, right, top, bottom } =
                element.getBoundingClientRect();
              return { left, right, top, bottom };
            });
          return {
            plates: boxes(".player-worth"),
            parts: boxes(".player-name, .player-tags > *"),
          };
        });
        expect(plates).toHaveLength(count - 1);
        for (const plate of plates) {
          expect(plate.left).toBeGreaterThanOrEqual(0);
          expect(plate.top).toBeGreaterThanOrEqual(0);
          expect(plate.right).toBeLessThanOrEqual(size.width);
          expect(plate.bottom).toBeLessThanOrEqual(size.height);
          for (const part of parts)
            expect(
              plate.right <= part.left ||
                part.right <= plate.left ||
                plate.bottom <= part.top ||
                part.bottom <= plate.top,
            ).toBe(true);
        }
      }).toPass({ timeout: 5_000 });
    }
  });
}

test("the house of a player lights their spaces on the board", async ({
  page,
}) => {
  await tableOfEight(page, (state) => owning(state, 6));
  const board = page.locator(".canvas-layer");
  await expect(board).toHaveAttribute("data-scene-ready", "true");
  const lots = page
    .locator('.player-card[data-seat="6"]')
    .getByRole("button", { name: "2 propriétés de Cleo" });
  await expect(board).not.toHaveAttribute("data-spotlight", /./);
  // Under the pointer they light up, for as long as it stays.
  await lots.hover();
  await expect(board).toHaveAttribute("data-spotlight", "1 6");
  await page.mouse.move(720, 450);
  await expect(board).not.toHaveAttribute("data-spotlight", /./);
  // A press keeps them lit, with the keyboard too, until the next one.
  await lots.focus();
  await page.keyboard.press("Enter");
  await expect(lots).toHaveAttribute("aria-pressed", "true");
  await expect(board).toHaveAttribute("data-spotlight", "1 6");
  await page.keyboard.press("Escape");
  await expect(lots).toHaveAttribute("aria-pressed", "false");
});

test("the frame of a space leaves the board with its card", async ({
  page,
}) => {
  await tableOfEight(page, (state) => state);
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-scene-ready",
    "true",
  );
  const framed = () => framedSpaces(page, "focused-spaces");
  const card = page.locator(".city-card");
  // With nothing to read, the frame is under the player in turn, on Start.
  await expect.poll(framed).toEqual([0]);
  for (const [tile, close] of [
    [19, () => page.keyboard.press("Escape")],
    [
      13,
      () => page.getByRole("button", { name: "Fermer l’inspection" }).click(),
    ],
    // Beside the card.
    [21, () => page.mouse.click(10, 450)],
  ] as const) {
    await clickBoardSpace(page, tile);
    await expect(card).toHaveAttribute("data-space", String(tile));
    await expect.poll(framed).toEqual([tile]);
    await close();
    await expect(card).toBeHidden();
    await expect.poll(framed).toEqual([0]);
  }
});

for (const count of [5, 6, 8]) {
  test(`the game log hides none of ${count} players`, async ({ page }) => {
    await tableOfEight(page, (state) => ({
      ...state,
      players: state.players.slice(0, count),
    }));
    await page.getByRole("button", { name: "Carnet de voyage" }).click();
    const journal = page.locator(".tool-drawer--journal");
    await expect(journal).toBeVisible();
    for (const size of [...DESKTOP_SIZES, { width: 1366, height: 650 }]) {
      await page.setViewportSize(size);
      await expect(async () => {
        const box = await journal.boundingBox();
        if (!box) throw new Error("The log has no box");
        // Still tall enough to read a few lines.
        expect(box.height).toBeGreaterThan(200);
        const parts = await page
          .locator(
            ".player-medallion, .player-name, .player-cash, .player-tags, .player-turn",
          )
          .evaluateAll((elements) =>
            elements.map((element) => {
              const { left, right, top, bottom } =
                element.getBoundingClientRect();
              return { left, right, top, bottom };
            }),
          );
        expect(parts.length).toBeGreaterThanOrEqual(count * 4);
        for (const part of parts)
          expect(
            box.x + box.width <= part.left ||
              part.right <= box.x ||
              box.y + box.height <= part.top ||
              part.bottom <= box.y,
          ).toBe(true);
      }).toPass({ timeout: 5_000 });
    }
  });
}

for (const count of [4, 8]) {
  test(`a note about any of ${count} players hides nobody and no space`, async ({
    page,
  }) => {
    let players: PublicState["players"] = [];
    const table = await tableOfEight(page, (state) => {
      players = state.players.slice(0, count).map((player) => ({
        ...player,
        name: LONG_NAMES[player.seat],
      }));
      return { ...state, players };
    });
    const note = page.locator(".event-note");
    const boxes = (selector: string) =>
      page.locator(selector).evaluateAll((elements) =>
        elements.map((element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { left, right, top, bottom };
        }),
      );
    // The last two are browser windows on small laptops.
    for (const size of [
      ...DESKTOP_SIZES.slice(0, 3),
      { width: 1536, height: 730 },
      { width: 1366, height: 650 },
    ]) {
      await page.setViewportSize(size);
      for (const seat of SEATS.slice(1, count)) {
        await expect(async () => {
          // It only stays the time to read it: a slow computer may need another.
          if ((await note.count()) === 0) {
            // The longest note of all, by the name of the city.
            table.events([
              {
                type: "PurchaseUnaffordable",
                seat,
                tile: 4,
                purchase: "buy",
                price: 9_000_000,
              },
            ]);
            await expect(note).toBeVisible();
          }
          // It springs in, and is wider than its place for an instant.
          await expectAtRest(note, 3_000);
          const [box] = await boxes(".event-note");
          const [own] = await boxes(
            `.player-card[data-seat="${seat}"] .player-medallion`,
          );
          for (const part of await boxes(
            ".player-medallion, .player-name, .player-cash, .player-tags",
          ))
            expect(
              box.right <= part.left ||
                part.right <= box.left ||
                box.bottom <= part.top ||
                part.bottom <= box.top,
            ).toBe(true);
          // It hangs from the medallion of its own player, not of the neighbour.
          const gap = Math.max(box.top - own.bottom, own.top - box.bottom);
          expect(gap).toBeLessThan(size.height * 0.06);
          await expectClearOfBoard(page, note, players);
        }).toPass({ timeout: 30_000 });
        await page.keyboard.press("Escape");
        await expect(note).toHaveCount(0);
      }
    }
  });
}

test("everyone follows a sale, then sees who goes bankrupt", async ({
  page,
}) => {
  const table = await tableOfEight(page, (state) => {
    const owned = owning(state, 6);
    return {
      ...owned,
      activeSeat: 6,
      players: owned.players.map((player) =>
        player.seat === 6 ? { ...player, cash: -350_000 } : player,
      ),
      pending: {
        kind: "sell",
        seat: 6,
        targets: [1, 6],
        creditor: 0,
        deadline: Date.now() + 60_000,
      },
    };
  });
  const watch = page.locator(".decision-watch");
  await expect(watch).toContainText("Cleo vend pour payer Camille");
  await expect(watch).toContainText("350 k");
  await expect(watch).toContainText("Regarde le plateau…");
  table.message({ type: "considering", seat: 6, tile: 1 });
  await expect(watch).toContainText(/Regarde (?!le plateau).+\+\d/);
  // A refused pause and a new face at the table leave the seller's city in view.
  table.events([{ type: "PauseChanged", pause: null, pauseCooldownUntil: 0 }]);
  table.events([
    { type: "PlayerControlChanged", seat: 3, control: "human", name: "Zoé" },
  ]);
  await expect(page.locator('.player-card[data-seat="3"]')).toContainText(
    "Zoé",
  );
  await expect(watch).toContainText(/Regarde (?!le plateau).+\+\d/);
  // A seller whose page comes back has nothing chosen yet.
  table.message({ type: "presence", seat: 6, status: "online" });
  await expect(watch).toContainText("Regarde le plateau…");
  table.message({ type: "considering", seat: 6, tile: 1 });
  await expect(watch).toContainText(/Regarde (?!le plateau).+\+\d/);
  // Another seat's hint never replaces the seller's.
  table.message({ type: "considering", seat: 4, tile: 6 });
  await expect(watch).toContainText("Regarde le plateau…");
  await page.clock.install();
  table.events([
    {
      type: "PlayerBankrupt",
      seat: 6,
      creditor: 0,
      writtenOff: 240_000,
      debt: { owed: 650_000, paid: 300_000 },
      turnOrder: [0, 1, 2, 3, 4, 5, 7],
      roundSeatsRemaining: [0, 1, 2, 3, 4, 5, 7],
    },
  ]);
  const notice = page.locator(".notice-dialog");
  await expect(notice.getByRole("heading")).toHaveText("Cleo est en faillite");
  await expect(page.locator("#notice-description")).toHaveText(
    "Camille reçoit ce qui reste : 300 k sur 650 k. 2 propriétés de nouveau libres.",
  );
  // The seventh colour has no picture of its own: it is tinted over another.
  await expect(notice.locator("image")).toHaveCount(2);
  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(notice).toHaveCount(0);
  // Nobody at the table was owed anything: the bank is not said to pay itself.
  table.events([
    {
      type: "PlayerBankrupt",
      seat: 7,
      creditor: null,
      writtenOff: 120_000,
      turnOrder: [0, 1, 2, 3, 4, 5],
      roundSeatsRemaining: [0, 1, 2, 3, 4, 5],
    },
  ]);
  await expect(notice.getByRole("heading")).toHaveText("Hugo est en faillite");
  await expect(page.locator("#notice-description")).toHaveText(
    /^(Aucune propriété à reprendre|\d+\s(?:propriété|propriétés) de nouveau libres?)\.$/,
  );
  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(notice).toHaveCount(0);
  // Not a coin left, then a room opened when the bank still added the rest.
  for (const [seat, share, text] of [
    [
      5,
      { writtenOff: 0, debt: { owed: 90_000, paid: 0 } },
      /^Il ne reste rien/,
    ],
    [4, { writtenOff: 350_000 }, /la banque paie les 350\sk manquants/],
  ] as const) {
    const left = ([0, 1, 2, 3, 4] as const).filter((other) => other < seat);
    table.events([
      {
        type: "PlayerBankrupt",
        seat,
        creditor: 0,
        ...share,
        turnOrder: left,
        roundSeatsRemaining: left,
      },
    ]);
    await expect(page.locator("#notice-description")).toHaveText(text);
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(notice).toHaveCount(0);
  }
});

test("a seller shares the city they look at before confirming", async ({
  page,
}) => {
  const pending = {
    kind: "sell",
    seat: 0,
    targets: [1, 6],
    creditor: null,
    deadline: Date.now() + 60_000,
  } as const;
  const table = await tableOfEight(page, (state) => {
    const owned = owning(state, 0);
    return {
      ...owned,
      players: owned.players.map((player) =>
        player.seat === 0 ? { ...player, cash: -350_000 } : player,
      ),
      pending,
    };
  });
  await expect(page.locator(".sale-confirm")).toBeVisible();
  await expect(page.locator(".decision-watch")).toHaveCount(0);
  const looks = () => table.sent.filter(({ type }) => type === "consider");
  expect(looks()).toEqual([]);
  // The others follow the latest city still chosen, one at a time.
  const quote = (tile: number) =>
    page.locator(`.sale-tile-quote[data-tile="${tile}"]`);
  const looked = () => looks().map(({ tile }) => tile);
  await quote(1).click();
  await expect.poll(looked).toEqual([1]);
  await quote(6).click();
  await expect.poll(looked).toEqual([1, 6]);
  await quote(6).click();
  await expect.poll(looked).toEqual([1, 6, 1]);
  // A pause leaves the choice alone, so this screen says nothing about it.
  const paused = page.locator(".match-paused");
  table.events([
    {
      type: "PauseChanged",
      pause: { kind: "paused", requestedBy: 2, startedAt: Date.now() },
      pauseCooldownUntil: 0,
    },
  ]);
  await expect(paused).toBeVisible();
  // Longer than a look takes to settle.
  await page.waitForTimeout(300);
  table.events([
    { type: "GameResumed", seat: 2, pending, matchDeadline: null },
  ]);
  await expect(paused).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  await expect(quote(1)).toHaveAttribute("aria-pressed", "true");
  expect(looked()).toEqual([1, 6, 1]);
  await quote(1).click();
  await expect.poll(looked).toEqual([1, 6, 1, null]);
});

test("players of one screen choose one after the other, each from a clear board", async ({
  page,
}) => {
  const deadline = Date.now() + 60_000;
  const table = await tableOfEight(page, (state) => ({
    ...owning(state, 0),
    pending: { kind: "host", seat: 0, targets: [1, 6], deadline },
  }));
  const lobby = lobbyOf(
    EIGHT.map((name, seat) => ({ name, control: seat % 2 ? "bot" : "human" })),
    "playing",
  );
  table.message({
    type: "lobby",
    lobby: {
      ...lobby,
      seats: lobby.seats.map((entry) =>
        entry.seat === 2 ? { ...entry, controller: 0 } : entry,
      ),
    },
  });
  const strip = page.locator(".decision-pick:not([data-leaving])");
  const looks = () =>
    table.sent.flatMap(({ type, tile }) => (type === "consider" ? [tile] : []));
  await strip.getByRole("combobox").selectOption("6");
  await expect.poll(looks).toEqual([6]);
  await page.locator('.game-tool-button[data-tool="journal"]').click();
  const journal = page.locator("#game-tool-panel");
  await expect(journal).toBeVisible();
  const house = page.locator(".player-card[data-own] button.player-lots");
  await house.click();
  await expect(house).toHaveAttribute("aria-pressed", "true");
  // Camille keeps the championship where it is, and Noa may leave at once.
  table.events([
    { type: "DecisionClosed" },
    {
      type: "TurnAdvanced",
      activeSeat: 2,
      round: 1,
      roundSeatsRemaining: SEATS.slice(2),
    },
    {
      type: "DecisionOpened",
      pending: {
        kind: "travel",
        seat: 2,
        fee: 50_000,
        targets: [3, 5],
        deadline,
      },
    },
  ]);
  await expect(strip).toHaveAttribute("data-kind", "travel");
  await expect(journal).toHaveCount(0);
  await expect(house).toHaveAttribute("aria-pressed", "false");
  // Longer than a look takes to settle: Noa has looked at nothing yet.
  await page.waitForTimeout(300);
  expect(looks()).toEqual([6]);
  await strip.getByRole("combobox").selectOption("5");
  await expect.poll(looks).toEqual([6, 5]);
});

test("pawns leave the picture and the name of a space in sight on the simple board", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, id: string, options?: unknown) {
        return id.includes("webgl")
          ? null
          : Reflect.apply(getContext, this, [id, options]);
      },
    });
  });
  // One, two and three pawns on the low side spaces, two on a top one.
  const positions = [12, 28, 28, 30, 30, 30, 20, 20];
  await tableOfEight(page, (state) => ({
    ...state,
    players: state.players.map((player) => ({
      ...player,
      position: positions[player.seat],
    })),
  }));
  const spaces = page.locator(".flat-board button");
  await expect(spaces).toHaveCount(32);
  for (const tile of new Set(positions)) {
    const covered = () =>
      spaces.nth(tile).evaluate((space, index) => {
        const kept = [
          ...space.querySelectorAll(".space-art, .space-art + span"),
        ];
        const pawns = [
          ...document.querySelectorAll(
            `.flat-pawn[data-tile="${index}"] .player-avatar`,
          ),
        ];
        const over = pawns.filter((pawn) => {
          const { left, right, top, bottom } = pawn.getBoundingClientRect();
          return kept.some((part) => {
            const box = part.getBoundingClientRect();
            return (
              left < box.right - 1 &&
              right > box.left + 1 &&
              top < box.bottom - 1 &&
              bottom > box.top + 1
            );
          });
        });
        return { kept: kept.length, pawns: pawns.length, over: over.length };
      }, tile);
    await expect.poll(covered, { message: `pawns by space ${tile}` }).toEqual({
      kept: 2,
      pawns: positions.filter((position) => position === tile).length,
      over: 0,
    });
  }
});

test("a room opened with four places never offers more", async ({ page }) => {
  await page.route("**/api/rooms", (route) =>
    route.fulfill({
      status: 201,
      json: { roomCode: "ABCD35", seat: 0, token: "ui-test-token-not-real" },
    }),
  );
  let socket: WebSocketRoute | undefined;
  const welcome = (names: number) => {
    const seats = EIGHT.slice(0, 4).map((name, seat) => ({
      name: seat < names ? name : "",
      control: seat === 0 ? ("human" as const) : ("bot" as const),
    }));
    const lobby = lobbyOf(seats, "lobby");
    socket?.send(
      JSON.stringify({
        type: "welcome",
        protocolVersion: PROTOCOL_VERSION,
        you: { seat: 0, member: null },
        seq: 0,
        snapshot: null,
        randomness: null,
        lobby: {
          ...lobby,
          seats: lobby.seats.map((seat, index) =>
            index < names ? seat : { ...seat, control: null, pawn: null },
          ),
        },
      } satisfies ServerMessage),
    );
  };
  let synced = 0;
  const ops: unknown[] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      if (String(raw).includes('"sync"')) synced++;
      if (String(raw).includes('"lobby"'))
        ops.push((JSON.parse(String(raw)) as { op: unknown }).op);
    });
  });
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill(EIGHT[0]);
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect.poll(() => synced).toBeGreaterThan(0);
  // Until the room answers, nothing is promised.
  await expect(page.locator(".room-code-block")).toBeVisible();
  await expect(page.locator(".lobby-seat")).toHaveCount(0);
  welcome(4);
  await expect(page.locator(".lobby-seat.filled")).toHaveCount(4);
  await expect(page.locator(".lobby-seat.empty")).toHaveCount(0);
  welcome(1);
  await expect(page.locator(".lobby-seat.filled")).toHaveCount(1);
  await expect(page.locator(".lobby-seat.empty")).toHaveCount(3);
  await page
    .getByRole("button", { name: "Ajouter un bot à la place 4" })
    .click();
  await expect.poll(() => ops).toEqual([{ type: "add-bot", seat: 3 }]);
});
