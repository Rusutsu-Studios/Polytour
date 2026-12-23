import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import { LOT_TOP, tilePoint } from "../src/client/scene/board-layout.js";
import { ruleEconomy } from "../src/shared/board/index.js";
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

test.use({ reducedMotion: "reduce" });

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
    /** A gap in the events: the client asks for the first snapshot again. */
    resync() {
      socket?.send(
        JSON.stringify({
          type: "events",
          fromSeq: seq + 2,
          toSeq: seq + 2,
          events: [],
        }),
      );
    },
    /** The dice are being drawn: the client waits for them. */
    draw() {
      socket?.send(
        JSON.stringify({
          type: "randomness",
          status: "waiting",
        } satisfies ServerMessage),
      );
    },
    send(events: GameEvent[]) {
      if (!socket) throw new Error("Expected fixture socket");
      const fromSeq = seq + 1;
      seq += events.length;
      socket.send(
        JSON.stringify({ type: "events", fromSeq, toSeq: seq, events }),
      );
    },
  };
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
      await page.keyboard.press("Escape");
      await expect(page.locator("main")).toHaveAttribute(
        "data-reduced-motion",
        "true",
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
    await expect(dialog.locator("svg.decision-island-art")).toBeVisible();
    await expect(dialog.locator(".city-art")).toHaveCount(0);
    await expect(dialog.locator("#decision-description")).toContainText(
      "utilisez votre carte d’évasion ou payez 200 k",
    );
    await expect(dialog.locator("#decision-description")).toContainText(
      "3 lancers ratés supplémentaires",
    );
    const escapeButton = dialog.getByRole("radio", {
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
    // One Tab for the fold button, one for the answers; arrows go through them.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(
      dialog.getByRole("radio", { name: "Lancer les dés" }),
    ).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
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
    await expect(choices.getByRole("radio")).toHaveCount(3);
    await expect(
      choices.getByRole("radio", {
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
    const rule = page.locator(".city-card .tile-rule");
    await expect(rule).toContainText(scenario.fee);
    if (scenario.escapeCard) {
      await expect(rule).toContainText("use your escape card");
      await expect(rule).toContainText("3 failed rolls");
    } else {
      await expect(rule).not.toContainText("carte d’évasion");
      await expect(rule).toContainText("2 lancers ratés");
    }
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
    .getByRole("radiogroup", { name: "Choose how to leave the Island" })
    .getByRole("radio", {
      name: "Use the escape card",
      exact: true,
    });
  await expect(escapeButton).toBeEnabled();
  await escapeButton.click();
  await expect(escapeButton).toBeChecked();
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
    await expect(twoHouses).toBeChecked();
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
      page.locator(".city-card-dialog[open] .city-card-boost"),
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
  // The chosen level says its own name, rent and price; the ledger only adds
  // what the choice changes, so no figure is written twice.
  const chosen = dialog.locator('.construction-choice[aria-checked="true"]');
  await expect(chosen).toContainText("2 maisons");
  await expect(chosen).toContainText("50 k");
  await expect(chosen).toContainText(/Loyer/i);
  await expect(dialog.locator(".decision-preview-name")).toHaveCount(0);
  await expect(dialog.locator(".decision-ledger dt")).toHaveText([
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
  test(`optional game log stays below the players and beside the tools at ${size.width}×${size.height}`, async ({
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
    const tools = await page.locator(".game-tools").boundingBox();
    const cards = await page
      .locator(".player-card")
      .evaluateAll((elements) =>
        elements.map((element) => element.getBoundingClientRect().bottom),
      );
    expect(box).not.toBeNull();
    expect(tools).not.toBeNull();
    expect(cards).toHaveLength(2);
    expect(box?.x).toBeGreaterThan((tools?.x ?? 0) + (tools?.width ?? 0));
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThan(size.width / 2);
    expect(box?.y).toBeGreaterThan(Math.max(...cards));
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThan(size.height);
    // A long journal uses the height of the other sheets, down to the gutter.
    expect(box?.height).toBeGreaterThan(size.height * 0.7);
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
      [0, "rgb(190, 61, 36)"],
      [1, "rgb(35, 108, 206)"],
      [2, "rgb(129, 81, 181)"],
      [3, "rgb(38, 118, 76)"],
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
    page.getByRole("tab", { name: "Video", exact: true }),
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

for (const size of DESKTOP_SIZES) {
  test(`everyone sees a fitted notice when a player cannot afford a city at ${size.width}x${size.height}`, async ({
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
    // Let the board draw a few frames behind the notice.
    await page.clock.runFor(1500);
    const notice = page.locator('.notice-dialog[data-moment="notice"][open]');
    const title = page.locator("#notice-title");
    const fits = async () => {
      const box = await notice.boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    };
    room.send([
      {
        type: "PurchaseUnaffordable",
        seat: 0,
        tile: 1,
        purchase: "buy",
        price: 350_000,
      },
    ]);
    await expect(notice).toBeVisible();
    await expect(title).toHaveText(
      /^Vous n’avez pas assez d’argent pour acheter \S/,
    );
    await expect(page.locator("#notice-description")).toHaveText(
      "Prix 350 k · Argent 100 k",
    );
    await fits();
    // The picture shows the buyer's own pawn, seat 0 here.
    const pawns = notice.locator("[data-pawn]");
    await expect(pawns).toHaveCount(1);
    await expect(pawns).toHaveAttribute("data-pawn", "0");
    await page.screenshot({
      path: `.local/verification/notice-buy-${size.width}x${size.height}.png`,
    });
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(page.locator(".notice-dialog")).toHaveCount(0);
    room.send([
      { type: "PropertyBought", seat: 0, tile: 9, level: 2, amount: 0 },
      {
        type: "PurchaseUnaffordable",
        seat: 1,
        tile: 9,
        purchase: "buyout",
        price: 880_000,
      },
    ]);
    await expect(title).toHaveText(
      /^Atlas n’a pas assez d’argent pour racheter \S/,
    );
    await expect(page.locator("#notice-description")).toHaveText(
      "Rachat 880 k · Argent 640 k",
    );
    await fits();
    // Buyer seat 1 stands by the price; the roofs and the flag say that the
    // city belongs to seat 0.
    await expect(pawns).toHaveCount(1);
    await expect(pawns).toHaveAttribute("data-pawn", "1");
    await expect(notice.locator(".lot-building")).toHaveCount(2);
    await expect(notice.locator(".lot-flag")).toHaveCount(1);
    const colour = (selector: string, name: string) =>
      page
        .locator(selector)
        .evaluate(
          (element, property) =>
            getComputedStyle(element).getPropertyValue(property),
          name,
        );
    expect(await colour(".notice-dialog svg.place-scene", "--owner")).toBe(
      await colour('.player-card[data-seat="0"]', "--player-color"),
    );
    await page.screenshot({
      path: `.local/verification/notice-buyout-${size.width}x${size.height}.png`,
    });
    await page.clock.runFor(4100);
    await expect(page.locator(".notice-dialog")).toHaveCount(0);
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
    room.send([{ type: "CardDrawn", seat, card: "Windfall", kept: false }]);
    await expect(page.locator(".chance-dialog[open]")).toBeVisible();
    await page.clock.runFor(4000);
    await expect(page.locator("#chance-title")).toHaveText("Bonne fortune");
    await expect(page.locator(".chance-card header")).toContainText(
      seat === 0 ? "Camille" : "Atlas",
    );
    await page.getByRole("button", { name: "Continuer", exact: true }).click();
    await expect(page.locator(".chance-dialog")).toHaveCount(0);
    room.send([
      {
        type: "MoneyTransferred",
        from: seat,
        to: null,
        amount: 50_000,
        reason: "Tax",
      },
    ]);
    await expect(
      page.locator('.chance-dialog[data-moment="tax"][open]'),
    ).toBeVisible();
    await page.clock.runFor(4000);
    await expect(page.locator("#chance-title")).toHaveText(
      "Paiement des impôts",
    );
    await expect(page.locator(".chance-impact")).toContainText("50 k");
    await page.screenshot({ path: `.local/verification/tax-seat-${seat}.png` });
    await page.clock.runFor(2100);
    await expect(page.locator(".chance-dialog")).toHaveCount(0);
  }
  room.send([
    { type: "CardDrawn", seat: 1, card: "Guardian Angel", kept: true },
  ]);
  await expect(page.locator(".chance-dialog[open]")).toBeVisible();
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(page.locator(".chance-dialog")).toHaveCount(0);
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
  await expect(page.locator(".chance-dialog")).toHaveCount(0);
});

/** Record every move of the board and every surface that fades out. */
async function watchMotion(page: Page) {
  await page.addInitScript(() => {
    const seen = { board: [] as string[], leaving: [] as number[] };
    Object.assign(window, { seenMotion: seen });
    new MutationObserver((records) => {
      for (const { type, target, addedNodes } of records) {
        if (type === "attributes" && target instanceof HTMLElement)
          seen.board.push(target.dataset.boardMoving ?? "");
        for (const node of addedNodes)
          if (node instanceof HTMLElement && "leaving" in node.dataset)
            seen.leaving.push(
              ...node
                .getAnimations()
                .map((exit) => Number(exit.effect?.getTiming().duration)),
            );
      }
    }).observe(document, {
      subtree: true,
      childList: true,
      attributeFilter: ["data-board-moving"],
    });
  });
  return () =>
    page.evaluate(() => {
      const { seenMotion } = window as unknown as {
        seenMotion: { board: string[]; leaving: number[] };
      };
      const seen = structuredClone(seenMotion);
      seenMotion.board.length = 0;
      seenMotion.leaving.length = 0;
      return seen;
    });
}

const buildNext = (tile: number): GameEvent => ({
  type: "DecisionOpened",
  pending: {
    kind: "build",
    seat: 0,
    tile,
    maxLevel: 1,
    deadline: Date.now() + 60_000,
  },
});
const atlasPlays: GameEvent = {
  type: "TurnAdvanced",
  activeSeat: 1,
  round: 1,
  roundSeatsRemaining: [1],
};

test("the board keeps its place between linked decisions and only sheets move", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const motion = await watchMotion(page);
  const room = await decisionRoom(page);
  const layer = page.locator(".canvas-layer");
  await expect(layer).toHaveAttribute("data-scene-ready", "true");
  await expect(layer).toHaveAttribute("data-board-moving", "false");
  await motion();
  room.send([
    { type: "DecisionClosed" },
    { type: "PropertyBought", seat: 0, tile: 1, level: 0, amount: 60_000 },
    buildNext(1),
  ]);
  const build = page.locator('.decision-popup[data-kind="build"][open]');
  await expect(build).toBeVisible();
  // The first sheet left with a short fade, and nothing pushed the board.
  const linked = await motion();
  expect(linked.board).toEqual([]);
  expect(linked.leaving.length).toBeGreaterThan(0);
  for (const duration of linked.leaving) {
    expect(duration).toBeGreaterThanOrEqual(120);
    expect(duration).toBeLessThanOrEqual(200);
  }
  // A sheet slides in whole: at no moment does the board show through it.
  expect(
    await build.evaluate((sheet) =>
      sheet
        .getAnimations()
        .flatMap((entry) =>
          entry.effect instanceof KeyframeEffect
            ? entry.effect.getKeyframes()
            : [],
        )
        .some((frame) => "opacity" in frame),
    ),
  ).toBe(false);
  await expect(page.locator("[data-leaving]")).toHaveCount(0);
  // Once the turn has passed, the board comes back to the middle.
  room.send([{ type: "DecisionClosed" }, atlasPlays]);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  await expect.poll(async () => (await motion()).board).toContain("true");
  await expect(layer).toHaveAttribute("data-board-moving", "false");
});

test("reduced motion stops the board, the sheets and every panel", async ({
  page,
}) => {
  const motion = await watchMotion(page);
  const room = await decisionRoom(page);
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-scene-ready",
    "true",
  );
  /** Anything on screen that would still move or fade, but the turn timer. */
  const moving = () =>
    page.evaluate(() =>
      [...document.querySelectorAll("body, body *")]
        .filter((element) => !element.matches(".player-timer-fill"))
        .filter((element) =>
          ["", "::before", "::after"].some((part) => {
            const style = getComputedStyle(element, part || undefined);
            return [
              style.transitionDuration,
              style.transitionDelay,
              style.animationDuration,
              style.animationDelay,
            ].some((value) =>
              value.split(",").some((time) => Number.parseFloat(time) > 0),
            );
          }),
        )
        .map((element) => element.className),
    );
  expect(await moving()).toEqual([]);
  room.send([
    { type: "DecisionClosed" },
    {
      type: "DecisionOpened",
      pending: { kind: "roll", seat: 0, deadline: Date.now() + 60_000 },
    },
  ]);
  await expect(page.locator(".roll-button")).toBeVisible();
  expect(await moving()).toEqual([]);
  await clickBoardSpace(page, 5);
  await expect(page.locator(".city-card")).toBeVisible();
  expect(await moving()).toEqual([]);
  const seen = await motion();
  expect(seen.board).not.toContain("true");
  expect(seen.leaving).toEqual([]);
});

for (const { zoom, size } of [
  { zoom: 1, size: { width: 1280, height: 720 } },
  { zoom: 1.4, size: { width: 1440, height: 900 } },
  { zoom: 2, size: { width: 1280, height: 720 } },
])
  test(`a board at ${zoom * 100}% fills the window and shows the space being decided at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.addInitScript((boardZoom) => {
      localStorage.setItem(
        "polytour.settings.v1",
        JSON.stringify({ version: 1, locale: "fr", boardZoom }),
      );
    }, zoom);
    const room = await decisionRoom(page);
    const rail = await page.locator(".game-tools").boundingBox();
    const line = await page.locator(".player-roster").boundingBox();
    if (!rail || !line) throw new Error("Expected the match frame");
    // One space on each side of the board, and one at its far end.
    for (const tile of [1, 14, 21, 29]) {
      if (tile !== 1)
        room.send([
          { type: "DecisionClosed" },
          {
            type: "PropertyBought",
            seat: 0,
            tile,
            level: 0,
            amount: 60_000,
          },
          buildNext(tile),
        ]);
      const sheet = page.locator(
        `.decision-popup[data-kind="${tile === 1 ? "buy" : "build"}"][open]`,
      );
      await expect(sheet).toBeVisible();
      const [x, z] = tilePoint(tile, 0, 0);
      const spot = await boardScreenPoint(page, { x, y: LOT_TOP, z });
      const canvas = await page.locator(".canvas-layer canvas").boundingBox();
      expect(canvas).toEqual({ x: 0, y: 0, ...size });
      const card = await sheet.boundingBox();
      if (!card) throw new Error("Expected the decision sheet");
      expect(spot.x).toBeGreaterThan(rail.x + rail.width);
      expect(spot.x).toBeLessThan(size.width);
      expect(spot.y).toBeGreaterThan(line.y + line.height);
      expect(spot.y).toBeLessThan(size.height);
      expect(spot.x < card.x || spot.x > card.x + card.width).toBe(true);
    }
  });

test("a decision takes the place of the space being read", async ({ page }) => {
  const room = await decisionRoom(page);
  room.send([
    { type: "DecisionClosed" },
    {
      type: "DecisionOpened",
      pending: { kind: "roll", seat: 0, deadline: Date.now() + 60_000 },
    },
  ]);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  await clickBoardSpace(page, 5);
  await expect(page.locator(".city-card")).toBeVisible();
  room.send([
    { type: "DecisionClosed" },
    { type: "PropertyBought", seat: 0, tile: 1, level: 0, amount: 60_000 },
    buildNext(1),
  ]);
  await expect(page.locator(".decision-popup[open]")).toBeVisible();
  await expect(page.locator(".city-card")).toHaveCount(0);
  await page.locator(".decision-confirmation .button.quiet").click();
  room.send([{ type: "DecisionClosed" }, atlasPlays]);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  await expect(page.locator(".city-card")).toHaveCount(0);
});

test("focus returns to an open tool once the decision over it has closed", async ({
  page,
}) => {
  const room = await decisionRoom(page);
  room.send([{ type: "DecisionClosed" }, atlasPlays]);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  const journal = page.getByRole("button", { name: "Carnet de voyage" });
  await journal.focus();
  await page.keyboard.press("Enter");
  const close = page.getByRole("button", { name: "Fermer les outils" });
  await expect(close).toBeFocused();
  room.send([buildNext(1)]);
  await expect(page.locator("#decision-heading")).toBeFocused();
  await expect(close).not.toBeVisible();
  room.send([{ type: "DecisionClosed" }, atlasPlays]);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  await expect(close).toBeVisible();
  await expect(close).toBeFocused();
});

test("the player line keeps every cell and amount in place", async ({
  page,
}) => {
  const room = await decisionRoom(page, 1_000_000, undefined, [
    "Camille",
    "Atlas",
    "Noémie de Montmollin",
    "Bo",
  ]);
  const places = () =>
    page.locator(".player-card").evaluateAll((cells) =>
      cells.map((cell) => {
        const box = cell.getBoundingClientRect();
        const cash = cell.querySelector(".player-cash");
        return [box.x, box.width, cash?.getBoundingClientRect().x].map(
          (value) => Math.round(value ?? -1),
        );
      }),
    );
  await expect(page.locator(".player-card.active")).toHaveAttribute(
    "data-seat",
    "0",
  );
  const before = await places();
  expect(new Set(before.map(([, width]) => width)).size).toBe(1);
  room.send([
    { type: "DecisionClosed" },
    {
      type: "MoneyTransferred",
      from: 0,
      to: 1,
      amount: 999_000,
      reason: "Rent",
    },
    atlasPlays,
  ]);
  await expect(page.locator(".player-card.active")).toHaveAttribute(
    "data-seat",
    "1",
  );
  await expect(
    page.locator('.player-card[data-seat="0"] .player-cash'),
  ).toHaveText(/^1\s000$/);
  expect(await places()).toEqual(before);
});

test("an opponent's card is a note beside the board, one's own takes the stage", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const room = await decisionRoom(page);
  room.send([
    { type: "DecisionClosed" },
    atlasPlays,
    { type: "CardDrawn", seat: 1, card: "Windfall", kept: false },
  ]);
  const card = page.locator(".chance-dialog[open]");
  await expect(card).toBeVisible();
  await expect(page.locator(".chance-impact")).toHaveText(/^Atlas reçoit/);
  await expect(card.locator(".chance-art")).toBeVisible();
  const note = await card.evaluate((element) => ({
    modal: element.matches(":modal"),
    box: element.getBoundingClientRect().toJSON() as DOMRect,
    // The middle of the window still belongs to the board.
    board: document
      .elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)
      ?.matches("canvas"),
  }));
  expect(note.modal).toBe(false);
  expect(note.board).toBe(true);
  expect(note.box.width * note.box.height).toBeLessThan(1280 * 720 * 0.2);
  await page.getByRole("button", { name: "Continuer", exact: true }).click();
  await expect(card).toHaveCount(0);
  room.send([{ type: "CardDrawn", seat: 0, card: "Windfall", kept: false }]);
  await expect(card).toBeVisible();
  expect(await card.evaluate((element) => element.matches(":modal"))).toBe(
    true,
  );
  await expect(page.locator(".chance-impact")).not.toContainText("Camille");
});

test("a recovered balance is not announced as a gain", async ({ page }) => {
  const room = await decisionRoom(page, 1_000_000);
  const cell = page.locator('.player-card[data-seat="0"]');
  const chip = cell.locator(".cash-change-chip");
  room.send([
    {
      type: "MoneyTransferred",
      from: 0,
      to: 1,
      amount: 200_000,
      reason: "Rent",
    },
  ]);
  await expect(chip).toBeVisible();
  await expect(chip).toHaveText("-200 k");
  await expect(cell.locator(".player-cash")).toHaveText(/^800\s000$/);
  // The snapshot brings the money back: the balance changes, nothing is won.
  room.resync();
  await expect(cell.locator(".player-cash")).toHaveText(/^1\s000\s000$/);
  await expect(chip).not.toBeVisible();
  await expect(chip).toHaveText("-200 k");
});

const rollNext = (seat: 0 | 1): GameEvent => ({
  type: "DecisionOpened",
  pending: { kind: "roll", seat, deadline: Date.now() + 60_000 },
});

for (const size of DESKTOP_SIZES.slice(0, 3))
  test(`what waits under the board follows it beside a sheet at ${size.width}x${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    const room = await decisionRoom(page);
    const action = page.locator(".decision-compact");
    const underBoard = async (shown: string) => {
      await expect(action.locator(shown)).toBeVisible();
      const middle = await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 });
      const box = await action.boundingBox();
      if (!box) throw new Error("Expected the action under the board");
      expect(Math.abs(box.x + box.width / 2 - middle.x)).toBeLessThan(3);
      for (const sheet of await page.locator(".city-card").all()) {
        const card = await sheet.boundingBox();
        if (!card) throw new Error("Expected the card of the space");
        expect(box.x > card.x + card.width || box.x + box.width < card.x).toBe(
          true,
        );
      }
      return middle.x;
    };
    room.send([{ type: "DecisionClosed" }, rollNext(0)]);
    const alone = await underBoard(".roll-button");
    expect(Math.abs(alone - size.width / 2)).toBeLessThan(3);
    // The card of a space on the left stands on the right, and pushes the board.
    await clickBoardSpace(page, 5);
    await expect(page.locator(".city-card")).toBeVisible();
    expect(await underBoard(".roll-button")).toBeLessThan(alone - 40);
    room.draw();
    expect(await underBoard(".rng-wait")).toBeLessThan(alone - 40);
  });

test("the board beside a decision answers the first press", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await decisionRoom(page);
  const sheet = page.locator(".decision-popup[open]");
  const resume = page.getByRole("button", { name: /Reprendre le choix/ });
  // The sea around the board is no answer: the sheet stays.
  await page.mouse.click(200, 660);
  await expect(sheet).toBeVisible();
  // One press reads the other space; the decision waits beside it.
  await page.getByRole("radio", { name: /^1 maison ·/ }).click();
  await clickBoardSpace(page, 14);
  await expect(page.locator(".city-card-dialog[open]")).toContainText(
    /case 15 sur 32/,
  );
  await expect(sheet).toHaveCount(0);
  await expect(resume).toBeVisible();
  // The next press looks at another space, then closing brings nothing back.
  await clickBoardSpace(page, 5);
  await expect(page.locator(".city-card-dialog[open]")).toContainText(
    /case 6 sur 32/,
  );
  await page.keyboard.press("Escape");
  await expect(page.locator(".city-card-dialog")).toHaveCount(0);
  await resume.click();
  await expect(sheet).toBeVisible();
  await expect(page.getByRole("radio", { name: /^1 maison ·/ })).toBeChecked();
});

test("a game can be played on the keys without losing the focus", async ({
  page,
}) => {
  const room = await decisionRoom(page);
  const place = () =>
    page.evaluate(() => document.activeElement?.tagName.toLowerCase());
  // The title of the sheet has the focus; the arrows already choose.
  await expect(page.locator("#decision-heading")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  const house = page.getByRole("radio", { name: /^1 maison ·/ });
  await expect(house).toBeFocused();
  await expect(house).toBeChecked();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("radio", { name: /^Terrain ·/ })).toBeChecked();
  // The arrows go round, and stop on a locked level to read its reason.
  await page.keyboard.press("End");
  await expect(page.getByRole("radio", { name: /^Hôtel/ })).toBeFocused();
  await expect(page.getByRole("tooltip")).toContainText("tour complet");
  await expect(page.getByRole("radio", { name: /^Terrain ·/ })).toBeChecked();
  expect(room.intents).toEqual([]);
  // The turn passes with nothing to answer, then comes back.
  room.send([{ type: "DecisionClosed" }, atlasPlays, rollNext(1)]);
  await expect(page.locator(".decision-popup")).toHaveCount(0);
  await expect.poll(place).not.toBe("body");
  room.send([
    { type: "DecisionClosed" },
    { ...atlasPlays, activeSeat: 0, roundSeatsRemaining: [0, 1] },
    rollNext(0),
  ]);
  const roll = page.getByRole("button", { name: "Lancer les dés" });
  await expect(roll).toBeFocused();
  // A tool gives the focus back to its button, one Tab away from the dice.
  const journal = page.getByRole("button", { name: "Carnet de voyage" });
  await journal.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(journal).toBeFocused();
  await roll.focus();
  await page.keyboard.press("Enter");
  await expect.poll(() => room.intents.length).toBe(1);
  expect(JSON.parse(room.intents[0]).action).toEqual({ type: "Roll" });
});

for (const motion of ["no-preference", "reduce"] as const)
  test(`a purchase is celebrated in the picture of the sheet with motion ${motion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    const room = await decisionRoom(page);
    await page.getByRole("radio", { name: /^1 maison ·/ }).click();
    await expect(page.locator('[data-taken="true"]')).toHaveCount(0);
    await page.locator(".decision-confirm").click();
    // The answer leaves at once: nothing waits for the picture.
    await expect.poll(() => room.intents.length).toBe(1);
    const sheet = page.locator(".decision-popup[open]");
    await expect(sheet).toHaveAttribute("data-taken", "true");
    // The flag stands on the lot in both cases.
    await expect(sheet.locator(".lot-flag")).toHaveCount(1);
    const playing = await sheet.evaluate((element) =>
      ["lot-building", "lot-flag", "lot-dust"].map((part) => {
        const style = getComputedStyle(
          element.querySelector(`.${part}`) ?? element,
        );
        const seconds = (value: string) => Number.parseFloat(value);
        return {
          name: style.animationName,
          end: seconds(style.animationDuration) + seconds(style.animationDelay),
        };
      }),
    );
    if (motion === "reduce") {
      expect(playing.map(({ end }) => end)).toEqual([0, 0, 0]);
    } else {
      expect(playing.map(({ name }) => name)).toEqual([
        "payoff-land",
        "payoff-plant",
        "payoff-dust",
      ]);
      for (const { end } of playing) expect(end).toBeLessThan(0.5);
    }
    // The next event does not wait for it either.
    room.send([
      { type: "DecisionClosed" },
      { type: "PropertyBought", seat: 0, tile: 1, level: 1, amount: 90_000 },
      atlasPlays,
    ]);
    await expect(sheet).toHaveCount(0);
    await expect(page.locator("[data-leaving]")).toHaveCount(0);
  });

test("no drawing is cut by its frame", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const room = await decisionRoom(page, 2_000_000, (state) => ({
    ...state,
    properties: state.properties.map((property) =>
      property.tile === 9
        ? { ...property, owner: 1, level: 3 }
        : property.tile === 14
          ? { ...property, owner: 0, level: 0 }
          : property.tile === 21
            ? { ...property, owner: 1, level: 4 }
            : property,
    ),
  }));
  /** The drawn shapes that leave the picture: scenery and shadows may. */
  const cut = (pictures: string) =>
    page.locator(pictures).evaluateAll((drawings) =>
      drawings.flatMap((drawing, index) => {
        const frame = drawing.getBoundingClientRect();
        if (!frame.width) return [`${index}: not shown`];
        return [
          ...drawing.querySelectorAll<SVGGraphicsElement>(
            "path, ellipse, circle, rect, polygon, text",
          ),
        ]
          .filter(
            (shape) =>
              !shape.closest("[data-scenery], defs") &&
              !shape.getAttribute("fill")?.startsWith("rgb(21 25 30"),
          )
          .filter((shape) => {
            const box = shape.getBoundingClientRect();
            return (
              box.left < frame.left - 1 ||
              box.right > frame.right + 1 ||
              box.top < frame.top - 1 ||
              box.bottom > frame.bottom + 1
            );
          })
          .map(
            (shape) =>
              `${index}: ${shape.tagName} ${shape.getAttribute("class") ?? shape.getAttribute("d")?.slice(0, 24) ?? ""} ${shape.getAttribute("fill")}`,
          );
      }),
    );
  await expect(page.locator(".decision-popup svg.place-scene")).toBeVisible();
  expect(await cut(".decision-popup svg.place-scene")).toEqual([]);
  room.send([{ type: "DecisionClosed" }, rollNext(0)]);
  // Every corner, a Chance space, taxes, a beach and three states of a city.
  for (const tile of [0, 8, 16, 24, 12, 30, 14, 9, 21, 2]) {
    await clickBoardSpace(page, tile);
    await expect(page.locator(".city-card-dialog[open]")).toContainText(
      `case ${tile + 1} sur 32`,
    );
    expect(await cut(".city-card svg.place-scene"), `space ${tile}`).toEqual(
      [],
    );
    await page.keyboard.press("Escape");
    await expect(page.locator(".city-card-dialog")).toHaveCount(0);
  }
  await page
    .getByRole("button", { name: "Comment jouer", exact: true })
    .click();
  const cards = page.locator("svg.luck-card-thumb");
  await expect(cards).toHaveCount(25);
  expect(await cut("svg.luck-card-thumb")).toEqual([]);
});
