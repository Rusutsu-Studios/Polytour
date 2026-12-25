import {
  expect,
  type Locator,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import { LOT_TOP, tilePoint } from "../src/client/scene/board-layout.js";
import { DECISION_TIMING, ruleEconomy } from "../src/shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  economyRule,
  type GameEvent,
  type PublicState,
  type SeatInfo,
  toPublic,
} from "../src/shared/engine/index.js";
import {
  PROTOCOL_VERSION,
  RoomConfigSchema,
  type ServerMessage,
} from "../src/shared/protocol/index.js";
import { boardScreenPoint, clickBoardSpace } from "./board-interactions.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { expectAtRest } from "./rest.js";
import { test } from "./test.js";

test.use({ lowGraphics: true });

for (const entry of ["play", "join", "invitation"] as const) {
  test(`${entry} keeps loading inline without a popup before or after the response`, async ({
    page,
  }) => {
    let requests = 0;
    let respond: () => void = () => {};
    const response = new Promise<void>((resolve) => {
      respond = resolve;
    });
    await page.route("**/api/rooms**", async (route) => {
      requests += 1;
      await response;
      await route.fulfill({
        status: 503,
        json: { error: "room-service-unavailable" },
      });
    });
    await page.goto(entry === "invitation" ? "/?room=ABCD23" : "/");
    await page.getByLabel("Votre nom de joueur").fill("Loading fixture");
    if (entry === "join")
      await page.getByLabel("Vous avez un code ?").fill("ABCD23");
    const button = page.locator(
      entry === "join" ? ".join-form .button.ink" : ".welcome-play",
    );
    try {
      await button.click();
      await expect.poll(() => requests).toBe(1);
      await expect(button).toBeDisabled();
      await button.hover();
      await button.focus();
      await expect(page.getByRole("tooltip")).not.toBeVisible();
      await page.screenshot({
        path: `.local/verification/loading-${entry}.png`,
      });
      await button.press("Enter");
      expect(requests).toBe(1);
    } finally {
      respond();
    }
    await expect(page.getByRole("alert")).toContainText("HTTP 503");
    await expect(button).toBeEnabled();
    await expect(page.getByRole("tooltip")).not.toBeVisible();
  });
}

async function decisionRoom(
  page: Page,
  cash = 2_000_000,
  setup?: (state: PublicState) => PublicState,
  names = ["Camille", "Atlas"],
) {
  const now = Date.now();
  const base = toPublic(
    createGame(
      { ...DEFAULT_GAME_CONFIG, decisionSeconds: 60, festivalCount: 0 },
      names.map(
        (name, seat): SeatInfo => ({
          playerId: `ui-test-${seat}`,
          name,
          control: seat === 0 ? "human" : "bot",
        }),
      ),
      35,
      { now },
    ).state,
  );
  const initial: PublicState = {
    ...base,
    activeSeat: 0,
    players: base.players.map((player) =>
      player.seat === 0 ? { ...player, cash, position: 1, laps: 0 } : player,
    ),
    pending: {
      kind: "buy",
      seat: 0,
      tile: 1,
      maxLevel: 2,
      deadline: now + 60_000,
    },
  };
  const snapshot = setup?.(initial) ?? initial;
  let socket: WebSocketRoute | undefined;
  let seq = 0;
  const intents: string[] = [];
  await page.route("**/api/rooms", (route) =>
    route.fulfill({
      status: 201,
      json: {
        roomCode: "ABCD35",
        seat: 0,
        token: "ui-test-capability-not-real",
      },
    }),
  );
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      if (String(raw).startsWith("{")) {
        const message = JSON.parse(String(raw)) as { type: string };
        if (message.type === "intent") intents.push(String(raw));
        if (message.type === "sync")
          ws.send(
            JSON.stringify({
              type: "welcome",
              protocolVersion: PROTOCOL_VERSION,
              you: { seat: 0, member: null },
              seq,
              snapshot,
              randomness: null,
              lobby: {
                roomCode: "ABCD35",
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
                seats: ([0, 1, 2, 3] as const).map((seat) => ({
                  seat,
                  name:
                    snapshot.players.find((player) => player.seat === seat)
                      ?.name ?? "",
                  control:
                    snapshot.players.find((player) => player.seat === seat)
                      ?.control ?? null,
                  controller: null,
                  online: true,
                  pawn: null,
                })),
              },
            } satisfies ServerMessage),
          );
      }
    });
  });
  await page.goto("/");
  await page.getByLabel(/Votre nom de joueur|Player name/).fill(names[0]);
  await page.getByRole("button", { name: /^(Jouer|Play)$/ }).click();
  await expect(page.locator(".decision-popup[open]")).toBeVisible();
  return {
    intents,
    send(events: GameEvent[]) {
      if (!socket) throw new Error("Expected fixture socket");
      const fromSeq = seq + 1;
      seq += events.length;
      socket.send(
        JSON.stringify({ type: "events", fromSeq, toSeq: seq, events }),
      );
    },
    /** Answers the last intent, after the events it caused. */
    acknowledge() {
      const last = intents.at(-1);
      if (!socket || !last) throw new Error("Expected an intent to answer");
      const { id } = JSON.parse(last) as { id: string };
      socket.send(JSON.stringify({ type: "ack", id }));
    },
  };
}

/**
 * Moves a stopped clock until the board has played what comes before `moment`.
 * One frame per step: drawing them all takes minutes at 4K.
 */
async function playUntil(page: Page, moment: Locator) {
  await expect
    .poll(
      async () => {
        await page.clock.fastForward(100);
        return moment.isVisible();
      },
      { intervals: [50], timeout: 30_000 },
    )
    .toBe(true);
}

