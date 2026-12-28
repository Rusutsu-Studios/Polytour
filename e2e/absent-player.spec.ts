import { expect, type Page, type WebSocketRoute } from "@playwright/test";
import { PAWNS, SEATS } from "../src/shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type PublicState,
  type Seat,
  toPublic,
} from "../src/shared/engine/index.js";
import {
  type LobbySeat,
  type LobbyState,
  PROTOCOL_VERSION,
  RoomConfigSchema,
  SEAT_GIVEN_CODE,
  type ServerMessage,
} from "../src/shared/protocol/index.js";
import { expectClearOfBoard } from "./board-interactions.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { onLowGraphics } from "./graphics.js";
import { lobbyOf, tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

test.use({ lowGraphics: true, viewport: { width: 1280, height: 720 } });

const CODE = "ABCD35";
const LEA = "aaaaaaaaaaaaaaaa";
type Device = { seat: Seat; member: null } | { seat: null; member: string };

/**
 * One room in the test's hands, shared by several browsers. The Worker tests
 * prove when somebody counts as absent; here only the screens are at stake.
 */
function room() {
  const names = ["Alice", "Bo", "Zoé", "Milo"];
  let state: PublicState = {
    ...toPublic(
      createGame(
        { ...DEFAULT_GAME_CONFIG, decisionSeconds: 60 },
        names.map((name, seat) => ({
          playerId: `absent-${seat}`,
          name,
          control: name === "Milo" ? "bot" : "human",
        })),
        35,
        { now: Date.now() },
      ).state,
    ),
    activeSeat: 0,
    pending: { kind: "roll", seat: 0, deadline: Date.now() + 60_000 },
  };
  // Zoé plays on Bo's computer.
  const seats: LobbySeat[] = names.map((name, index) => ({
    seat: SEATS[index],
    name,
    control: name === "Milo" ? "bot" : "human",
    controller: name === "Zoé" ? 1 : null,
    online: true,
    pawn: PAWNS[index],
  }));
  let lobby: LobbyState = {
    roomCode: CODE,
    hostSeat: 0,
    locked: false,
    waiting: [],
    status: "playing",
    config: RoomConfigSchema.parse({ decisionSeconds: 60 }),
    boardRule: DEFAULT_GAME_CONFIG.boardRule,
    economyRule: DEFAULT_GAME_CONFIG.economyRule,
    hotelPurchaseRule: DEFAULT_GAME_CONFIG.hotelPurchaseRule,
    sellBackPercent: DEFAULT_GAME_CONFIG.sellBackPercent,
    worldTourRule: DEFAULT_GAME_CONFIG.worldTourRule,
    fourResortRent: DEFAULT_GAME_CONFIG.fourResortRent,
    buildAfterBuyout: DEFAULT_GAME_CONFIG.buildAfterBuyout,
    chanceRule: DEFAULT_GAME_CONFIG.chanceRule,
    seats,
  };
  const open = new Map<WebSocketRoute, Device>();
  const tell = (socket: WebSocketRoute, message: ServerMessage) =>
    socket.send(JSON.stringify(message));
  const welcome = (socket: WebSocketRoute, you: Device) =>
    tell(socket, {
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      you,
      seq: 0,
      snapshot: state,
      randomness: null,
      lobby,
    });
  return {
    /** The match moves on, and every screen starts again from there. */
    match(change: Partial<PublicState>) {
      state = { ...state, ...change };
      for (const [socket, device] of open) welcome(socket, device);
    },
    bankrupt(...gone: Seat[]) {
      this.match({
        players: state.players.map((player) => ({
          ...player,
          bankrupt: gone.includes(player.seat),
        })),
      });
    },
    lobby(change: Partial<LobbyState>) {
      lobby = { ...lobby, ...change };
      for (const socket of open.keys()) tell(socket, { type: "lobby", lobby });
    },
    /** Bo's computer, and so Zoé too, is there or not, with other news at once. */
    bo(change: Partial<LobbySeat>, news: Partial<LobbyState> = {}) {
      this.lobby({
        ...news,
        seats: seats.map((entry) =>
          entry.seat === 1 || entry.controller === 1
            ? {
                ...entry,
                ...change,
                missed: entry.seat === 1 ? change.missed : undefined,
              }
            : entry,
        ),
      });
    },
    async enter(page: Page, name: string, device: Device) {
      const sent: { type: string; op?: Record<string, unknown> }[] = [];
      let socket: WebSocketRoute | undefined;
      await page.route(`**/api/rooms/${CODE}/join`, (route) =>
        route.fulfill({
          status: 201,
          json: {
            roomCode: CODE,
            seat: device.seat,
            token: "ui-test-token-not-real",
          },
        }),
      );
      await page.routeWebSocket("**/ws/room/**", (ws) => {
        socket = ws;
        ws.onClose(() => open.delete(ws));
        ws.onMessage((raw) => {
          if (!String(raw).startsWith("{")) return;
          const message = JSON.parse(String(raw)) as {
            type: string;
            id?: string;
          };
          sent.push(message);
          if (message.id) tell(ws, { type: "ack", id: message.id });
          if (message.type !== "sync") return;
          open.set(ws, device);
          welcome(ws, device);
        });
      });
      await page.goto(`/?room=${CODE}`);
      await page.getByLabel("Votre nom de joueur").fill(name);
      await page.getByRole("button", { name: "Rejoindre" }).click();
      await expect(page.locator(".player-card")).toHaveCount(4, {
        timeout: 20_000,
      });
      return {
        ops: (type: string) =>
          sent.flatMap(({ op }) => (op?.type === type ? [op] : [])),
        count: (type: string) =>
          sent.filter((message) => message.type === type).length,
        close: (code: number, reason: string) =>
          socket?.close({ code, reason }),
      };
    },
  };
}

/** Nobody there, out of the game or neither: only the colour of a piece changes. */
const LOOKS = {
  coloured: "none",
  dull: "saturate(0.4)",
  grey: /^grayscale\(1\)/,
};
/** A piece always stands the same way. */
async function expectPiece(page: Page, seat: Seat, look: keyof typeof LOOKS) {
  const piece = page.locator(
    `.player-card[data-seat="${seat}"] .player-medallion .avatar-pawn`,
  );
  await expect(piece).toHaveCSS("filter", LOOKS[look]);
  for (const each of [piece, piece.locator("..")]) {
    await expect(each).toHaveCSS("transform", "none");
    await expect(each).toHaveCSS("animation-name", "none");
  }
}

test("the leader gives the place of a player who is gone to a friend", async ({
  page: alice,
  browser,
}) => {
  const errors: string[] = [];
  const table = room();
  const [bo, lea] = await Promise.all(
    ["Bo", "Léa"].map(async () => {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
      });
      await onLowGraphics(context);
      return context.newPage();
    }),
  );
  for (const page of [alice, bo, lea])
    page.on("pageerror", (error) => errors.push(error.message));
  try {
    const [leader, former] = await Promise.all([
      table.enter(alice, "Alice", { seat: 0, member: null }),
      table.enter(bo, "Bo", { seat: 1, member: null }),
    ]);
    const card = alice.locator('.player-card[data-seat="1"]');
    const replace = alice.getByRole("button", { name: /Remplacer Bo$/ });
    await expect(replace).toHaveCount(0);

    // Bo's screen is open but lets a decision run out. The screen asks right
    // away, long before the leader can give the place to anybody.
    const banner = bo.locator(".still-here");
    table.bo({ missed: 1 });
    await expect(banner).toContainText("Êtes-vous toujours là ?");
    await expect(card).not.toHaveAttribute("data-absent");
    await expect(replace).toHaveCount(0);
    await expectPiece(alice, 1, "coloured");
    // Later the room believes Bo is gone: a key is still enough.
    table.bo({ absent: true, missed: 2 });
    await expect(banner).toContainText("On vous croit absent.");
    await expect(card).toHaveAttribute("data-absent");
    await expect(card).toContainText("Absent");
    await expectPiece(alice, 1, "dull");
    expect(former.count("here")).toBe(0);
    await bo.keyboard.press("Shift");
    await expect.poll(() => former.count("here")).toBe(1);
    table.bo({});
    await expect(banner).toHaveCount(0);
    await expect(replace).toHaveCount(0);

    // The lead of a running match only goes to somebody who is connected.
    await alice.getByRole("button", { name: "Inviter des joueurs" }).click();
    const lead = alice.getByRole("button", { name: "Nommer Bo chef de salle" });
    await expect(lead).toBeVisible();
    table.bo({ online: false });
    await expect(lead).toHaveCount(0);
    await expect(card).toContainText("Hors ligne");
    await expectPiece(alice, 1, "dull");
    table.bo({});
    await expect(lead).toBeVisible();
    await expectPiece(alice, 1, "coloured");
    await alice.keyboard.press("Escape");

    // Nobody waits yet: the leader learns how to invite somebody.
    table.bo({ absent: true, missed: 2 });
    await replace.click();
    const people = alice.locator(".replace-bots");
    await expect(people).toContainText("Remplacer un absent ou un bot");
    await expect(people.locator("li[data-absent]")).toHaveCount(2);
    await expect(
      alice.getByRole("button", { name: "Copier l’invitation" }),
    ).toBeVisible();
    await alice.keyboard.press("Escape");

    // Léa arrives: the leader is told, and Léa sees which places are free.
    const waiting = {
      id: LEA,
      name: "Léa",
      approved: true,
      online: true,
      wants: null,
    };
    table.lobby({ waiting: [waiting] });
    await expect(alice.locator(".seat-requests")).toContainText(
      "Léa attend une place.",
    );
    const newcomer = await table.enter(lea, "Léa", { seat: null, member: LEA });
    await expect(
      lea.getByRole("heading", { name: "Prenez une place" }),
    ).toBeVisible();
    await lea
      .getByRole("button", { name: /^Demander la place de Bo .*Absent$/ })
      .click();
    await expect
      .poll(() => newcomer.ops("claim-seat"))
      .toEqual([{ type: "claim-seat", seat: 1 }]);
    table.lobby({ waiting: [{ ...waiting, wants: 1 }] });

    // Bo comes back while the leader reads the question, and keeps the place.
    const accept = alice.getByRole("button", {
      name: "Accepter que Léa remplace Bo",
    });
    const question = alice.locator(".seat-question");
    await accept.click();
    await expect(question.getByRole("heading")).toHaveText(
      "Donner la place de Bo à Léa ?",
    );
    await expect(question).toContainText("Zoé jouait sur le même écran");
    await expect(
      question.getByRole("button", { name: "Garder Bo" }),
    ).toBeFocused();
    // As from the room: their return and the end of the request are one message.
    table.bo({}, { waiting: [waiting] });
    await expect(question.getByRole("heading")).toHaveText("Bo est de retour.");
    await question.getByRole("button", { name: "Fermer" }).click();
    await expect(question).toHaveCount(0);
    await expect(lea.locator(".take-seat")).toContainText(
      "Bo est de retour et garde sa place.",
    );
    expect(leader.ops("replace-bot")).toEqual([]);

    // Gone again: this time the leader confirms.
    table.bo({ absent: true, missed: 2 });
    table.lobby({ waiting: [{ ...waiting, wants: 1 }] });
    await accept.click();
    await question.getByRole("button", { name: "Donner la place" }).click();
    await expect
      .poll(() => leader.ops("replace-bot"))
      .toEqual([{ type: "replace-bot", member: LEA, seat: 1 }]);

    // The former player learns who plays there now, and can come back.
    former.close(SEAT_GIVEN_CODE, "Léa");
    const given = bo.locator(".seat-question");
    await expect(given.getByRole("heading")).toHaveText(
      "Léa joue maintenant à votre place.",
    );
    await bo.keyboard.press("Escape");
    await expect(given).toBeVisible();
    const rejoined = bo.waitForRequest(`**/api/rooms/${CODE}/join`);
    await given.getByRole("button", { name: "Revenir dans la salle" }).click();
    expect((await rejoined).postDataJSON()).toMatchObject({ name: "Bo" });
    await expect(given).toHaveCount(0);

    // The role moves on when the leader is the one who left.
    table.lobby({ hostSeat: 1, waiting: [] });
    await expect(alice.locator(".match-alerts")).toContainText(
      "Bo mène maintenant la salle.",
    );
    await expect(replace).toHaveCount(0);
  } finally {
    await bo.context().close();
    await lea.context().close();
  }
  expect(errors).toEqual([]);
});

