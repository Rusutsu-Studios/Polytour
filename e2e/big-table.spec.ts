import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { PAWNS, SEATS } from "../src/shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
  type SeatInfo,
  toPublic,
} from "../src/shared/engine/index.js";
import {
  type LobbyState,
  PROTOCOL_VERSION,
  RoomConfigSchema,
  type ServerMessage,
} from "../src/shared/protocol/index.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { addBots } from "./lobby.js";

test.use({ reducedMotion: "reduce" });

const EIGHT = ["Camille", "Atlas", "Noa", "Bo", "Luna", "Milo", "Cleo", "Hugo"];

/** Every player card on screen, apart from the others and from the middle. */
async function expectClearTable(page: Page, players: number) {
  const cards = page.locator(".player-roster .player-card");
  await expect(cards).toHaveCount(players);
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
  await picker.getByRole("button", { name: /^Voiture/ }).click();
  await expect(
    leader.locator('.lobby-seat[data-seat="0"] [data-pawn="car"]'),
  ).toBeVisible();
  const held = await leader
    .locator(".lobby-seat.filled [data-pawn]")
    .evaluateAll((pawns) =>
      pawns.map((pawn) => pawn.getAttribute("data-pawn")),
    );
  expect(new Set(held).size).toBe(8);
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
      reducedMotion: "reduce",
    });
    const friend = await context.newPage();
    watchErrors(friend);
    await friend.goto(`/?room=${code}`);
    await friend.getByLabel("Votre nom de joueur").fill(name);
    await friend.getByRole("button", { name: "Rejoindre" }).click();
    // Two boards start at once here, each drawn without a graphics card.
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
          name: new RegExp(`^Demander la place de ${bot} `),
        })
        .click();
    await ask(lea, "Milo");
    await expect(tom.locator(".take-seat")).toContainText("Demandé par Léa");
    await ask(tom, "Milo");
    await expect(lea.locator(".take-seat-bar")).toContainText(
      "Vous demandez la place de Milo.",
    );
    await expect(leader.locator(".seat-requests li")).toHaveCount(2);
    await leader
      .getByRole("button", { name: "Accepter que Léa remplace Milo" })
      .click();
    const seat = lea.locator('.player-card[data-seat="1"]');
    await expect(seat).toContainText("Léa");
    await expect(seat).toContainText("Vous");
    await expect(leader.locator('.player-card[data-seat="1"]')).toContainText(
      "Léa",
    );
    await expect(leader.locator(".seat-requests li")).toHaveCount(0);
    await expect(tom.locator(".take-seat-news")).toHaveText(
      "La place de Milo vient d’être prise.",
    );

    await ask(tom, "Nova");
    await leader
      .getByRole("button", { name: "Refuser que Tom remplace Nova" })
      .click();
    await expect(tom.locator(".take-seat-news")).toHaveText(
      "Alice préfère garder Nova pour le moment.",
    );
    await tom.keyboard.press("Tab");
    await tom.getByRole("button", { name: "Regarder seulement" }).click();
    await expect(tom.locator(".take-seat")).toHaveCount(0);
    await expect(tom.locator(".take-seat-bar")).toContainText(
      "Vous regardez la partie.",
    );

    // The leader can also hand a bot's place to somebody beside them.
    await leader
      .getByRole("button", { name: /Remplacer Atlas par un ami$/ })
      .click();
    await leader
      .getByRole("button", { name: "Remplacer Atlas par un joueur sur ce PC" })
      .click();
    await leader.getByLabel("Qui remplace Atlas ?").fill("Zoé");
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

function lobbyOf(
  players: readonly Pick<SeatInfo, "name" | "control">[],
  status: LobbyState["status"],
): LobbyState {
  return {
    roomCode: "ABCD35",
    hostSeat: 0,
    locked: false,
    waiting: [],
    status,
    config: RoomConfigSchema.parse({ decisionSeconds: 60 }),
    boardRule: DEFAULT_GAME_CONFIG.boardRule,
    economyRule: DEFAULT_GAME_CONFIG.economyRule,
    hotelPurchaseRule: DEFAULT_GAME_CONFIG.hotelPurchaseRule,
    sellBackPercent: DEFAULT_GAME_CONFIG.sellBackPercent,
    worldTourRule: DEFAULT_GAME_CONFIG.worldTourRule,
    fourResortRent: DEFAULT_GAME_CONFIG.fourResortRent,
    buildAfterBuyout: DEFAULT_GAME_CONFIG.buildAfterBuyout,
    chanceRule: DEFAULT_GAME_CONFIG.chanceRule,
    seats: players.map((player, index) => ({
      seat: SEATS[index],
      name: player.name,
      control: player.control,
      controller: null,
      online: true,
      pawn: PAWNS[index],
    })),
  };
}