for (const locale of ["fr", "en"] as const) {
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    test(`held cards use current art and fit every HUD in ${locale} at ${size.width}x${size.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.addInitScript((language) => {
        localStorage.setItem("polytour.locale", language);
      }, locale);
      const missingImages: string[] = [];
      page.on("response", (response) => {
        if (response.url().includes("/cards/") && response.status() >= 400)
          missingImages.push(response.url());
      });
      await decisionRoom(
        page,
        2_000_000,
        (state) => ({
          ...state,
          players: state.players.map((player) => ({
            ...player,
            heldCards: ["Guardian Angel", "Coupon", "Escape"],
          })),
          properties: state.properties.map((property) =>
            property.tile === 1
              ? { ...property, owner: 0, level: 0 }
              : property,
          ),
        }),
        ["Camille", "Atlas", "Noémie", "Bo"],
      );
      // The tray opens beside the bottom corners and hides none of their cards.
      await expect(page.locator(".decision-popup[open]")).toBeVisible();
      await expect
        .poll(() =>
          page.evaluate(() => {
            const boxes = (selector: string) =>
              [...document.querySelectorAll(selector)]
                .map((element) => element.getBoundingClientRect())
                .filter((box) => box.width > 0);
            const trays = boxes(
              ".decision-popup-inner, .decision-popup .tray-piece",
            );
            return boxes(
              ".player-medallion, .player-name, .player-cash, .player-turn, .player-tags > *, .held-mini",
            ).filter((piece) =>
              trays.some(
                (tray) =>
                  piece.right > tray.left &&
                  tray.right > piece.left &&
                  piece.bottom > tray.top &&
                  tray.bottom > piece.top,
              ),
            ).length;
          }),
        )
        .toBe(0);
      await expect(page.locator(".held-mini")).toHaveCount(12);
      await page.keyboard.press("Escape");
      await expect(page.locator("main")).toHaveAttribute(
        "data-reduced-motion",
        "false",
      );
      await expect(page.locator(".held-mini")).toHaveCount(12);
      await expect(page.locator(".player-held-cards")).toHaveText([
        "×3",
        "×3",
        "×3",
        "×3",
      ]);
      const titles =
        locale === "fr"
          ? ["Ange gardien", "Bon de réduction", "Carte d’évasion"]
          : ["Guardian angel", "Rent coupon", "Escape card"];
      for (const hud of await page.locator(".player-card").all()) {
        for (const [index, chip] of (
          await hud.locator(".held-mini").all()
        ).entries()) {
          await chip.focus();
          const preview = page.getByRole("tooltip");
          await expect(preview).toBeVisible();
          await expect(preview.locator("strong")).toHaveText(titles[index]);
          await expect(preview.locator("svg")).toBeVisible();
          await expect(preview.locator("img")).toHaveCount(0);
          await expectAtRest(preview);
          const bounds = await preview.boundingBox();
          expect(bounds).not.toBeNull();
          if (!bounds) throw new Error("Expected held-card preview bounds");
          expect(bounds.x).toBeGreaterThanOrEqual(0);
          expect(bounds.y).toBeGreaterThanOrEqual(0);
          expect(bounds.x + bounds.width).toBeLessThanOrEqual(size.width);
          expect(bounds.y + bounds.height).toBeLessThanOrEqual(size.height);
          await chip.press("Escape");
          await expect(preview).not.toBeVisible();
          await expect(chip).toBeFocused();
        }
      }
      const top = page.locator(
        '.player-card[data-seat="1"] .held-mini[data-card="Escape"]',
      );
      await top.hover();
      await expect(page.getByRole("tooltip")).toBeVisible();
      await page.screenshot({
        path: `.local/verification/held-cards-${locale}-${size.width}.png`,
      });
      expect(missingImages).toEqual([]);
    });
  }
}

function islandDecision(state: PublicState): PublicState {
  return {
    ...state,
    players: state.players.map((player) =>
      player.seat === 0 ? { ...player, position: 8, onIsland: true } : player,
    ),
    pending: {
      kind: "island",
      seat: 0,
      fee: ruleEconomy(economyRule(state.config)).islandReleaseFee,
      deadline: Date.now() + 60_000,
    },
  };
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`Island title, art and unavailable escape card at ${size.width}×${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const room = await decisionRoom(page, 2_000_000, islandDecision);
    const dialog = page.locator('.decision-popup[data-kind="island"][open]');
    await expect(
      dialog.getByText("Quitter l’île", { exact: true }),
    ).toHaveCount(1);
    await expect(dialog.getByRole("heading")).toHaveCount(1);
    await expect(dialog.locator("img.decision-island-art")).toBeVisible();
    await expect(dialog.locator(".city-art")).toHaveCount(0);
    await expect(dialog.locator("#decision-description")).toContainText(
      "utilisez votre carte d’évasion ou payez 200 k",
    );
    await expect(dialog.locator("#decision-description")).toContainText(
      "3 lancers ratés supplémentaires",
    );
    const escapeButton = dialog.getByRole("button", {
      name: "Utiliser la carte d’évasion",
      exact: true,
    });
    await expect(escapeButton).toBeDisabled();
    await escapeButton.hover();
    await expect(page.getByRole("tooltip")).toContainText(
      "Vous n’avez pas de carte d’évasion",
    );
    await page.mouse.move(0, 0);
    await dialog.getByRole("heading").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(escapeButton).toBeFocused();
    await expect(page.getByRole("tooltip")).toContainText(
      "Obtenez-la sur une case Surprise",
    );
    await escapeButton.press("Enter");
    expect(room.intents).toEqual([]);
    const bounds = await dialog.boundingBox();
    expect(bounds?.y).toBeGreaterThanOrEqual(0);
    expect((bounds?.y ?? 0) + (bounds?.height ?? 0)).toBeLessThanOrEqual(
      size.height,
    );
    await page.screenshot({
      path: `.local/verification/island-escape-${size.width}.png`,
    });
  });
}

for (const scenario of [
  {
    locale: "en",
    economy: "reference",
    escapeCard: true,
    failures: 3,
    fee: "200 k",
  },
  {
    locale: "fr",
    economy: "prototype",
    escapeCard: false,
    failures: 2,
    fee: "100 k",
  },
] as const) {
  test(`Island remaining rolls and description respect ${scenario.economy} rules in ${scenario.locale}`, async ({
    page,
  }) => {
    await page.addInitScript(
      (locale) => localStorage.setItem("polytour.locale", locale),
      scenario.locale,
    );
    const room = await decisionRoom(page, 2_000_000, (state) =>
      islandDecision({
        ...state,
        config: {
          ...state.config,
          economyRule: scenario.economy,
          escapeCard: scenario.escapeCard,
        },
      }),
    );
    const dialog = page.locator('.decision-popup[data-kind="island"][open]');
    const description = dialog.locator("#decision-description");
    const choices = dialog.locator(".decision-other-choices");
    await expect(choices.getByRole("button")).toHaveCount(3);
    await expect(
      choices.getByRole("button", {
        name:
          scenario.locale === "en"
            ? "Use the escape card"
            : "Utiliser la carte d’évasion",
        exact: true,
      }),
    ).toBeDisabled();
    await expect(description).toContainText(scenario.fee);
    for (let failed = 0; failed < scenario.failures; failed++) {
      if (failed > 0)
        room.send([
          { type: "IslandEscapeFailed", seat: 0, islandTurns: failed },
        ]);
      const remaining = scenario.failures - failed;
      await expect(description).toContainText(
        scenario.locale === "en"
          ? `${remaining} more failed roll${remaining === 1 ? "" : "s"}`
          : `${remaining} lancer${remaining === 1 ? "" : "s"} raté${remaining === 1 ? "" : "s"} supplémentaire${remaining === 1 ? "" : "s"}`,
      );
    }
    await page.keyboard.press("Escape");
    await clickBoardSpace(page, 8);
    const card = page.locator(".city-card .space-card");
    await expect(card).toContainText(scenario.fee);
    if (scenario.escapeCard) {
      await expect(card).toContainText("Escape card");
      await expect(card).toContainText("3 failed rolls");
    } else {
      await expect(card).not.toContainText("Carte d’évasion");
      await expect(card).toContainText("2 lancers ratés");
    }
  });
}

test("special spaces show a picture and their figures", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.setItem("polytour.locale", "en"));
  await decisionRoom(page, 2_000_000, (state) => ({
    ...state,
    championshipHost: { tile: 1, multiplier: 3 },
  }));
  await page.keyboard.press("Escape");
  const card = page.locator(".city-card");
  for (const [tile, figures] of [
    [0, ["+400 k", "+600 k", "Roll again"]],
    [16, ["50 k", "Free", "Now:"]],
    [20, ["good cards", "bad cards"]],
    [24, ["50 k", "Free"]],
    [30, ["10%", "For you right now:"]],
  ] as const) {
    await clickBoardSpace(page, tile);
    await expect(card).toHaveAttribute("data-space", `${tile}`);
    for (const figure of figures) await expect(card).toContainText(figure);
    if (tile === 16)
      await expect(card.locator('[aria-current="step"]')).toHaveText("×3");
    const picture = card.locator("img.space-art");
    if (tile === 20)
      await expect(card.locator(".space-fan svg")).toHaveCount(3);
    else
      await expect
        .poll(() =>
          picture.evaluate((image: HTMLImageElement) => image.naturalWidth),
        )
        .toBeGreaterThan(0);
    // Nothing is cut off or needs scrolling at the smallest desktop size.
    expect(
      await card
        .locator(".city-sheet")
        .evaluate((node) => node.scrollHeight - node.clientHeight),
    ).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(card).toHaveCount(0);
  }
});

test("news over the board lets a click reach the space under it", async ({
  page,
}) => {
  const room = await decisionRoom(page);
  await page.keyboard.press("Escape");
  room.send([
    { type: "ChampionshipChanged", host: { tile: 1, multiplier: 2 } },
  ]);
  const news = page.locator(".match-news");
  await expect(news).toBeVisible();
  const [along, across] = tilePoint(17, 0, -0.35);
  const { x, y } = await boardScreenPoint(page, {
    x: along,
    y: LOT_TOP + 0.003,
    z: across,
  });
  // Read at once, before the news leaves: what stands over the space, and
  // what a click there reaches.
  expect(
    await news.evaluate(
      (element, point) => {
        const box = element.getBoundingClientRect();
        return {
          covered:
            point.x > box.left &&
            point.x < box.right &&
            point.y > box.top &&
            point.y < box.bottom,
          reached: document.elementFromPoint(point.x, point.y)?.tagName,
        };
      },
      { x, y },
    ),
  ).toEqual({ covered: true, reached: "CANVAS" });
  await page.mouse.click(x, y);
  await expect(page.locator(".city-card")).toHaveAttribute("data-space", "17");
});