test("the room only asks who is there while a place can still be lost", async ({
  page: bo,
}) => {
  const table = room();
  const device = await table.enter(bo, "Bo", { seat: 1, member: null });
  const banner = bo.locator(".still-here");
  table.bo({ missed: 1 });
  await expect(banner).toBeVisible();

  // Zoé still plays on Bo's computer, so there is a place left to keep.
  table.bankrupt(1);
  await expect(bo.locator(".player-card.bankrupt")).toHaveCount(1);
  await expectPiece(bo, 1, "grey");
  await expect(banner).toBeVisible();
  table.bankrupt(1, 2);
  await expect(banner).toHaveCount(0);

  // Nothing covers the results, and a key still tells the room.
  table.bankrupt();
  await expect(banner).toBeVisible();
  table.match({
    status: "finished",
    pending: null,
    result: {
      winner: 0,
      kind: "time-limit",
      standings: SEATS.slice(0, 4).map((seat) => ({ seat, netWorth: 0 })),
    },
  });
  await expect(bo.locator("#winner-heading")).toContainText("Alice");
  await expect(banner).toHaveCount(0);
  await bo.keyboard.press("Shift");
  await expect.poll(() => device.count("here")).toBe(1);
});

test("the question to a player who may be gone covers nothing at a full table", async ({
  page,
}) => {
  const deadline = Date.now() + 60_000;
  let players: PublicState["players"] = [];
  const table = await tableOfEight(page, (state) => {
    players = state.players;
    return {
      ...state,
      activeSeat: 1,
      pending: { kind: "roll", seat: 1, deadline },
    };
  });
  const lobby = lobbyOf(players, "playing");
  const doubt = (missed?: number) =>
    table.message({
      type: "lobby",
      lobby: {
        ...lobby,
        seats: lobby.seats.map((entry) =>
          entry.seat === 0 ? { ...entry, missed } : entry,
        ),
      },
    });
  const boxes = (selector: string) =>
    page.locator(selector).evaluateAll((elements) =>
      elements.map((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return { left, right, top, bottom };
      }),
    );
  const expectApart = async (selector: string) => {
    const [question] = await boxes(selector);
    for (const part of await boxes(
      ".player-medallion, .player-name, .player-cash, .player-tags, .roll-button, .game-tools button",
    ))
      expect(
        question.right <= part.left ||
          part.right <= question.left ||
          question.bottom <= part.top ||
          part.bottom <= question.top,
      ).toBe(true);
    expect(question.bottom).toBeLessThanOrEqual(
      page.viewportSize()?.height ?? 0,
    );
  };
  const sizes = [...DESKTOP_SIZES.slice(0, 3), { width: 1536, height: 730 }];
  const question = page.locator(".still-here");
  doubt(1);
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expect(question).toContainText("Êtes-vous toujours là ?");
    await expectClearOfBoard(page, question, players);
    await expectApart(".still-here");
  }
  // On your own turn the roll button has that place: a tag asks from the bar.
  table.events([
    { type: "TurnAdvanced", activeSeat: 0, round: 1, roundSeatsRemaining: [] },
    { type: "DecisionOpened", pending: { kind: "roll", seat: 0, deadline } },
  ]);
  const tag = page.locator(".still-here-tag");
  await expect(page.locator(".roll-button")).toBeVisible();
  await expect(question).toHaveCount(0);
  for (const size of sizes) {
    await page.setViewportSize(size);
    await expect(tag).toHaveText("Êtes-vous toujours là ?");
    await expectClearOfBoard(page, tag, players);
    await expectApart(".still-here-tag");
    // It hangs from the bar: no sky between the two.
    const [[bar], [hung]] = [
      await boxes(".scoreboard"),
      await boxes(".still-here-tag"),
    ];
    expect(hung.top).toBeLessThan(bar.bottom);
  }
  doubt();
  await expect(tag).toHaveCount(0);
});