/** A match of eight made by the engine, seen by seat 0 without a server. */
async function tableOfEight(
  page: Page,
  setup: (state: PublicState) => PublicState,
) {
  const base = toPublic(
    createGame(
      { ...DEFAULT_GAME_CONFIG, decisionSeconds: 60 },
      EIGHT.map(
        (name, seat): SeatInfo => ({
          playerId: `big-table-${seat}`,
          name,
          control: seat % 2 ? "bot" : "human",
        }),
      ),
      35,
      { now: Date.now() },
    ).state,
  );
  const snapshot = setup({
    ...base,
    activeSeat: 0,
    pending: { kind: "roll", seat: 0, deadline: Date.now() + 60_000 },
  });
  let socket: WebSocketRoute | undefined;
  let seq = 0;
  const sent: { type: string; tile?: number | null }[] = [];
  await page.route("**/api/rooms", (route) =>
    route.fulfill({
      status: 201,
      json: { roomCode: "ABCD35", seat: 0, token: "ui-test-token-not-real" },
    }),
  );
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      if (!String(raw).startsWith("{")) return;
      const message = JSON.parse(String(raw)) as { type: string };
      sent.push(message);
      if (message.type !== "sync") return;
      ws.send(
        JSON.stringify({
          type: "welcome",
          protocolVersion: PROTOCOL_VERSION,
          you: { seat: 0, member: null },
          seq,
          snapshot,
          randomness: null,
          lobby: lobbyOf(snapshot.players, "playing"),
        } satisfies ServerMessage),
      );
    });
  });
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill(EIGHT[0]);
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(".player-card")).toHaveCount(8);
  return {
    sent,
    message(message: ServerMessage) {
      socket?.send(JSON.stringify(message));
    },
    events(events: GameEvent[]) {
      const fromSeq = seq + 1;
      seq += events.length;
      socket?.send(
        JSON.stringify({ type: "events", fromSeq, toSeq: seq, events }),
      );
    },
  };
}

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
    "Championnat · ×2",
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
  await expect(label).toHaveText("À vous");
  await expect(
    card(6).getByRole("img", { name: "2 propriétés" }),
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
    // The smallest window is the tightest; seat 1 sits next to the logo.
    for (const size of seat === 1 ? DESKTOP_SIZES : DESKTOP_SIZES.slice(0, 1)) {
      await page.setViewportSize(size);
      await expectClearTable(page, 8);
      const { active, others, turn, middle } = await page.evaluate(() => {
        const box = (element: Element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { left, right, top, bottom };
        };
        const all = (selector: string) =>
          [...document.querySelectorAll(selector)].map(box);
        return {
          active: all(".player-card.active")[0],
          others: all(".player-card:not(.active)"),
          turn: all(".player-turn")[0],
          middle: all(".championship-chip, .match-clock, .brand, .game-tools"),
        };
      });
      expect(middle.length).toBeGreaterThanOrEqual(4);
      const width = active.right - active.left;
      for (const other of others)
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
  // Another seat's hint never replaces the seller's.
  table.message({ type: "considering", seat: 4, tile: 6 });
  await expect(watch).toContainText("Regarde le plateau…");
  await page.clock.install();
  table.events([
    {
      type: "PlayerBankrupt",
      seat: 6,
      creditor: 0,
      writtenOff: 350_000,
      turnOrder: [0, 1, 2, 3, 4, 5, 7],
      roundSeatsRemaining: [0, 1, 2, 3, 4, 5, 7],
    },
  ]);
  const notice = page.locator(".notice-dialog");
  await expect(notice.getByRole("heading")).toHaveText("Cleo est en faillite");
  await expect(page.locator("#notice-description")).toHaveText(
    "Camille reçoit tout : la banque paie les 350 k manquants · 2 propriétés de nouveau libres",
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
    /^(Aucune propriété à reprendre|\d+ propriétés? de nouveau libres?)$/,
  );
});

test("a seller shares the city they look at before confirming", async ({
  page,
}) => {
  const table = await tableOfEight(page, (state) => {
    const owned = owning(state, 0);
    return {
      ...owned,
      players: owned.players.map((player) =>
        player.seat === 0 ? { ...player, cash: -350_000 } : player,
      ),
      pending: {
        kind: "sell",
        seat: 0,
        targets: [1, 6],
        creditor: null,
        deadline: Date.now() + 60_000,
      },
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
  await quote(1).click();
  await expect.poll(looked).toEqual([1, 6, 1, null]);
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