for (const size of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`a shield says how long it lasts, and a card without a target pays, at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    // Every bonus at once makes the tallest card a city can have.
    const room = await decisionRoom(page, 2_000_000, (state) => ({
      ...state,
      festivalTiles: [3],
      championshipHost: { tile: 3, multiplier: 2 },
      players: state.players.map((player) =>
        player.seat === 1
          ? { ...player, laps: 1, position: 28, properties: [1, 2, 3, 4] }
          : { ...player, position: 5 },
      ),
      properties: state.properties.map((property) =>
        property.tile <= 4
          ? { ...property, owner: 1, level: property.tile === 4 ? 0 : 2 }
          : property,
      ),
      pending: {
        kind: "buy",
        seat: 0,
        tile: 5,
        maxLevel: 2,
        deadline: Date.now() + 60_000,
      },
    }));
    await page.keyboard.press("Escape");
    const card = page.locator(".city-card");
    const shield = card.getByText("Bouclier : ni attaque ni rachat");
    const inspect = async (tile: number) => {
      await clickBoardSpace(page, tile);
      await expect(card).toHaveAttribute("data-space", `${tile}`);
    };
    const close = async () => {
      await page.keyboard.press("Escape");
      await expect(card).toHaveCount(0);
    };
    await inspect(3);
    await expect(shield).toHaveCount(0);
    await expect(card).not.toContainText("Impossible");
    await close();
    room.send([
      { type: "ShieldRaised", seat: 1, tile: 3, untilLap: 4 },
      { type: "ShieldRaised", seat: 1, tile: 4, untilLap: 2 },
    ]);
    for (const [tile, left] of [
      [3, "encore 3 tours"],
      [4, "encore 1 tour"],
    ] as const) {
      await expect(async () => {
        await inspect(tile);
        await expect(shield).toBeVisible({ timeout: 1000 });
      }).toPass();
      await expect(card).toContainText(left);
      // Nothing is cut off or needs scrolling.
      expect(
        await card
          .locator(".city-sheet")
          .evaluate((node) => node.scrollHeight - node.clientHeight),
      ).toBeLessThanOrEqual(0);
      if (tile === 3)
        await expect(card.locator(".city-card-foot")).toContainText(
          "Impossible",
        );
      await page.screenshot({
        path: `.local/verification/shield-${tile}-${size.width}.png`,
      });
      await close();
    }
    await page.screenshot({
      path: `.local/verification/shield-board-${size.width}.png`,
    });

    room.send([
      { type: "CardDrawn", seat: 0, card: "Contractor", kept: false },
      {
        type: "MoneyTransferred",
        from: null,
        to: 0,
        amount: 100_000,
        reason: "Unusable card",
      },
    ]);
    await expect(page.locator("#chance-title")).toHaveText("Coup de pouce");
    await expect(page.locator("#chance-description")).toHaveText(
      "Aucune cible : la banque vous verse 100 k.",
    );
    await page.screenshot({
      path: `.local/verification/card-unusable-${size.width}.png`,
    });
    await page.keyboard.press("Escape");
    await expect(page.locator(".player-card[data-seat='0']")).toContainText(
      "2,1 M",
    );
  });
}

test("a drawn escape card explains its use and becomes available on the Island", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("polytour.locale", "en"));
  const room = await decisionRoom(page);
  room.send([
    { type: "CardDrawn", seat: 0, card: "Escape", kept: true },
    { type: "SentToIsland", seat: 0, reason: "card" },
    {
      type: "DecisionOpened",
      pending: {
        kind: "island",
        seat: 0,
        fee: 100_000,
        deadline: Date.now() + 60_000,
      },
    },
  ]);
  await expect(page.locator("#chance-title")).toHaveText("Escape card");
  await expect(page.locator("#chance-description")).toContainText(
    "Keep it: leave the Island for free.",
  );
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  const dialog = page.locator('.decision-popup[data-kind="island"][open]');
  await expect(dialog.getByRole("heading")).toHaveText("Leave the Island");
  const escapeButton = dialog
    .getByRole("group", { name: "Choose how to leave the Island" })
    .getByRole("button", {
      name: "Use the escape card",
      exact: true,
    });
  await expect(escapeButton).toBeEnabled();
  await escapeButton.click();
  await expect(escapeButton).toHaveAttribute("aria-pressed", "true");
  const confirm = dialog.locator(".decision-confirm");
  await expect(confirm).toHaveText("Use the escape card");
  await confirm.click();
  expect(room.intents).toHaveLength(1);
  expect(JSON.parse(room.intents[0]).action).toEqual({ type: "UseEscapeCard" });
});

for (const size of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`disabled explanations and minimized decision at ${size.width}×${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const room = await decisionRoom(page);
    const hotel = page
      .locator('.construction-choice[data-locked="true"]')
      .last();
    await expect(hotel).toBeDisabled();
    await hotel.hover();
    const hint = page.getByRole("tooltip");
    await expect(hint).toBeVisible();
    await expect(hint).toContainText("3 maisons, un tour complet");
    const box = await hint.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(size.height);
    await page.screenshot({
      path: `.local/verification/disabled-hint-${size.width}.png`,
    });
    await hotel.focus();
    await hotel.press("Enter");
    expect(room.intents).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(hint).not.toBeVisible();
    await expect(page.locator(".decision-popup[open]")).toBeVisible();
    await page.locator(".construction-choice").nth(3).focus();
    await expect(hint).toContainText(
      "3 maisons après votre premier tour complet",
    );
    const twoHouses = page.locator(".construction-choice").nth(2);
    await twoHouses.click();
    await page
      .getByRole("button", { name: "Réduire le choix", exact: true })
      .click();
    const dock = page.getByRole("button", { name: /Reprendre le choix/ });
    await expect(dock).toBeFocused();
    await expect(page.locator(".decision-popup[open]")).toHaveCount(0);
    await expect(dock).toContainText(/\d+s/);
    await page.screenshot({
      path: `.local/verification/minimized-decision-${size.width}.png`,
    });
    expect(room.intents).toEqual([]);
    await dock.press("Enter");
    await expect(twoHouses).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#decision-heading")).toBeFocused();
    await page.keyboard.press("Escape");
    await clickBoardSpace(page, 1);
    await expect(page.locator(".city-card-dialog[open]")).toBeVisible();
    await page.keyboard.press("Escape");
    await clickBoardSpace(page, 4);
    await expect(
      page.locator(".city-card-dialog[open] .city-card-note"),
    ).toContainText("ni festival");
    await expect(
      page.locator(".city-card-dialog[open] .rent-effects"),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("cash shortages have their own explanation", async ({ page }) => {
  await decisionRoom(page, 60_000);
  const house = page.locator(".construction-choice").nth(1);
  await house.focus();
  await expect(page.getByRole("tooltip")).toContainText("Pas assez d’argent");
  await expect(house).toBeDisabled();
});

/** The player stands on their own one-house city after a first full lap. */
function buildDecision(state: PublicState): PublicState {
  return {
    ...state,
    players: state.players.map((player) =>
      player.seat === 0 ? { ...player, laps: 1 } : player,
    ),
    properties: state.properties.map((property) =>
      property.tile === 1 ? { ...property, owner: 0, level: 1 } : property,
    ),
    pending: {
      kind: "build",
      seat: 0,
      tile: 1,
      maxLevel: 3,
      deadline: Date.now() + 60_000,
    },
  };
}

for (const size of DESKTOP_SIZES.slice(0, 3)) {
  test(`a building beyond the player's cash says so at ${size.width}×${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const room = await decisionRoom(page, 30_000, buildDecision);
    const dialog = page.locator('.decision-popup[data-kind="build"][open]');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator(".decision-popup-ribbon")).toHaveText(
      "Travaux hors budget",
    );
    const reason = "Pas assez d’argent pour construire : il vous manque 20 k.";
    await expect(dialog.locator(".decision-shortfall")).toHaveText(reason);
    // The reason is announced with the city when the card takes the focus.
    await expect(dialog).toHaveAccessibleDescription(reason);
    await expect(dialog.locator("#decision-heading")).toBeFocused();
    await expect(dialog.locator(".decision-preview-name")).toHaveText(
      "Prochain niveau : 2 maisons",
    );
    await expect(dialog.locator(".decision-ledger dt")).toHaveText([
      "Coût des travaux",
      "Votre argent",
      "Il vous manque",
    ]);
    await expect(dialog.locator(".decision-ledger dd")).toHaveText([
      "50 k",
      "30 k",
      "20 k",
    ]);
    // Every level stays visible and locked; none of them can be confirmed.
    await expect(dialog.locator(".construction-choice")).toHaveCount(3);
    await expect(
      dialog.locator('.construction-choice[data-locked="true"]'),
    ).toHaveCount(3);
    // The Hotel is this city's own building, drawn from its 3D model over the
    // ground of its space and its shadow.
    const lot = dialog
      .locator(".construction-choice")
      .last()
      .locator("svg image");
    await expect(lot).toHaveCount(3);
    await expect(lot.last()).toHaveAttribute("href", /^data:image\//);
    await dialog.locator(".construction-choice").first().focus();
    await page.keyboard.press("Enter");
    const hint = page.getByRole("tooltip");
    await expect(hint).toContainText("Pas assez d’argent");
    await page.keyboard.press("Escape");
    await expect(hint).not.toBeVisible();
    expect(room.intents).toEqual([]);
    const buttons = dialog.locator(".decision-confirmation button");
    await expect(buttons).toHaveCount(1);
    const pass = dialog.getByRole("button", { name: "Passer", exact: true });
    await expect(pass).toBeEnabled();
    await expect(pass).toHaveClass(/primary/);
    for (const part of [dialog, dialog.locator(".decision-popup-ribbon")]) {
      const box = await part.boundingBox();
      expect(box?.x).toBeGreaterThanOrEqual(0);
      expect(box?.y).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(size.width);
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(
        size.height,
      );
    }
    // Everything fits without scrolling inside the card.
    expect(
      await dialog
        .locator(".decision-popup-inner")
        .evaluate((element) => element.scrollHeight - element.clientHeight),
    ).toBeLessThanOrEqual(0);
    await expect(pass).toBeInViewport({ ratio: 1 });

    await page.keyboard.press("Escape");
    const dock = page.getByRole("button", { name: /Reprendre le choix/ });
    await expect(dock).toBeFocused();
    await expect(dock).toContainText("Travaux hors budget");
    await dock.press("Enter");
    await expect(dialog.locator("#decision-heading")).toBeFocused();
    await page.screenshot({
      path: `.local/verification/build-shortfall-${size.width}.png`,
    });

    await pass.click();
    expect(room.intents).toHaveLength(1);
    expect(JSON.parse(room.intents[0]).action).toEqual({ type: "Decline" });
  });
}

test("an affordable building level keeps the usual card", async ({ page }) => {
  const room = await decisionRoom(page, 50_000, buildDecision);
  const dialog = page.locator('.decision-popup[data-kind="build"][open]');
  await expect(dialog.locator(".decision-popup-ribbon")).toHaveText(
    "Construire",
  );
  await expect(dialog.locator(".decision-shortfall")).toHaveCount(0);
  await expect(dialog).toHaveAccessibleDescription("");
  await expect(dialog.locator(".decision-preview-name")).toHaveText(
    "2 maisons",
  );
  // The answer below carries the price.
  await expect(dialog.locator(".decision-ledger dt")).toHaveText([
    "Nouveau loyer",
    "Rachat par un adversaire",
    "Argent restant",
  ]);
  await expect(
    dialog.locator('.construction-choice[data-locked="true"]'),
  ).toHaveCount(2);
  await expect(dialog.locator(".decision-confirmation button")).toHaveText([
    "Passer",
    "Construire · 50 k",
  ]);
  await page.screenshot({ path: ".local/verification/build-affordable.png" });
  await dialog.locator(".decision-confirm").click();
  expect(room.intents).toHaveLength(1);
  expect(JSON.parse(room.intents[0]).action).toEqual({
    type: "Build",
    level: 2,
  });
});

test("someone watching a building out of budget sees whose turn it is", async ({
  page,
}) => {
  const room = await decisionRoom(page, 30_000, (state) => ({
    ...buildDecision(state),
    players: state.players.map((player) => ({
      ...player,
      cash: 30_000,
      laps: 1,
    })),
  }));
  room.send([
    { type: "DecisionClosed" },
    { type: "PropertyBought", seat: 1, tile: 9, level: 1, amount: 0 },
    {
      type: "TurnAdvanced",
      activeSeat: 1,
      round: 1,
      roundSeatsRemaining: [1],
    },
    {
      type: "DecisionOpened",
      pending: {
        kind: "build",
        seat: 1,
        tile: 9,
        maxLevel: 3,
        deadline: Date.now() + 60_000,
      },
    },
  ]);
  await expect(
    page.getByRole("status").filter({ hasText: /^Atlas joue$/ }),
  ).toHaveCount(1);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  await expect(page.locator("body")).not.toContainText("hors budget");
});

for (const size of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]) {
  test(`optional game log stays above the lower-left player at ${size.width}×${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const room = await decisionRoom(page);
    await page.keyboard.press("Escape");
    const trigger = page.getByRole("button", {
      name: "Carnet de voyage",
      exact: true,
    });
    const journal = page.locator(".tool-drawer--journal");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(journal).toHaveCount(0);
    await expect(page.locator(".match-caption")).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: /Explorer le plateau|Explore the board|Rechercher|Search/,
      }),
    ).toHaveCount(0);

    await trigger.focus();
    await trigger.press("Enter");
    await expect(journal).toBeVisible();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const close = journal.getByRole("button", {
      name: "Fermer les outils",
      exact: true,
    });
    await expect(close).toBeFocused();
    await expect(journal).toContainText("Lancez les dés pour commencer.");

    room.send(
      Array.from({ length: 45 }, (_, index) => ({
        type: "MoneyTransferred" as const,
        from: null,
        to: 0 as const,
        amount: (index + 1) * 1000,
        reason: "Fixture",
      })),
    );
    const rows = journal.locator("li");
    await expect(rows).toHaveCount(40);
    await expect(rows.first()).toHaveText("La banque verse 45 k à Camille");
    await expect(rows.last()).toHaveText("La banque verse 6 k à Camille");
    const box = await journal.boundingBox();
    const player = await page
      .locator('.player-card[data-seat="0"]')
      .boundingBox();
    expect(box).not.toBeNull();
    expect(player).not.toBeNull();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect(box?.y).toBeGreaterThanOrEqual(0);
    expect(Math.abs((box?.x ?? 0) - (player?.x ?? 0))).toBeLessThan(3);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(size.width / 2);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(player?.y ?? 0);
    expect(box?.height).toBeLessThan(size.height / 2);
    await rows.last().scrollIntoViewIfNeeded();
    await expect(rows.last()).toBeInViewport();
    expect(
      await journal
        .locator(".journal")
        .evaluate((element) => element.scrollTop),
    ).toBeGreaterThan(0);
    room.send([
      {
        type: "MoneyTransferred",
        from: null,
        to: 0,
        amount: 46_000,
        reason: "Fixture",
      },
    ]);
    await expect(rows).toHaveCount(40);
    await expect(rows.first()).toHaveText("La banque verse 46 k à Camille");
    await rows.first().scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `.local/verification/game-log-${size.width}.png`,
    });

    await page.keyboard.press("Escape");
    await expect(journal).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.press("Space");
    await expect(journal).toBeVisible();
    await trigger.focus();
    await trigger.press("Space");
    await expect(journal).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.press("Enter");
    await close.click();
    await expect(journal).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.getByRole("button", { name: "Menu pause", exact: true }).click();
    await page.getByRole("button", { name: "Réglages", exact: true }).click();
    await page
      .locator(".pause-dialog")
      .getByLabel("Langue", { exact: true })
      .selectOption("en");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Game log", exact: true }).click();
    await expect(journal.getByRole("heading")).toHaveText("Game log");
    await expect(rows.first()).toHaveText("The bank pays 46 k to Camille");
    await journal
      .getByRole("button", { name: "Close tools", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Game log", exact: true }),
    ).toBeFocused();
  });
}