for (const kind of ["sell", "travel"] as const) {
  test(`the question to a player who may be gone hides nothing to ${kind}`, async ({
    page,
  }) => {
    let state: PublicState | undefined;
    const table = await tableOfEight(page, (base) => {
      const selling = kind === "sell";
      const owned = base.properties.map((property) => property.tile);
      state = {
        ...base,
        properties: base.properties.map((property) => ({
          ...property,
          owner: selling ? 0 : null,
        })),
        players: base.players.map((player) =>
          player.seat !== 0
            ? player
            : {
                ...player,
                cash: selling ? -640_000 : player.cash,
                position: selling ? 21 : 24,
                travelPending: !selling,
                properties: selling ? owned : [],
              },
        ),
        pending: {
          ...(selling
            ? { kind: "sell" as const, creditor: 1 as const }
            : { kind: "travel" as const, fee: 50_000 }),
          seat: 0,
          deadline: Date.now() + 60_000,
          targets: owned,
        },
      };
      return state;
    });
    if (!state) throw new Error("Expected the table's state");
    const { players, pending } = state;
    const targets = pending && "targets" in pending ? pending.targets : [];
    expect(targets).not.toHaveLength(0);
    const lobby = lobbyOf(players, "playing");
    table.message({
      type: "lobby",
      lobby: {
        ...lobby,
        seats: lobby.seats.map((entry) =>
          entry.seat === 0 ? { ...entry, missed: 1 } : entry,
        ),
      },
    });
    const tag = page.locator(".still-here-tag");
    for (const size of [
      ...DESKTOP_SIZES.slice(0, 3),
      { width: 1536, height: 730 },
      { width: 1366, height: 650 },
    ]) {
      await page.setViewportSize(size);
      await expect(tag).toHaveText("Êtes-vous toujours là ?");
      await expect(async () => {
        await expectClearOfBoard(page, tag, players, targets);
        const covered = await tag.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return [
            ...document.querySelectorAll(
              ".sale-tile-quote, .strip-ribbon, .strip-piece, .tray-timer, .scoreboard, .player-card",
            ),
          ]
            .filter((piece) => {
              const other = piece.getBoundingClientRect();
              return (
                box.left < other.right &&
                other.left < box.right &&
                box.top < other.bottom &&
                other.top < box.bottom
              );
            })
            .map((piece) => piece.className);
        });
        expect(covered).toEqual([]);
      }).toPass({ timeout: 10_000 });
    }
  });
}