for (const locale of ["fr", "en"] as const) {
  test(`game log uses action icons, dice totals and seat colors in ${locale}`, async ({
    page,
  }) => {
    const names = ["Test", "Nova", "Nova", "<b>Nova</b> & Test"];
    const room = await decisionRoom(page, 2_000_000, undefined, names);
    await page.keyboard.press("Escape");
    if (locale === "en") {
      await page
        .getByRole("button", { name: "Menu pause", exact: true })
        .click();
      await page.getByRole("button", { name: "Réglages", exact: true }).click();
      await page
        .locator(".pause-dialog")
        .getByLabel("Langue", { exact: true })
        .selectOption("en");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      // Opening the menu asks for a pause. Left without an answer, the room is
      // refreshed after ten seconds and the log starts again from nothing.
      room.acknowledge();
    }
    await page
      .getByRole("button", {
        name: locale === "fr" ? "Carnet de voyage" : "Game log",
        exact: true,
      })
      .click();
    room.send([
      {
        type: "DiceRolled",
        seat: 0,
        dice: [4, 5],
        isDouble: false,
        purpose: "move",
      },
      {
        type: "DiceRolled",
        seat: 2,
        dice: [5, 5],
        isDouble: true,
        purpose: "move",
      },
      { type: "PropertyBought", seat: 1, tile: 1, level: 0, amount: 60_000 },
      { type: "SalaryPaid", seat: 3, amount: 400_000, cash: 2_400_000 },
      {
        type: "MoneyTransferred",
        from: null,
        to: 1,
        amount: 30_000,
        reason: "Fixture",
      },
      {
        type: "MoneyTransferred",
        from: 2,
        to: 0,
        amount: 10_000,
        reason: "Fixture",
      },
      { type: "RentPaid", seat: 2, owner: 0, tile: 1, amount: 20_000 },
    ]);
    const rows = page.locator(".tool-drawer--journal li");
    await expect(rows).toHaveCount(7);
    const ordinary = rows.filter({ hasText: "4 + 5 = 9" });
    const double = rows.filter({ hasText: "5 + 5 = 10" });
    await expect(ordinary).toHaveCount(1);
    await expect(double).toHaveCount(1);
    await expect(double).toContainText(
      locale === "fr" ? "· Double !" : "· Doubles!",
    );
    await expect(ordinary.locator('svg[data-icon="dice"]')).toHaveCount(1);
    await expect(double.locator('svg[data-icon="dice"]')).toHaveCount(1);
    await expect(
      rows.filter({ hasText: "60 k" }).locator('svg[data-icon="buy"]'),
    ).toHaveCount(1);
    await expect(
      rows.filter({ hasText: "400 k" }).locator('svg[data-icon="bank"]'),
    ).toHaveCount(1);
    const bankPayment = rows.filter({ hasText: "30 k" });
    await expect(bankPayment.locator('svg[data-icon="bank"]')).toHaveCount(1);
    await expect(bankPayment.locator(".journal-player")).toHaveCount(1);
    await expect(bankPayment.locator(".journal-player")).toHaveAttribute(
      "data-seat",
      "1",
    );
    for (const amount of ["10 k", "20 k"]) {
      const payment = rows.filter({ hasText: amount });
      await expect(payment.locator('svg[data-icon="people"]')).toHaveCount(1);
      await expect(payment.locator(".journal-player")).toHaveText([
        "Nova",
        "Test",
      ]);
      expect(
        await payment
          .locator(".journal-player")
          .evaluateAll((players) =>
            players.map((player) => player.getAttribute("data-seat")),
          ),
      ).toEqual(["2", "0"]);
    }
    await expect(rows.locator("svg")).toHaveCount(7);
    for (const icon of await rows.locator("svg").all())
      await expect(icon).toHaveAttribute("aria-hidden", "true");
    for (const [seat, color] of [
      [0, "rgb(196, 18, 26)"],
      [1, "rgb(36, 84, 214)"],
      [2, "rgb(125, 95, 0)"],
      [3, "rgb(17, 112, 64)"],
    ] as const) {
      const players = rows.locator(`.journal-player[data-seat="${seat}"]`);
      await expect(players.first()).toHaveText(names[seat]);
      for (const player of await players.all())
        await expect(player).toHaveCSS("color", color);
    }
    // Duplicate and embedded names keep their seat identity; markup stays text.
    await expect(
      rows.filter({ hasText: "60 k" }).locator(".journal-player"),
    ).toHaveAttribute("data-seat", "1");
    await expect(
      rows.filter({ hasText: "400 k" }).locator(".journal-player"),
    ).toHaveCount(1);
    await expect(rows.locator(".journal-player b")).toHaveCount(0);
    await page.screenshot({
      path: `.local/verification/game-log-actions-${locale}.png`,
    });
  });
}

test("the lobby settings gear groups personal controls and restores keyboard focus", async ({
  page,
}) => {
  await page.goto("/");
  const trigger = page.locator(".personal-settings-trigger");
  await expect(trigger).toHaveAccessibleName("Réglages");
  await expect(trigger).toHaveText("Réglages");
  await expect(page.locator(".language-trigger")).toHaveCount(0);
  await expect(page.locator(".topbar-right .graphics-quality")).toHaveCount(0);
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    await expect(trigger.locator("svg")).toBeVisible();
    await expect(trigger.locator("svg + span")).toBeVisible();
    const help = await page
      .getByRole("button", { name: "Comment jouer", exact: true })
      .boundingBox();
    const settings = await trigger.boundingBox();
    expect(settings).not.toBeNull();
    expect(help).not.toBeNull();
    expect(
      Math.abs(
        (settings?.y ?? 0) +
          (settings?.height ?? 0) / 2 -
          ((help?.y ?? 0) + (help?.height ?? 0) / 2),
      ),
    ).toBeLessThan(2);
    await page.screenshot({
      path: `.local/verification/settings-button-${size.width}.png`,
    });
  }
  await trigger.press("Enter");
  await page
    .locator(".pause-dialog")
    .getByLabel("Langue", { exact: true })
    .selectOption("en");
  await expect(
    page.getByRole("tab", { name: "Game", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAccessibleName("Settings");
  await expect(trigger).toHaveText("Settings");
  await expect(trigger.locator("svg + span")).toBeVisible();
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    await expect(trigger.locator("svg + span")).toBeVisible();
    await page.screenshot({
      path: `.local/verification/settings-button-en-${viewport.width}.png`,
    });
  }
  await page.reload();
  await expect(trigger).toHaveAccessibleName("Settings");
  await expect(trigger).toHaveText("Settings");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

for (const size of [
  { width: 1280, height: 720, share: 0.45 },
  { width: 1440, height: 900, share: 0.46 },
  { width: 1920, height: 1080, share: 0.46 },
]) {
  test(`a decision leaves its space in sight at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    // One city on each side of the board, the front ones included.
    for (const tile of [1, 7, 14, 19, 31]) {
      await decisionRoom(page, 2_000_000, (state) => ({
        ...state,
        players: state.players.map((player) =>
          player.seat === 0 ? { ...player, position: tile, laps: 1 } : player,
        ),
        pending: {
          kind: "buy",
          seat: 0,
          tile,
          maxLevel: 3,
          deadline: Date.now() + 60_000,
        },
      }));
      const tray = page.locator(".decision-popup[open]");
      await expectAtRest(tray.locator(".decision-popup-ribbon"));
      const ribbon = await tray.locator(".decision-popup-ribbon").boundingBox();
      if (!ribbon) throw new Error("Expected the tray's ribbon");
      expect((size.height - ribbon.y) / size.height).toBeLessThanOrEqual(
        size.share,
      );
      // The marker names the space, over the space, above the tray.
      const marker = tray.locator(".lot-marker b");
      await expect(marker).toBeVisible();
      await expect(marker).toHaveText(
        (await tray.locator("#decision-heading").innerText()).trim(),
      );
      const [x, z] = tilePoint(tile, 0, 0);
      const lot = await boardScreenPoint(page, { x, y: LOT_TOP, z });
      expect(lot.y).toBeLessThan(ribbon.y);
      await expectAtRest(marker);
      const label = await marker.boundingBox();
      if (!label) throw new Error("Expected the marker's bounds");
      expect(label.y).toBeGreaterThanOrEqual(0);
      expect(label.y + label.height).toBeLessThan(lot.y);
      expect(lot.x).toBeGreaterThan(label.x);
      expect(lot.x).toBeLessThan(label.x + label.width);
      await page.evaluate(() => sessionStorage.clear());
    }
  });
}

test("a rent shows on both players before the next decision opens", async ({
  page,
}) => {
  const clockTime = Date.now();
  await page.clock.install({ time: clockTime - 60 * 60_000 });
  await page.clock.pauseAt(clockTime);
  const room = await decisionRoom(page);
  await page.keyboard.press("Escape");
  await page.clock.runFor(500);
  const cash = (seat: number) =>
    page.locator(`.player-card[data-seat="${seat}"] .player-cash`);
  const tag = (seat: number) =>
    page.locator(`.player-card[data-seat="${seat}"] .money-tag`);
  const start = Number((await cash(1).innerText()).replace(/\D/g, ""));
  room.send([
    { type: "DecisionClosed" },
    { type: "PropertyBought", seat: 1, tile: 9, level: 2, amount: 0 },
    { type: "RentPaid", seat: 0, owner: 1, tile: 9, amount: 128_000 },
    {
      type: "DecisionOpened",
      pending: {
        kind: "buyout",
        seat: 0,
        tile: 9,
        price: 480_000,
        deadline: clockTime + 60_000,
      },
    },
  ]);
  await expect(async () => {
    await page.clock.runFor(50);
    await expect(tag(0)).toBeVisible({ timeout: 50 });
  }).toPass();
  await expect(tag(0)).toHaveText("- 128 k");
  await expect(tag(1)).toHaveText("+ 128 k");
  await expect(tag(0)).toHaveAttribute("aria-hidden", "true");
  // Both displays reach their amount while the bills still fly.
  await page.clock.runFor(480);
  await expect(cash(0)).toContainText(/1\D?872\D?000/);
  expect(Number((await cash(1).innerText()).replace(/\D/g, ""))).toBe(
    start + 128_000,
  );
  await expect(page.locator(".decision-popup[open]")).toHaveCount(0);
  await page.clock.runFor(700);
  await expect(page.locator(".decision-popup[open]")).toBeVisible();
  await page.clock.runFor(1600);
  await expect(page.locator(".money-tag")).toHaveCount(0);

  // A recovered view keeps the right amounts and drops what was news.
  room.send([
    { type: "DecisionClosed" },
    { type: "RentPaid", seat: 0, owner: 1, tile: 9, amount: 50_000 },
  ]);
  await expect(async () => {
    await page.clock.runFor(50);
    await expect(tag(0)).toBeVisible({ timeout: 50 });
  }).toPass();
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.locator(".money-tag")).toHaveCount(0);
  await page.clock.runFor(500);
  await expect(cash(0)).toContainText(/1\D?822\D?000/);
  await expect(page.locator(".money-tag")).toHaveCount(0);
});

test("the starting order never opens under a player who has moved on", async ({
  page,
}) => {
  const clockTime = Date.now();
  await page.clock.install({ time: clockTime - 60 * 60_000 });
  await page.clock.pauseAt(clockTime);
  let created: PublicState | undefined;
  const room = await decisionRoom(page, 2_000_000, (state) => {
    created = {
      ...state,
      pending: { kind: "roll", seat: 0, deadline: clockTime + 60_000 },
    };
    return state;
  });
  const start = () => {
    if (!created) throw new Error("Expected the fixture state");
    room.send([{ type: "GameCreated", state: created }]);
  };
  const wheel = page.locator(".start-order-dialog");
  const roll = page.getByRole("button", { name: "Lancer les dés" });
  await page.keyboard.press("Escape");
  await page.clock.runFor(500);

  // The paused clock draws nothing, so the wheel still waits for its board.
  start();
  await expect(page.locator(".decision-resume")).toHaveCount(0);
  await expect(wheel).toHaveCount(0);
  // The server reserves the whole wheel for everybody, so nobody skips it.
  await page.keyboard.press("Escape");
  await page.clock.runFor(3000);
  await expect(wheel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(wheel).toBeVisible();
  await page.clock.runFor(2000);
  await expect(wheel).toHaveCount(0);
  await expect(roll).toBeEnabled();

  // It gives way to a menu opened while it waited.
  start();
  await expect(roll).toHaveCount(0);
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await expect(page.locator(".pause-dialog")).toBeVisible();
  await page.clock.runFor(3000);
  await expect(wheel).toHaveCount(0);
  await expect(page.locator(".pause-dialog")).toBeVisible();

  // Left alone, it opens as soon as the board is drawn.
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  start();
  await page.clock.runFor(200);
  await expect(wheel).toBeVisible();
  await expect(wheel).toContainText("Camille");
});

/** Small, inside the window, next to its player, and never over the board. */
async function expectBesideMedallion(page: Page, note: Locator, seat: number) {
  await expect(page.locator("dialog[open]")).toHaveCount(0);
  const box = await note.boundingBox();
  const card = await page
    .locator(`.player-card[data-seat="${seat}"]`)
    .boundingBox();
  const size = page.viewportSize();
  if (!box || !card || !size) throw new Error("Expected the note's bounds");
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(size.width);
  expect(box.y + box.height).toBeLessThanOrEqual(size.height);
  expect(box.width * box.height).toBeLessThan(size.width * size.height * 0.07);
  const gap = Math.max(
    box.y - (card.y + card.height),
    card.y - (box.y + box.height),
  );
  expect(gap).toBeLessThan(size.height * 0.05);
  // The middle of the window, where the board stands, stays free.
  expect(
    box.x + box.width < size.width * 0.35 || box.x > size.width * 0.65,
  ).toBe(true);
}

for (const size of DESKTOP_SIZES) {
  test(`a purchase out of reach is a small note beside its player at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    // A frozen clock keeps the four-second hold open for slow 4K screenshots.
    const clockTime = Date.now();
    await page.clock.install({ time: clockTime - 60 * 60_000 });
    await page.clock.pauseAt(clockTime);
    const room = await decisionRoom(page, 100_000, (state) => ({
      ...state,
      players: state.players.map((player) =>
        player.seat === 1 ? { ...player, cash: 640_000 } : player,
      ),
    }));
    await page.keyboard.press("Escape");
    // Let the board draw a few frames behind the note.
    await page.clock.runFor(1500);
    const note = page.locator('.event-note[data-moment="notice"]');
    const title = page.locator("#notice-title");
    const text = page.locator("#notice-description");
    const layers = note.locator("image");
    const refused = async (
      seat: 0 | 1,
      tile: number,
      purchase: "buy" | "buyout",
      price: number,
    ) => {
      room.send([
        { type: "PurchaseUnaffordable", seat, tile, purchase, price },
      ]);
      await playUntil(page, note);
      await page.clock.runFor(1000);
      await expectBesideMedallion(page, note, seat);
      // Never the stage: the board stays in sight.
      await expect(page.locator("dialog[open]")).toHaveCount(0);
    };
    const leave = async () => {
      await page
        .getByRole("button", { name: "Continuer", exact: true })
        .click();
      await expect(note).toHaveCount(0);
    };
    await refused(0, 1, "buy", 350_000);
    await expect(title).toHaveText(
      /^Vous n’avez pas assez d’argent pour acheter \S/,
    );
    await expect(text).toHaveText("Il vous manque 250 k.");
    // The scene shows the buyer in the colour of seat 0, laid over the painted
    // clothes.
    await expect(layers.first()).toHaveAttribute("href", /buy-1/);
    await expect(layers.last()).toHaveAttribute("href", /tint-buy/);
    await page.screenshot({
      path: `.local/verification/notice-buy-${size.width}x${size.height}.png`,
    });
    await leave();

    // A free beach is refused by the sea, not in a village.
    await refused(0, 4, "buy", 200_000);
    await expect(title).toHaveText(/ pour acheter Seychelles$/);
    await expect(layers.first()).toHaveAttribute("href", /buy-beach/);
    await expect(layers.last()).toHaveAttribute("href", /tint-buy/);
    await leave();

    room.send([
      { type: "PropertyBought", seat: 1, tile: 11, level: 2, amount: 0 },
    ]);
    await refused(0, 11, "buyout", 720_000);
    await expect(title).toHaveText(
      /^Vous n’avez pas assez d’argent pour racheter \S/,
    );
    await expect(text).toHaveText("Il vous manque 620 k.");
    // Buyer seat 0 against owner seat 1.
    await expect(layers.first()).toHaveAttribute("href", /buyout-0-1/);
    await expect(layers.last()).toHaveAttribute("href", /tint-buyer/);
    await page.clock.runFor(3100);
    await expect(note).toHaveCount(0);

    // The same refusal for somebody else: what they lack is not your business.
    room.send([
      { type: "PropertyBought", seat: 0, tile: 9, level: 2, amount: 0 },
    ]);
    await refused(1, 9, "buyout", 880_000);
    await expect(title).toHaveText(
      /^Atlas n’a pas assez d’argent pour racheter \S/,
    );
    await expect(text).toHaveCount(0);
    await expect(layers.first()).toHaveAttribute("href", /buyout-1-0/);
    await expect(layers.last()).toHaveAttribute("href", /tint-owner/);
    await page.screenshot({
      path: `.local/verification/notice-note-${size.width}x${size.height}.png`,
    });
    await page.clock.runFor(3100);
    await expect(note).toHaveCount(0);
  });

  test(`the whole table reads what a player chose at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const clockTime = Date.now();
    await page.clock.install({ time: clockTime - 60 * 60_000 });
    await page.clock.pauseAt(clockTime);
    const room = await decisionRoom(page, 2_000_000);
    await page.keyboard.press("Escape");
    await page.clock.runFor(1500);
    const notice = page.locator('.notice-dialog[data-moment="choice"][open]');
    const title = page.locator("#notice-title");
    const text = page.locator("#notice-description");
    const boxes = (selector: string) =>
      notice.locator(selector).evaluateAll((elements) =>
        elements.map((element) => {
          const { left, right, top, bottom } = element.getBoundingClientRect();
          return { left, right, top, bottom };
        }),
      );
    /** One picture beside the words, and a pawn that stays in its circle. */
    const tidy = async () => {
      await page.clock.runFor(1000);
      await expect(notice.locator(".drawn-card")).toHaveCount(1);
      const [card] = await boxes(".drawn-card");
      for (const words of await boxes(
        ".show-player, .show-title, .show-fact, .show-continue",
      )) {
        expect(words.left).toBeGreaterThan(card.right);
        expect(words.top).toBeGreaterThanOrEqual(0);
        expect(words.right).toBeLessThanOrEqual(size.width);
        expect(words.bottom).toBeLessThanOrEqual(size.height);
      }
      const [circle] = await boxes(".show-player .player-avatar");
      const [pawn] = await boxes(".show-player .avatar-pawn");
      const middle = (box: typeof card) => (box.left + box.right) / 2;
      expect(Math.abs(middle(pawn) - middle(circle))).toBeLessThan(
        (circle.right - circle.left) * 0.04,
      );
    };
    room.send([
      { type: "PropertyBought", seat: 0, tile: 3, level: 1, amount: 0 },
      { type: "PropertyBought", seat: 0, tile: 1, level: 0, amount: 0 },
      { type: "CardAimed", seat: 1, card: "Forced Sale", tile: 3 },
      { type: "PropertySold", seat: 0, tile: 3, amount: 240_000 },
    ]);
    await playUntil(page, notice);
    await expect(title).toHaveText("Vous vendez Paris");
    await expect(text).toHaveText("Vous récupérez 240 k.");
    await expect(notice.locator(".show-player")).toContainText("Vente forcée");
    await expect(notice.locator(".show")).toHaveAttribute("data-tone", "bad");
    await tidy();
    await page.screenshot({
      path: `.local/verification/choice-card-${size.width}x${size.height}.png`,
    });
    await page.keyboard.press("Escape");
    await expect(notice).toHaveCount(0);

    room.send([
      {
        type: "SaleConfirmed",
        seat: 1,
        creditor: 0,
        tiles: [6, 9, 11],
        amount: 900_000,
      },
    ]);
    await playUntil(page, notice);
    await expect(title).toHaveText("Atlas vend 3 propriétés");
    await tidy();
    await page.screenshot({
      path: `.local/verification/choice-sale-${size.width}x${size.height}.png`,
    });
    // It leaves by itself, and the turn goes on.
    await page.clock.runFor(3100);
    await expect(notice).toHaveCount(0);
  });
}

for (const size of DESKTOP_SIZES) {
  test(`everyone reads why a third double leads to the Island at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    // A frozen clock keeps the four-second hold open for slow 4K screenshots.
    const clockTime = Date.now();
    await page.clock.install({ time: clockTime - 60 * 60_000 });
    await page.clock.pauseAt(clockTime);
    const room = await decisionRoom(page, 2_000_000, (state) => ({
      ...state,
      lastRoll: { seat: 0, dice: [4, 4] },
    }));
    await page.keyboard.press("Escape");
    await page.clock.runFor(1500);
    const notice = page.locator('.notice-dialog[data-moment="doubles"][open]');
    const title = page.locator("#notice-title");
    const text = page.locator("#notice-description");
    const fits = async () => {
      const box = await notice.boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    };
    const nextTurn = (activeSeat: 0 | 1): GameEvent[] => [
      { type: "TurnAdvanced", activeSeat, round: 1, roundSeatsRemaining: [] },
      {
        type: "DecisionOpened",
        pending: {
          kind: "roll",
          seat: activeSeat,
          deadline: clockTime + 60_000,
        },
      },
    ];
    room.send([
      { type: "DecisionClosed" },
      { type: "SentToIsland", seat: 1, reason: "triple-double" },
      ...nextTurn(0),
    ]);
    // Somebody else's trip takes the stage too: it ends a turn.
    await expect(notice).toBeVisible();
    await expect(title).toHaveText(
      "Trois doubles de suite : Atlas part sur l’Île paisible",
    );
    await expect(text).toHaveText("Le pion n’avance pas, le tour s’arrête.");
    // The picture is painted in Atlas’s blue: every other player tints it.
    await expect(notice.locator("image")).toHaveCount(1);
    await page.clock.runFor(1000);
    await fits();
    await page.screenshot({
      path: `.local/verification/notice-doubles-other-${size.width}x${size.height}.png`,
    });
    // The turn only goes on once the reason has been read.
    const roll = page.locator(".decision-compact .roll-button");
    await expect(roll).toHaveCount(0);
    await page.clock.runFor(3_100);
    await expect(notice).toHaveCount(0);
    await playUntil(page, roll);
    room.send([
      { type: "DecisionClosed" },
      { type: "SentToIsland", seat: 0, reason: "triple-double" },
      ...nextTurn(1),
    ]);
    await expect(title).toHaveText(
      "Trois doubles de suite : direction l’Île paisible",
    );
    await expect(notice.locator("image")).toHaveCount(2);
    await expect(text).toHaveText(
      "Vous n’avancez pas et votre tour s’arrête. Au prochain, un double ou 200 k pour repartir.",
    );
    await fits();
    await page.screenshot({
      path: `.local/verification/notice-doubles-own-${size.width}x${size.height}.png`,
    });
    await expect(
      page.getByRole("button", { name: "Continuer", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.locator(".notice-dialog")).toHaveCount(0);
    // Any other way to the Island speaks for itself: the turn goes on sooner
    // than a notice would let it.
    const now = () => page.evaluate(() => Date.now());
    const sent = await now();
    room.send([
      { type: "DecisionClosed" },
      { type: "SentToIsland", seat: 0, reason: "card" },
      ...nextTurn(0),
    ]);
    await playUntil(page, roll);
    await expect(page.locator(".notice-dialog")).toHaveCount(0);
    expect((await now()) - sent).toBeLessThan(DECISION_TIMING.noticeAnimation);
  });
}

test("own and opponent cards and taxes keep readable holds and cancel on recovery", async ({
  page,
}) => {
  // Install and freeze on the empty page, before the app creates any timers.
  const clockTime = Date.now();
  await page.clock.install({ time: clockTime - 60 * 60_000 });
  await page.clock.pauseAt(clockTime);
  const room = await decisionRoom(page);
  await page.keyboard.press("Escape");
  for (const seat of [0, 1] as const) {
    // A card takes the stage for everyone; the tax of Atlas is a note.
    const own = seat === 0;
    const moment = (kind: "card" | "tax") =>
      page.locator(
        `${own || kind === "card" ? ".chance-dialog[open]" : ".event-note"}[data-moment="${kind}"]`,
      );
    room.send([{ type: "CardDrawn", seat, card: "Windfall", kept: false }]);
    await expect(moment("card")).toBeVisible();
    await page.clock.runFor(4000);
    await expect(moment("card")).toBeVisible();
    await expect(page.locator("#chance-title")).toHaveText("Bonne fortune");
    await expect(page.locator(".chance-card header")).toContainText(
      own ? "Camille" : "Atlas",
    );
    if (!own)
      await expect(page.locator("#chance-description")).toHaveText(
        "Atlas reçoit 150 k de la banque.",
      );
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(moment("card")).toHaveCount(0);
    room.send([
      {
        type: "MoneyTransferred",
        from: seat,
        to: null,
        amount: 50_000,
        reason: "Tax",
      },
    ]);
    await expect(moment("tax")).toBeVisible();
    await page.clock.runFor(4000);
    await expect(moment("tax")).toBeVisible();
    if (!own) await expectBesideMedallion(page, moment("tax"), seat);
    await expect(page.locator("#chance-title")).toHaveText(
      "Paiement des impôts",
    );
    await expect(page.locator(".chance-impact")).toContainText("50 k");
    await page.screenshot({ path: `.local/verification/tax-seat-${seat}.png` });
    await page.clock.runFor(2100);
    await expect(moment("tax")).toHaveCount(0);
  }
  for (const seat of [0, 1] as const) {
    room.send([
      { type: "CardDrawn", seat, card: "Guardian Angel", kept: true },
    ]);
    const moment = page.locator(".chance-dialog[open]");
    await expect(moment).toBeVisible();
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await expect(moment).toHaveCount(0);
    // Once closed it leaves the screen, then the page.
    await expect(page.locator(".chance-dialog")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  await page
    .locator(".pause-dialog")
    .getByLabel("Langue", { exact: true })
    .selectOption("en");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  room.send([
    {
      type: "MoneyTransferred",
      from: 1,
      to: null,
      amount: 100_000,
      reason: "Tax",
    },
  ]);
  await expect(page.locator("#chance-title")).toHaveText("Tax payment");
  await expect(page.locator(".chance-impact")).toContainText("100 k");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.locator(".chance-dialog, .event-note")).toHaveCount(0);
});

test("the focus of a keyboard player waits for the next answer, never on the page", async ({
  page,
}) => {
  const room = await decisionRoom(page);
  const focused = () =>
    page.evaluate(() => {
      const held = document.activeElement;
      return held?.closest(".contextual-action") ? held.className : "elsewhere";
    });
  const place = page.locator(".contextual-action");
  const roll = page.locator(".roll-button");
  const open = (pending: PublicState["pending"]) => {
    if (!pending) throw new Error("Expected a decision");
    room.send([
      { type: "DecisionClosed" },
      { type: "DecisionOpened", pending },
    ]);
  };
  const deadline = Date.now() + 60_000;
  await expect(page.locator(".decision-popup #decision-heading")).toBeFocused();
  await page.keyboard.press("Tab");

  // The decision is over and somebody else plays: nothing to press yet.
  room.send([
    { type: "DecisionClosed" },
    {
      type: "TurnAdvanced",
      activeSeat: 1,
      round: 1,
      roundSeatsRemaining: [1],
    },
    { type: "DecisionOpened", pending: { kind: "roll", seat: 1, deadline } },
  ]);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  await expect(place).toBeFocused();

  open({ kind: "roll", seat: 0, deadline });
  await expect(roll).toBeFocused();
  open({ kind: "travel", seat: 0, fee: 0, targets: [4, 11], deadline });
  await expect(page.locator(".decision-strip #decision-heading")).toBeFocused();
  // One Tab from the question to the list of its answers.
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Destination", { exact: true })).toBeFocused();

  // A menu keeps the focus of whoever opened it.
  const tool = page.getByRole("button", { name: "Menu pause", exact: true });
  await tool.press("Enter");
  await expect(page.locator(".pause-dialog")).toBeVisible();
  open({ kind: "roll", seat: 0, deadline });
  await expect(roll).toBeAttached();
  expect(await focused()).toBe("elsewhere");
  await page.keyboard.press("Escape");
  await expect(tool).toBeFocused();

  // The same turn under the mouse: the page moves nothing, and the keys of the
  // board answer as before.
  open({ kind: "roll", seat: 1, deadline });
  await expect(roll).toHaveCount(0);
  await page.locator(".player-roster").evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.mouse.click(4, 400);
  open({ kind: "roll", seat: 0, deadline });
  await expect(roll).toBeVisible();
  await expect(roll).not.toBeFocused();
});

test("the podium keeps the focus of its two views and shows no spent clock", async ({
  page,
}) => {
  const room = await decisionRoom(page);
  const clock = page.locator(".match-clock");
  await expect(clock).toBeVisible();
  await page.locator(".decision-popup .button.quiet").press("Enter");
  room.send([
    { type: "DecisionClosed" },
    {
      type: "PlayerBankrupt",
      seat: 1,
      creditor: 0,
      writtenOff: 80_000,
      turnOrder: [0],
      roundSeatsRemaining: [0],
    },
    {
      type: "GameOver",
      winner: 0,
      kind: "last-standing",
      standings: [
        { seat: 0, netWorth: 2_000_000 },
        { seat: 1, netWorth: 1_000_000 },
      ],
    },
  ]);
  const end = page.locator(".match-end-panel");
  const tools = page.getByRole("navigation", { name: "Outils de la partie" });
  const recentre = tools.getByRole("button", { name: "Recentrer le plateau" });
  // The result is already known: the clock stops where it was meanwhile.
  await expect(page.locator(".notice-dialog")).toBeVisible();
  const stopped = await clock.innerText();
  expect(stopped).not.toBe("0:00");
  await page.waitForTimeout(1200);
  await expect(clock).toHaveText(stopped);
  await page.keyboard.press("Escape");
  await expect(page.locator("#winner-heading")).toBeFocused();
  await expect(end).toHaveAccessibleName(/Camille/);
  await expect(clock).toHaveCount(0);
  await expect(recentre).toHaveCount(0);
  await expect(
    tools.getByRole("button", { name: "Couper le son" }),
  ).toBeVisible();
  await expect(
    tools.getByRole("button", { name: "Comment jouer" }),
  ).toBeVisible();

  const board = page.getByRole("button", { name: "Voir le plateau" });
  const podium = page.getByRole("button", { name: "Voir le podium" });
  await board.press("Enter");
  await expect(podium).toBeFocused();
  await expect(end).toHaveAccessibleName("Fin de partie");
  await expect(recentre).toBeVisible();
  await expect(clock).toHaveCount(0);
  await podium.press("Enter");
  await expect(board).toBeFocused();
  await expect(end).toHaveAccessibleName(/Camille/);
});

test("a refused room code is explained at the field that holds it", async ({
  page,
}) => {
  await page.route("**/api/rooms/**", (route) =>
    route.fulfill({ status: 503, json: { error: "room-service-unavailable" } }),
  );
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Camille");
  const code = page.getByLabel("Vous avez un code ?");
  await code.fill("ABCD23");
  await code.press("Enter");
  const message = page.getByRole("alert");
  await expect(message).toContainText("HTTP 503");
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await expect(code).toHaveAccessibleDescription(/HTTP 503/);
  const [bubble, field, play] = await Promise.all(
    [message, code, page.locator(".welcome-play")].map((part) =>
      part.boundingBox(),
    ),
  );
  if (!bubble || !field || !play) throw new Error("Expected the welcome form");
  // Beside the code, not under the button that did nothing wrong.
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
  expect(Math.abs(middle(bubble) - middle(field))).toBeLessThan(
    Math.abs(middle(bubble) - middle(play)),
  );
});

test("high contrast shows which setting is chosen and which switch is on", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/");
  await page.getByRole("button", { name: "Réglages" }).click();
  const paint = (target: Locator) =>
    target.evaluate((element) => {
      const { backgroundColor, color } = getComputedStyle(element);
      return { backgroundColor, color };
    });
  const tabs = page.getByRole("tab");
  const chosen = await paint(page.getByRole("tab", { selected: true }));
  const other = await paint(tabs.nth(1));
  expect(chosen.backgroundColor).not.toBe(other.backgroundColor);
  expect(chosen.color).not.toBe(chosen.backgroundColor);

  const graphics = page.locator(".settings-segments").first();
  const picked = await paint(
    graphics.locator("label").filter({ has: page.locator("input:checked") }),
  );
  const rest = await paint(
    graphics
      .locator("label")
      .filter({ has: page.locator("input:not(:checked)") })
      .first(),
  );
  expect(picked.backgroundColor).not.toBe(rest.backgroundColor);

  const lock = page.getByRole("checkbox", { name: /Verrouiller la vue/ });
  const off = await paint(lock);
  await lock.check();
  await expect
    .poll(async () => (await paint(lock)).backgroundColor)
    .not.toBe(off.backgroundColor);
});

test("a pause menu reopened before a slow server resumed the game stays open", async ({
  page,
}) => {
  const room = await decisionRoom(page);
  const sent = () =>
    room.intents.map((intent) => JSON.parse(intent).action.type);
  const open = page.getByRole("button", { name: "Menu pause", exact: true });
  const menu = page.locator(".pause-dialog");
  const pending = {
    kind: "buy",
    seat: 0,
    tile: 1,
    maxLevel: 2,
    deadline: Date.now() + 60_000,
  } as const;
  // The tools are out of reach while a decision covers the board.
  await page.keyboard.press("Escape");
  await expect(page.locator(".decision-resume")).toBeVisible();
  await open.click();
  await expect.poll(sent).toEqual(["RequestPause"]);
  room.send([
    {
      type: "PauseChanged",
      pause: { kind: "paused", requestedBy: 0, startedAt: Date.now() },
      pauseCooldownUntil: 0,
    },
  ]);
  room.acknowledge();
  await expect(menu).toContainText("La partie est en pause.");

  await page.keyboard.press("Escape");
  await expect.poll(sent).toEqual(["RequestPause", "ResumeGame"]);
  await open.click();
  await expect(menu).toBeVisible();
  // The answer to the first closing only arrives now.
  room.send([{ type: "GameResumed", seat: 0, pending, matchDeadline: null }]);
  room.acknowledge();
  await expect
    .poll(sent)
    .toEqual(["RequestPause", "ResumeGame", "RequestPause"]);
  await expect(menu).toBeVisible();
});
