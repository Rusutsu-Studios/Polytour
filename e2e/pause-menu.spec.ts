import {
  expect,
  type Locator,
  type Page,
  type Route,
  type WebSocketRoute,
} from "@playwright/test";
import {
  BOARD_HALF,
  facingPlayer,
  LAWN_TOP,
  LOT_TOP,
  tilePoint,
} from "../src/client/scene/board-layout.js";
import {
  DICE_REST,
  DIE_WIDTH,
  TOTAL_SIZE,
} from "../src/client/scene/town-layout.js";
import { DECISION_TIMING } from "../src/shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
  type Seat,
  toPublic,
} from "../src/shared/engine/index.js";
import {
  PROTOCOL_VERSION,
  RoomConfigSchema,
  type ServerMessage,
} from "../src/shared/protocol/index.js";
import {
  DEBUG_PING_REQUEST,
  DEBUG_PING_RESPONSE,
  type RoomDiagnostics,
} from "../src/shared/protocol/room-diagnostics.js";
import {
  boardScreenPoint,
  clickBoardSpace,
  expectQuarterTurn,
  QUARTER_DRAG,
} from "./board-interactions.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { chooseLanguage } from "./language.js";
import { test } from "./test.js";

test.use({ lowGraphics: true });

type ProbeResponse = NonNullable<Parameters<Route["fulfill"]>[0]>;
const PROBE_BODY = "polytour-connection-probe-v1";
const FRANKFURT_PROBE = {
  status: 200,
  contentType: "text/plain",
  body: PROBE_BODY,
  headers: { "cf-ray": "0123456789abcdef-FRA" },
} satisfies ProbeResponse;
const ZURICH_PROBE = {
  ...FRANKFURT_PROBE,
  headers: { "cf-ray": "fedcba9876543210-ZRH" },
} satisfies ProbeResponse;
const FRANKFURT_ROOM = {
  worker: {
    worker: "polytour",
    hostname: "127.0.0.1",
    runtime: "cloudflare",
    cloudflare: {
      colo: "FRA",
      location: "Frankfurt, Germany",
      region: "Europe",
    },
  },
  room: {
    className: "GameRoom",
    storage: "sqlite",
    location: null,
    jurisdiction: "eu",
  },
  peers: [
    {
      seat: 0,
      colo: "FRA",
      location: "Frankfurt, Germany",
      region: "Europe",
    },
    {
      seat: 1,
      colo: "IAD",
      location: "Ashburn, United States",
      region: "North America",
    },
  ],
} satisfies RoomDiagnostics;

type MatchFixtureOptions = {
  roomDiagnostics?: () => RoomDiagnostics;
  observePongs?: boolean;
  flatBoard?: boolean;
  realClock?: boolean;
  lastRoll?: PublicState["lastRoll"];
  /** One human against three bots. */
  solo?: boolean;
};

const workerHealthRequests = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const requests: string[] = [];
  workerHealthRequests.set(page, requests);
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/health")
      requests.push(request.url());
  });
  await page.route("**/api/health**", (route) => route.abort());
});
test.afterEach(async ({ page }) => {
  expect(workerHealthRequests.get(page)).toEqual([]);
});

function diagnosticValue(panel: Locator, label: string) {
  return panel.getByText(label, { exact: true }).locator("..").locator("dd");
}

async function expectSharedPing(
  panel: Locator,
  point: string,
  badge = ".match-network",
) {
  // Both views can refresh between independent DOM reads. Compare one render.
  await expect
    .poll(() =>
      panel.evaluate(
        (element, { entry, selector }) => {
          const latency = element.querySelector('[role="status"]')?.textContent;
          return (
            /^\d+ ms$/.test(latency ?? "") &&
            document.querySelector(selector)?.textContent ===
              `${entry} · ${latency}`
          );
        },
        { entry: point, selector: badge },
      ),
    )
    .toBe(true);
}

/**
 * The music asks a room for its time whenever it likes, counted from the opening of
 * the page. The proof of life of a page that returns carries the time of day.
 */
function isMusicPing(raw: string) {
  if (!raw.startsWith("{")) return false;
  const { type, t = 0 } = JSON.parse(raw) as { type: string; t?: number };
  return type === "ping" && t < Date.UTC(2020, 0);
}

/** Deterministic authoritative frames; no room or gameplay action is sent to the Worker. */
async function enterMatch(page: Page, options: MatchFixtureOptions = {}) {
  const now = Date.now();
  const initial = toPublic(
    createGame(
      {
        ...DEFAULT_GAME_CONFIG,
        gameId: "pause-menu-fixture",
        decisionSeconds: 60,
      },
      [0, 1, 2, 3].map((seat) => ({
        playerId: `fixture-player-${seat}`,
        name: ["Camille", "Milo", "Sora", "Atlas"][seat],
        control:
          seat < (options.solo ? 1 : 2) ? ("human" as const) : ("bot" as const),
        seat: seat as Seat,
      })),
      35,
      { now },
    ).state,
  );
  let pause: PublicState["pause"] = null;
  const snapshot: PublicState = {
    ...initial,
    activeSeat: 0,
    lastRoll: options.lastRoll ?? initial.lastRoll,
    pending: { kind: "roll", seat: 0, deadline: now + 60_000 },
  };
  let socket: WebSocketRoute | undefined;
  let connections = 0;
  let sequence = 0;
  const messages: string[] = [];
  const debugPings: WebSocketRoute[] = [];
  let metadataRequests = 0;
  await page.route("**/api/rooms", (route) =>
    route.fulfill({
      status: 201,
      json: {
        roomCode: "ABCD35",
        seat: 0,
        token: "pause-menu-test-capability-not-real",
      },
    }),
  );
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    socket = ws;
    connections += 1;
    ws.onMessage((raw) => {
      if (isMusicPing(String(raw))) return;
      messages.push(String(raw));
      if (String(raw) === DEBUG_PING_REQUEST) {
        debugPings.push(ws);
        return;
      }
      const message = JSON.parse(String(raw)) as { type: string; t?: number };
      // A page back from a sleep or a new network checks that the room answers.
      if (message.type === "ping")
        ws.send(
          JSON.stringify({
            type: "pong",
            t: message.t ?? 0,
            serverNow: Date.now(),
          } satisfies ServerMessage),
        );
      if (message.type === "debug-info") {
        metadataRequests += 1;
        if (options.roomDiagnostics) {
          ws.send(
            JSON.stringify({
              type: "room-diagnostics",
              value: options.roomDiagnostics(),
            } satisfies ServerMessage),
          );
        }
      }
      if (message.type === "sync") {
        const welcome: ServerMessage = {
          type: "welcome",
          protocolVersion: PROTOCOL_VERSION,
          you: { seat: 0, member: null },
          seq: sequence,
          snapshot: { ...snapshot, pause },
          randomness: null,
          ...(options.roomDiagnostics ? { roomDebugVersion: 1 } : {}),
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
            seats: snapshot.players.map((player) => ({
              seat: player.seat,
              name: player.name,
              control: player.control,
              online: player.seat === 0,
              controller: null,
              pawn: null,
            })),
          },
        };
        ws.send(JSON.stringify(welcome));
      }
    });
  });
  // Track timers before the shared home/match probe creates its first cadence.
  if (!options.realClock) await page.clock.install({ time: Date.now() });
  await page.goto("/?debug");
  if (options.observePongs) {
    // The route mock is installed during navigation; observe it before joining.
    await page.evaluate((pong) => {
      const NativeSocket = window.WebSocket;
      let received = 0;
      window.WebSocket = class extends NativeSocket {
        constructor(url: string | URL, protocols?: string | string[]) {
          super(url, protocols);
          this.addEventListener("message", (event) => {
            if (event.data !== pong) return;
            received += 1;
            document.documentElement.dataset.roomPongsReceived =
              String(received);
          });
        }
      };
    }, DEBUG_PING_RESPONSE);
  }
  await page.getByLabel("Votre nom de joueur").fill("Camille");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(".player-card")).toHaveCount(4);
  if (options.flatBoard) {
    await expect(page.locator(".flat-board")).toBeVisible();
  } else {
    await expect(page.locator(".canvas-layer")).toHaveAttribute(
      "data-scene-ready",
      "true",
    );
  }
  await expect(
    page.getByRole("button", { name: "Lancer les dés", exact: true }),
  ).toBeEnabled();
  return {
    snapshot,
    messages,
    connections: () => connections,
    metadataRequests: () => metadataRequests,
    pingRequests: () => debugPings.length,
    pong(index: number) {
      const pingSocket = debugPings[index];
      if (!pingSocket) throw new Error(`No fixture ping at index ${index}`);
      pingSocket.send(DEBUG_PING_RESPONSE);
    },
    /** What the next connection finds: a match that waited for its players. */
    pauseWhileAway() {
      pause = {
        kind: "paused",
        requestedBy: 0,
        startedAt: now + 1_000,
        unattended: true,
      };
    },
    async disconnect() {
      if (!socket) throw new Error("Expected an open match socket");
      await socket.close({ code: 1011, reason: "Fixture reconnect" });
    },
    send(events: GameEvent[]) {
      if (!socket) throw new Error("Expected an open match socket");
      const fromSeq = sequence + 1;
      sequence += events.length;
      socket.send(
        JSON.stringify({ type: "events", fromSeq, toSeq: sequence, events }),
      );
    },
  };
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "Jeu", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
}

async function freezeClock(page: Page) {
  // A loaded runner can outrun the margin; retry from a fresh reading.
  for (let attempt = 0; ; attempt += 1) {
    const now = await page.evaluate(() => Date.now());
    try {
      await page.clock.pauseAt(now + 1000);
      break;
    } catch (error) {
      if (attempt >= 4) throw error;
    }
  }
  // The jump may have started a network check. Requests leave in order, so the
  // test has counted it by the time this later one is answered.
  await page.evaluate(async () => {
    await (await fetch("/favicon.svg", { cache: "no-store" })).text();
  });
}

async function completeProbe(page: Page, trigger: () => Promise<unknown>) {
  const response = page.waitForResponse(
    (value) => new URL(value.url()).pathname === "/connection-probe.txt",
  );
  await trigger();
  await (await response).finished();
}

async function setBrowserOnline(page: Page, online: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(navigator, "onLine", { configurable: true, value });
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  }, online);
}

async function setDocumentVisibility(page: Page, visible: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: !value,
    });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: value ? "visible" : "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, visible);
}

for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
  test(`home network status opens shared Debug without a room at ${viewport.width}`, async ({
    page,
  }) => {
    const roomRequests: string[] = [];
    const sockets: string[] = [];
    let probes = 0;
    page.on("request", (request) => {
      if (new URL(request.url()).pathname.startsWith("/api/rooms"))
        roomRequests.push(request.url());
    });
    page.on("websocket", (socket) => {
      if (new URL(socket.url()).pathname.startsWith("/ws/room/"))
        sockets.push(socket.url());
    });
    await page.route("**/connection-probe.txt**", (route) => {
      probes += 1;
      return route.fulfill(FRANKFURT_PROBE);
    });
    await page.setViewportSize(viewport);
    await page.clock.install({ time: Date.now() });
    await page.goto("/?debug");
    const badge = page.locator(".lobby-network");
    await expect(badge).toHaveAccessibleName("Débogage réseau");
    await expect(badge).toHaveText(/^FRA · \d+ ms$/);
    await expect(page.locator(".lobby-credit")).toContainText(
      "Créé par Poli & GJJS",
    );
    await freezeClock(page);
    const beforeOpening = probes;
    await badge.press("Enter");
    const modal = page.locator(".pause-dialog");
    const panel = modal.locator(".pause-debug");
    await expect(
      modal.getByRole("tab", { name: "Débogage", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expectSharedPing(panel, "FRA", ".lobby-network");
    expect(probes).toBe(beforeOpening);
    await page.screenshot({
      path: `.local/verification/home-network-${viewport.width}.png`,
    });
    await expect(
      diagnosticValue(panel, "Point d’entrée Cloudflare"),
    ).toContainText("Frankfurt, Germany");
    await expect(diagnosticValue(panel, "Région")).toHaveText("Europe");
    await expect(diagnosticValue(panel, "Hôte")).toHaveText("127.0.0.1");
    await expect(
      modal.locator(
        ".pause-menu-actions, .pause-request, .pause-vote, .pause-note, .pause-debug-bank, .room-debug-route",
      ),
    ).toHaveCount(0);
    await expect(modal).not.toHaveAttribute("aria-describedby", /.+/);
    await expect(
      panel.getByText("Connexion de la partie", { exact: true }),
    ).toHaveCount(0);
    await completeProbe(page, () => page.clock.runFor(5000));
    expect(probes).toBe(beforeOpening + 1);
    await expectSharedPing(panel, "FRA", ".lobby-network");
    await modal.getByLabel("Langue", { exact: true }).selectOption("en");
    await modal.getByRole("tab", { name: "Debug", exact: true }).click();
    await expect(badge).toHaveAccessibleName("Network debug");
    await expectSharedPing(panel, "FRA", ".lobby-network");
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
    await expect(badge).toBeFocused();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    expect(roomRequests).toEqual([]);
    expect(sockets).toEqual([]);
    expect(
      await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
    ).toBeNull();
  });
}

test("the match network button opens Debug directly without requesting a multiplayer pause", async ({
  page,
}) => {
  await page.route("**/connection-probe.txt**", (route) =>
    route.fulfill(FRANKFURT_PROBE),
  );
  const match = await enterMatch(page, {
    roomDiagnostics: () => FRANKFURT_ROOM,
  });
  await freezeClock(page);
  const badge = page.locator(".match-network");
  await expect(badge).toHaveAccessibleName("Débogage réseau");
  await badge.press("Enter");
  const modal = page.locator(".pause-dialog");
  await expect(
    modal.getByRole("tab", { name: "Débogage", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expectSharedPing(modal.locator(".pause-debug"), "FRA");
  // Debug is active on mount; development StrictMode may mount it twice.
  await expect.poll(() => match.metadataRequests()).toBeGreaterThanOrEqual(1);
  await expect.poll(() => match.pingRequests()).toBe(match.metadataRequests());
  await expect(modal.locator(".room-debug-route")).toContainText("GameRoom");
  const previousTime = await page.locator(".match-clock").innerText();
  await page.clock.runFor(1000);
  await expect(page.locator(".match-clock")).not.toHaveText(previousTime);
  // Opened from its badge, it never leads to a menu nobody asked for.
  await expect(modal.locator(".pause-back")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(modal).toHaveCount(0);
  await expect(badge).toBeFocused();
  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync", ...Array(match.metadataRequests()).fill("debug-info")]);
  expect(match.connections()).toBe(1);
});

test("opening a multiplayer pause menu keeps clocks and authoritative updates running without losing modal focus", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const match = await enterMatch(page);
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  const modal = page.locator(".pause-dialog");
  const continueButton = modal.getByRole("button", {
    name: "Continuer",
    exact: true,
  });
  await expect(modal).toBeVisible();
  await expect(modal).not.toContainText(
    /The game keeps running|La partie continue/,
  );
  await expect(modal).not.toHaveAttribute("aria-describedby", /.+/);
  await expect(continueButton).toBeFocused();
  const settingsGear = modal.getByRole("button", {
    name: "Réglages",
    exact: true,
  });
  await expect(settingsGear).toHaveText("Réglages");
  await expect(settingsGear.locator("svg + span")).toBeVisible();
  await expect(settingsGear.locator("svg")).toBeVisible();
  await page.screenshot({ path: ".local/verification/pause-menu.png" });
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    await expect(settingsGear.locator("svg + span")).toBeVisible();
    await page.screenshot({
      path: `.local/verification/pause-menu-settings-fr-${viewport.width}.png`,
    });
  }
  const previousTime = await page.locator(".match-clock").innerText();
  await expect
    .poll(() => page.locator(".match-clock").innerText())
    .not.toBe(previousTime);
  match.send([
    { type: "CardDrawn", seat: 0, card: "Windfall", kept: false },
    {
      type: "MoneyTransferred",
      from: null,
      to: 0,
      amount: 150_000,
      reason: "Windfall",
    },
    {
      type: "DecisionOpened",
      pending: {
        kind: "buy",
        seat: 0,
        tile: 1,
        maxLevel: 2,
        deadline: Date.now() + 60_000,
      },
    },
  ]);
  await expect(page.locator(".chance-dialog[open]")).toHaveCount(0);
  await expect(page.locator(".decision-popup[open]")).toHaveCount(0);
  await expect(continueButton).toBeFocused();
  await expect(
    page.locator('.player-card[data-seat="0"] .player-cash'),
  ).toContainText(/2\s150\s000/, {
    timeout:
      DECISION_TIMING.cardAnimation + DECISION_TIMING.moneyAnimation + 2_000,
  });
  await expect(continueButton).toBeFocused();
  await continueButton.click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator(".decision-popup[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Menu pause", exact: true }),
  ).toBeFocused();
  expect(match.connections()).toBe(1);
  expect(
    match.messages.map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync"]);
  expect(errors).toEqual([]);
});

test("a solo player whose connection dropped finds the match paused, and closing the menu resumes it", async ({
  page,
}) => {
  const match = await enterMatch(page, { solo: true });
  const resumes = () =>
    match.messages.filter((raw) => raw.includes("ResumeGame")).length;
  match.pauseWhileAway();
  await match.disconnect();
  await expect.poll(() => match.connections()).toBe(2);
  const menu = page.locator(".pause-dialog");
  await expect(menu).toContainText(
    "La partie s’est mise en pause, car il n’y avait plus personne.",
  );
  await expect(
    menu.getByRole("button", { name: "Reprendre la partie" }),
  ).toBeFocused();
  expect(resumes()).toBe(0);
  await menu.getByRole("button", { name: "Quitter", exact: true }).click();
  await expect(menu).toContainText(
    "La partie vous attendra en pause pendant 7 jours.",
  );
  await menu.getByRole("button", { name: "Rester dans la partie" }).click();
  await menu.getByRole("button", { name: "Revenir au plateau" }).click();
  await expect(menu).toHaveCount(0);
  await expect.poll(resumes).toBe(1);
});

test("settings tabs stay local, keyboard navigation and desktop layouts remain usable", async ({
  page,
}) => {
  let probeRequests = 0;
  await page.route("**/connection-probe.txt**", (route) => {
    probeRequests += 1;
    return route.fulfill(FRANKFURT_PROBE);
  });
  const match = await enterMatch(page);
  const roomCredentials = await page.evaluate(() =>
    sessionStorage.getItem("polytour-room-v1"),
  );
  await openSettings(page);
  const game = page.getByRole("tab", { name: "Jeu", exact: true });
  const video = page.getByRole("tab", { name: "Vidéo", exact: true });
  await game.focus();
  await game.press("ArrowRight");
  await expect(video).toBeFocused();
  await expect(video).toHaveAttribute("aria-selected", "true");
  const graphics = page.locator(".pause-dialog .graphics-quality");
  await expect(graphics).toHaveAccessibleName("Graphismes");
  const highGraphics = graphics.getByRole("radio", {
    name: "Élevé",
    exact: true,
  });
  const lowGraphics = graphics.getByRole("radio", {
    name: "Faible",
    exact: true,
  });
  await expect(graphics.getByRole("radio")).toHaveCount(4);
  await expect(lowGraphics).toBeChecked();
  await highGraphics.press("Space");
  await expect(highGraphics).toBeChecked();
  await expect(lowGraphics).not.toBeChecked();
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-low-graphics",
    "false",
  );
  await lowGraphics.press("Space");
  await expect(lowGraphics).toBeChecked();
  await expect(highGraphics).not.toBeChecked();
  await expect(page.locator(".canvas-layer")).toHaveAttribute(
    "data-low-graphics",
    "true",
  );
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("polytour.settings.v1") ?? "null"),
    ),
  ).toMatchObject({ graphics: "low" });
  // Only Potato PC and the 2D board go without animations.
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await graphics
    .getByRole("radio", { name: "Potato PC", exact: true })
    .press("Space");
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "true",
  );
  await lowGraphics.press("Space");
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await game.click();
  await page
    .getByRole("button", { name: "Zoomer le plateau", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Vue par défaut", exact: true })
    .click();
  await expect(page.getByLabel("Vitesse des animations")).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /Terminer l’animation|Passer l’animation/,
    }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "Audio", exact: true }).click();
  await expect(page.getByRole("tabpanel").getByRole("slider")).toHaveCount(2);
  for (const viewport of DESKTOP_SIZES) {
    await page.setViewportSize(viewport);
    await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
    const layout = await page.locator(".pause-dialog").evaluate((element) => {
      const rect = element.getBoundingClientRect();
      return {
        top: rect.top,
        left: rect.left,
        right: rect.right,
        bottom: rect.bottom,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
      };
    });
    expect(layout.top).toBeGreaterThanOrEqual(0);
    expect(layout.left).toBeGreaterThanOrEqual(0);
    expect(layout.right).toBeLessThanOrEqual(viewport.width);
    expect(layout.bottom).toBeLessThanOrEqual(viewport.height);
    expect(layout.scrollWidth).toBe(viewport.width);
    expect(layout.scrollHeight).toBe(viewport.height);
    await page.screenshot({
      path: `.local/verification/pause-settings-${viewport.width}.png`,
    });
  }
  await page
    .locator(".pause-dialog")
    .getByLabel("Langue", { exact: true })
    .selectOption("en");
  await expect(
    page.getByRole("tab", { name: "Video", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("tab", { name: "Video", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("tab", { name: "Debug", exact: true }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Video", exact: true }).click();
  await expect(graphics).toHaveAccessibleName("Graphics");
  await expect(
    graphics.getByRole("radio", { name: "Low", exact: true }),
  ).toBeChecked();
  await expect(
    graphics.getByRole("radio", { name: "High", exact: true }),
  ).not.toBeChecked();
  await page.keyboard.press("Escape");
  const settings = page
    .locator(".pause-dialog")
    .getByRole("button", { name: "Settings", exact: true });
  await expect(settings).toHaveText("Settings");
  await expect(settings.locator("svg + span")).toBeVisible();
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    await expect(settings.locator("svg + span")).toBeVisible();
    await page.screenshot({
      path: `.local/verification/pause-menu-settings-en-${viewport.width}.png`,
    });
  }
  await expect(
    page
      .locator(".pause-dialog")
      .getByRole("button", { name: "Settings", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Pause menu", exact: true }),
  ).toBeFocused();
  expect(match.connections()).toBe(1);
  expect(probeRequests).toBeGreaterThanOrEqual(1);
  expect(match.metadataRequests()).toBe(0);
  expect(match.pingRequests()).toBe(0);
  expect(
    await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
  ).toBe(roomCredentials);
});

test("Cloudflare HTTP ping refreshes every five seconds throughout a visible online match", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    let aborts = 0;
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes("/connection-probe.txt")) {
        init?.signal?.addEventListener(
          "abort",
          () => {
            aborts += 1;
            document.documentElement.dataset.debugPingAborts = String(aborts);
          },
          { once: true },
        );
      }
      return originalFetch(input, init);
    };
  });
  let requests = 0;
  let response: ProbeResponse | null = FRANKFURT_PROBE;
  const probeURLs: string[] = [];
  await page.route("**/connection-probe.txt**", (route) => {
    requests += 1;
    probeURLs.push(route.request().url());
    if (response) return route.fulfill(response);
    // A held measurement lets suspension and leaving exercise cancellation.
  });
  const match = await enterMatch(page);
  const badge = page.locator(".match-network");
  await expect(badge).toHaveText(/^FRA · \d+ ms$/);
  await freezeClock(page);
  const initialRequests = requests;
  await completeProbe(page, () => page.clock.runFor(5000));
  await expect.poll(() => requests).toBe(initialRequests + 1);
  await expect(badge).toHaveText(/^FRA · \d+ ms$/);
  await openSettings(page);
  await completeProbe(page, () => page.clock.runFor(5000));
  await expect.poll(() => requests).toBe(initialRequests + 2);
  await expect(badge).toHaveText(/^FRA · \d+ ms$/);
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  await completeProbe(page, () => page.clock.runFor(5000));
  await expect.poll(() => requests).toBe(initialRequests + 3);
  await expect(badge).toHaveText(/^FRA · \d+ ms$/);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  const debugPanel = page.locator(".pause-debug");
  const status = debugPanel.getByRole("status");
  await expect(status).toHaveText(/^\d+ ms$/);
  await expectSharedPing(debugPanel, "FRA");
  await expect(page.locator(".room-debug-route")).toContainText(
    "Informations de la salle indisponibles.",
  );
  await expect(page.locator(".room-debug-chart")).toHaveCount(0);
  expect(new URL(probeURLs[0]).pathname).toBe("/connection-probe.txt");
  await expect(debugPanel).toHaveAttribute("data-runtime", "cloudflare");
  await expect(debugPanel).toContainText("Ping Cloudflare");
  await expect(
    diagnosticValue(debugPanel, "Point d’entrée Cloudflare"),
  ).toContainText("FRA");
  await expect(
    diagnosticValue(debugPanel, "Point d’entrée Cloudflare"),
  ).toContainText("Frankfurt, Germany");
  await expect(diagnosticValue(debugPanel, "Région")).toHaveText("Europe");
  await expect(diagnosticValue(debugPanel, "Service de jeu")).toHaveText(
    "polytour",
  );
  await expect(diagnosticValue(debugPanel, "Hôte")).toHaveText("127.0.0.1");
  await expect(
    diagnosticValue(debugPanel, "Connexion de la partie"),
  ).toHaveText("Connectée");
  await page.screenshot({ path: ".local/verification/pause-debug.png" });
  for (const viewport of [...DESKTOP_SIZES, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    // Resizing clears the WebGL buffer; let the paused animation clock redraw it.
    await page.clock.runFor(250);
    const layout = await page.locator(".pause-dialog").evaluate((element) => {
      const rect = element.getBoundingClientRect();
      const body = element.querySelector(".pause-dialog-body");
      return {
        left: rect.left,
        right: rect.right,
        width: document.documentElement.scrollWidth,
        bodyWidth: body?.clientWidth,
        bodyScrollWidth: body?.scrollWidth,
      };
    });
    expect(layout.left).toBeGreaterThanOrEqual(0);
    expect(layout.right).toBeLessThanOrEqual(viewport.width);
    expect(layout.width).toBe(viewport.width);
    expect(layout.bodyScrollWidth).toBe(layout.bodyWidth);
    await page.screenshot({
      path: `.local/verification/pause-debug-${viewport.width}.png`,
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  response = { status: 503, body: "fixture-unavailable" };
  const beforeFailure = requests;
  await completeProbe(page, () => page.clock.runFor(5000));
  await expect.poll(() => requests).toBe(beforeFailure + 1);
  await expect(status).toHaveText("Indisponible");
  response = null;
  const beforeHeld = requests;
  await page.clock.runFor(5000);
  await expect.poll(() => requests).toBe(beforeHeld + 1);
  const aborts = () =>
    page
      .locator("html")
      .evaluate((element) =>
        Number((element as HTMLElement).dataset.debugPingAborts ?? "0"),
      );
  const beforeClosing = await aborts();
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  await page
    .getByRole("button", { name: "Revenir au plateau", exact: true })
    .click();
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  expect(await aborts()).toBe(beforeClosing);
  await setDocumentVisibility(page, false);
  await expect.poll(aborts).toBe(beforeClosing + 1);
  const whileHidden = requests;
  await page.clock.runFor(20_000);
  expect(requests).toBe(whileHidden);
  await setDocumentVisibility(page, true);
  await expect.poll(() => requests).toBe(whileHidden + 1);
  await setBrowserOnline(page, false);
  await expect.poll(aborts).toBe(beforeClosing + 2);
  const whileOffline = requests;
  await page.clock.runFor(20_000);
  expect(requests).toBe(whileOffline);
  response = FRANKFURT_PROBE;
  await setBrowserOnline(page, true);
  await expect.poll(() => requests).toBe(whileOffline + 1);
  await expect(badge).toHaveText(/^FRA · \d+ ms$/);
  response = null;
  await setBrowserOnline(page, true);
  await expect.poll(() => requests).toBe(whileOffline + 2);
  const beforeLeaving = requests;
  response = FRANKFURT_PROBE;
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.getByRole("button", { name: "Quitter", exact: true }).click();
  await page
    .getByRole("button", { name: "Quitter la partie", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Jouer", exact: true }),
  ).toBeVisible();
  await expect.poll(aborts).toBe(beforeClosing + 3);
  await expect(page.locator(".lobby-network")).toHaveText(/^FRA · \d+ ms$/);
  await expect.poll(() => requests).toBe(beforeLeaving + 1);
  const afterLeaving = requests;
  await completeProbe(page, () => page.clock.runFor(5000));
  await expect.poll(() => requests).toBe(afterLeaving + 1);
  await expect(page.locator(".lobby-network")).toHaveText(/^FRA · \d+ ms$/);
  expect(match.connections()).toBe(1);
  // One proof of life for each return: visible again, then the network twice.
  expect(
    match.messages.map((raw) =>
      raw.startsWith("{") ? (JSON.parse(raw) as { type: string }).type : raw,
    ),
  ).toEqual(["sync", "ping", "ping", "ping"]);
});

test("the shared probe refreshes after network and room connection changes and pauses while hidden or offline", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", {
      configurable: true,
      value: new EventTarget(),
    });
  });
  let response: ProbeResponse = FRANKFURT_PROBE;
  let requests = 0;
  await page.route("**/connection-probe.txt**", (route) => {
    requests += 1;
    return route.fulfill(response);
  });
  const match = await enterMatch(page);
  await freezeClock(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  const panel = page.locator(".pause-debug");
  const entry = diagnosticValue(panel, "Point d’entrée Cloudflare");
  await expect(entry).toContainText("FRA");
  await expectSharedPing(panel, "FRA");
  let expectedRequests = requests;
  await completeProbe(page, () => page.clock.runFor(5000));
  expectedRequests += 1;
  await expect.poll(() => requests).toBe(expectedRequests);
  response = ZURICH_PROBE;
  await completeProbe(page, () => setBrowserOnline(page, true));
  await expect(entry).toContainText("ZRH");
  await expectSharedPing(panel, "ZRH");
  await expect(diagnosticValue(panel, "Service de jeu")).toHaveText("polytour");
  await expect(diagnosticValue(panel, "Hôte")).toHaveText("127.0.0.1");
  expectedRequests += 1;
  expect(requests).toBe(expectedRequests);
  response = FRANKFURT_PROBE;
  await completeProbe(page, () =>
    page.evaluate(() => {
      const connection = (navigator as Navigator & { connection: EventTarget })
        .connection;
      connection.dispatchEvent(new Event("change"));
    }),
  );
  await expect(entry).toContainText("FRA");
  expectedRequests += 1;
  expect(requests).toBe(expectedRequests);
  await setBrowserOnline(page, false);
  await page.clock.runFor(20_000);
  expect(requests).toBe(expectedRequests);
  response = ZURICH_PROBE;
  await completeProbe(page, () => setBrowserOnline(page, true));
  await expect(entry).toContainText("ZRH");
  expectedRequests += 1;
  expect(requests).toBe(expectedRequests);
  await setDocumentVisibility(page, false);
  await page.clock.runFor(20_000);
  expect(requests).toBe(expectedRequests);
  response = FRANKFURT_PROBE;
  await completeProbe(page, () => setDocumentVisibility(page, true));
  await expect(entry).toContainText("FRA");
  expectedRequests += 1;
  expect(requests).toBe(expectedRequests);
  response = ZURICH_PROBE;
  await completeProbe(page, () => match.disconnect());
  expectedRequests += 1;
  await expect.poll(() => requests).toBe(expectedRequests);
  await expect(diagnosticValue(panel, "Connexion de la partie")).toHaveText(
    "Reconnexion en cours…",
  );
  await expect(entry).toContainText("ZRH");
  await page.clock.runFor(999);
  expect(requests).toBe(expectedRequests);
  await completeProbe(page, () => page.clock.runFor(1));
  await expect.poll(() => match.connections()).toBe(2);
  await expect(diagnosticValue(panel, "Connexion de la partie")).toHaveText(
    "Connectée",
  );
  expectedRequests += 1;
  await expect.poll(() => requests).toBe(expectedRequests);
  await expect(entry).toContainText("ZRH");
  response = FRANKFURT_PROBE;
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  await completeProbe(page, () => setBrowserOnline(page, true));
  await completeProbe(page, () =>
    page.evaluate(() =>
      (
        navigator as Navigator & { connection: EventTarget }
      ).connection.dispatchEvent(new Event("change")),
    ),
  );
  expectedRequests += 2;
  expect(requests).toBe(expectedRequests);
  await completeProbe(page, () => page.clock.runFor(5000));
  expectedRequests += 1;
  expect(requests).toBe(expectedRequests);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  await completeProbe(page, () => setBrowserOnline(page, true));
  expectedRequests += 1;
  await expect(page.locator(".match-network")).toHaveText(/^FRA · \d+ ms$/);
  await completeProbe(page, () => page.clock.runFor(5000));
  expectedRequests += 1;
  expect(requests).toBe(expectedRequests);
  expect(match.connections()).toBe(2);
});

test("an abort-ignoring request cannot latch match polling or replace a newer entry point", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    let bodiesRead = 0;
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      // Deliberately uncooperative transport: a stale response can arrive after cancellation.
      if (!url.includes("/connection-probe.txt"))
        return originalFetch(input, init);
      const response = await originalFetch(input, {
        ...init,
        signal: undefined,
      });
      const readText = response.text.bind(response);
      response.text = async () => {
        const body = await readText();
        bodiesRead += 1;
        document.documentElement.dataset.debugBodiesRead = String(bodiesRead);
        return body;
      };
      return response;
    };
  });
  const pending: Route[] = [];
  await page.route("**/connection-probe.txt**", (route) => {
    pending.push(route);
  });
  await enterMatch(page);
  await freezeClock(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  const panel = page.locator(".pause-debug");
  const entry = diagnosticValue(panel, "Point d’entrée Cloudflare");
  await expect.poll(() => pending.length).toBeGreaterThanOrEqual(1);
  const superseded = pending.length;
  await setBrowserOnline(page, true);
  await expect.poll(() => pending.length).toBe(superseded + 1);
  await page.clock.runFor(4999);
  expect(pending).toHaveLength(superseded + 1);
  // A five-second timeout frees the slot even when abort never settles.
  // The next five-second cadence must start a replacement by ten seconds.
  await page.clock.runFor(5001);
  await expect.poll(() => pending.length).toBe(superseded + 2);
  await pending[superseded + 1].fulfill(ZURICH_PROBE);
  await expect(entry).toContainText("ZRH");
  for (const oldRequest of pending.slice(0, superseded + 1))
    await oldRequest.fulfill(FRANKFURT_PROBE);
  // Every obsolete body has been parsed before asserting the current UI.
  await expect(page.locator("html")).toHaveAttribute(
    "data-debug-bodies-read",
    String(superseded + 2),
  );
  await expect(entry).toContainText("ZRH");
  await expect(diagnosticValue(panel, "Service de jeu")).toHaveText("polytour");
  await expectSharedPing(panel, "ZRH");
  const nextRequest = pending.length;
  await page.clock.runFor(5000);
  await expect.poll(() => pending.length).toBe(nextRequest + 1);
  await setBrowserOnline(page, true);
  await expect.poll(() => pending.length).toBe(nextRequest + 2);
  await pending[nextRequest + 1].fulfill(ZURICH_PROBE);
  await expect(entry).toContainText("ZRH");
  await pending[nextRequest].fulfill(FRANKFURT_PROBE);
  await expect(page.locator("html")).toHaveAttribute(
    "data-debug-bodies-read",
    String(nextRequest + 2),
  );
  await expect(entry).toContainText("ZRH");
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  const outsideDebug = pending.length;
  await page.clock.runFor(5000);
  await expect.poll(() => pending.length).toBe(outsideDebug + 1);
  await setDocumentVisibility(page, false);
  const whileHidden = pending.length;
  await page.clock.runFor(20_000);
  expect(pending).toHaveLength(whileHidden);
});

test("Cloudflare probe details translate and distinguish local or unmapped entry points", async ({
  page,
}) => {
  let probeResponse: ProbeResponse = FRANKFURT_PROBE;
  const requests: string[] = [];
  await page.route("**/connection-probe.txt**", (route) => {
    requests.push(route.request().url());
    return route.fulfill(probeResponse);
  });
  const match = await enterMatch(page);
  await freezeClock(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  const panel = page.locator(".pause-debug");
  await expect(panel.getByRole("status")).toHaveText(/^\d+ ms$/);
  await expectSharedPing(panel, "FRA");
  await expect(
    diagnosticValue(panel, "Point d’entrée Cloudflare"),
  ).toContainText("FRA");
  await expect(diagnosticValue(panel, "Région")).toHaveText("Europe");
  await page
    .locator(".pause-dialog")
    .getByLabel("Langue", { exact: true })
    .selectOption("en");
  await page.getByRole("tab", { name: "Debug", exact: true }).click();
  await expect(panel).toHaveAttribute("data-runtime", "cloudflare");
  await expect(panel.getByRole("status")).toHaveText(/^\d+ ms$/);
  await expectSharedPing(panel, "FRA");
  await expect(diagnosticValue(panel, "Cloudflare entry point")).toContainText(
    "FRA",
  );
  await expect(diagnosticValue(panel, "Cloudflare entry point")).toContainText(
    "Frankfurt, Germany",
  );
  await expect(diagnosticValue(panel, "Region")).toHaveText("Europe");
  await expect(diagnosticValue(panel, "Game service")).toHaveText("polytour");
  await expect(diagnosticValue(panel, "Hostname")).toHaveText("127.0.0.1");
  probeResponse = {
    status: 200,
    contentType: "text/plain",
    body: PROBE_BODY,
  };
  await page.getByRole("tab", { name: "Video", exact: true }).click();
  await page.getByRole("tab", { name: "Debug", exact: true }).click();
  await completeProbe(page, () => setBrowserOnline(page, true));
  await expect(panel).toHaveAttribute("data-runtime", "local");
  await expect(panel.getByRole("status")).toHaveText(/^\d+ ms$/);
  await expect(diagnosticValue(panel, "Cloudflare entry point")).toHaveText(
    "Local",
  );
  await expect(diagnosticValue(panel, "Region")).toHaveText("Unavailable");
  await expect(diagnosticValue(panel, "Hostname")).toHaveText("127.0.0.1");
  await expectSharedPing(panel, "Local");
  await expect(panel).not.toContainText("FRA");
  await expect(panel).not.toContainText("Frankfurt");
  probeResponse = {
    ...FRANKFURT_PROBE,
    headers: { "cf-ray": "0123456789abcdef-ZZZ" },
  };
  await page.getByRole("tab", { name: "Video", exact: true }).click();
  await page.getByRole("tab", { name: "Debug", exact: true }).click();
  await completeProbe(page, () => setBrowserOnline(page, true));
  await expect(panel).toHaveAttribute("data-runtime", "cloudflare");
  await expect(panel.getByRole("status")).toHaveText(/^\d+ ms$/);
  await expect(diagnosticValue(panel, "Cloudflare entry point")).toHaveText(
    "ZZZ",
  );
  await expect(diagnosticValue(panel, "Region")).toHaveText("Unavailable");
  await expect(diagnosticValue(panel, "Game service")).toHaveText("polytour");
  await expect(diagnosticValue(panel, "Hostname")).toHaveText("127.0.0.1");
  await expectSharedPing(panel, "ZZZ");
  await expect(panel).not.toContainText("FRA");
  expect(requests.length).toBeGreaterThanOrEqual(3);
  for (const url of requests)
    expect(new URL(url).pathname).toBe("/connection-probe.txt");
  expect(match.connections()).toBe(1);
});

test("the tiny match badge refreshes its shared sample every five seconds outside Debug", async ({
  page,
}) => {
  let requests = 0;
  let response: ProbeResponse = FRANKFURT_PROBE;
  await page.route("**/connection-probe.txt**", (route) => {
    requests += 1;
    return route.fulfill(response);
  });
  const match = await enterMatch(page);
  const badge = page.locator(".match-network");
  await expect(badge).toHaveText(/^FRA · \d+ ms$/);
  await freezeClock(page);
  const initialRequests = requests;
  response = ZURICH_PROBE;
  await completeProbe(page, () => page.clock.runFor(5000));
  await expect.poll(() => requests).toBe(initialRequests + 1);
  await expect(badge).toHaveText(/^ZRH · \d+ ms$/);
  expect(match.metadataRequests()).toBe(0);
  expect(match.pingRequests()).toBe(0);
  await openSettings(page);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  const panel = page.locator(".pause-debug");
  await expect(panel.getByRole("status")).toHaveText(/^\d+ ms$/);
  await expectSharedPing(panel, "ZRH");
  const beforeClosing = requests;
  await page
    .getByRole("button", { name: "Revenir au plateau", exact: true })
    .click();
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  response = FRANKFURT_PROBE;
  await completeProbe(page, () => page.clock.runFor(5000));
  await expect.poll(() => requests).toBe(beforeClosing + 1);
  await expect(badge).toHaveText(/^FRA · \d+ ms$/);
  const beforeScreenshots = requests;
  for (const viewport of [...DESKTOP_SIZES, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.clock.runFor(250);
    const rect = await badge.boundingBox();
    const rightPlayer = await page
      .locator('.player-card[data-seat="3"]')
      .boundingBox();
    const overlap =
      rect && rightPlayer
        ? Math.max(
            0,
            Math.min(rect.x + rect.width, rightPlayer.x + rightPlayer.width) -
              Math.max(rect.x, rightPlayer.x),
          ) *
          Math.max(
            0,
            Math.min(rect.y + rect.height, rightPlayer.y + rightPlayer.height) -
              Math.max(rect.y, rightPlayer.y),
          )
        : 0;
    await test.info().attach(`badge-layout-${viewport.width}`, {
      body: JSON.stringify({ viewport, badge: rect, rightPlayer, overlap }),
      contentType: "application/json",
    });
    expect(overlap).toBe(0);
    if (rect && rightPlayer)
      expect(rightPlayer.y + rightPlayer.height).toBeLessThanOrEqual(rect.y);
    expect(rect).not.toBeNull();
    expect(rect?.x).toBeGreaterThanOrEqual(0);
    expect(rect?.y).toBeGreaterThanOrEqual(0);
    expect((rect?.x ?? 0) + (rect?.width ?? 0)).toBeLessThanOrEqual(
      viewport.width,
    );
    expect((rect?.y ?? 0) + (rect?.height ?? 0)).toBeLessThanOrEqual(
      viewport.height,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(viewport.width);
    await page.screenshot({
      path: `.local/verification/match-network-${viewport.width}.png`,
    });
  }
  expect(requests - beforeScreenshots).toBeLessThanOrEqual(1);
  expect(match.metadataRequests()).toBe(0);
  expect(match.pingRequests()).toBe(0);
});

test("room diagnostics show connected ingress routes and SQLite with bounded measured latency history", async ({
  page,
}) => {
  await page.route("**/connection-probe.txt**", (route) =>
    route.fulfill(FRANKFURT_PROBE),
  );
  const match = await enterMatch(page, {
    roomDiagnostics: () => FRANKFURT_ROOM,
  });
  await freezeClock(page);
  await openSettings(page);
  expect(match.metadataRequests()).toBe(0);
  expect(match.pingRequests()).toBe(0);
  const previousTime = await page.locator(".match-clock").innerText();
  const debugTab = page.getByRole("tab", { name: "Débogage", exact: true });
  await debugTab.click();
  const route = page.locator(".room-debug-route");
  const latency = page.locator(".room-debug-latency");
  const measuredLatency = latency.locator(".room-debug-latency-heading strong");
  const chart = latency.getByRole("img", {
    name: /Historique du ping de la partie/,
  });
  await expect(route).toContainText("GameRoom");
  await expect.poll(() => match.pingRequests()).toBe(1);
  expect(match.metadataRequests()).toBe(1);
  await expect(route.locator('[data-own="true"]')).toContainText("Vous");
  await expect(route.locator('[data-own="true"]')).toContainText("FRA");
  await expect(route.locator('[data-own="true"]')).toContainText("Europe");
  await expect(route.locator('[data-own="false"]')).toContainText("IAD");
  await expect(route.locator('[data-own="false"]')).toContainText(
    "Amérique du Nord",
  );
  await expect(route.locator(".room-debug-object")).toContainText(
    "SQLite dans cet objet",
  );
  await expect(diagnosticValue(route, "Endpoint Worker")).toContainText(
    new URL(page.url()).hostname,
  );
  await expect(diagnosticValue(route, "Votre entrée WebSocket")).toContainText(
    "FRA",
  );
  await expect(route.getByText("Juridiction", { exact: true })).toHaveCount(0);
  await expect(
    route.getByText("Hôte / centre de données", { exact: true }),
  ).toHaveCount(0);
  await expect(route.locator(".room-debug-object")).not.toContainText("IAD");
  await page.clock.runFor(120);
  match.pong(0);
  await expect(measuredLatency).toHaveText("120 ms");
  await page.clock.runFor(4880);
  await expect.poll(() => match.pingRequests()).toBe(2);
  await page.clock.runFor(80);
  match.pong(1);
  await expect(measuredLatency).toHaveText("80 ms");
  await page.clock.runFor(4920);
  await expect.poll(() => match.pingRequests()).toBe(3);
  await page.clock.runFor(200);
  match.pong(2);
  await expect(measuredLatency).toHaveText("200 ms");
  await expect(chart).toHaveAccessibleName(/3 mesures/);
  await expect(chart.locator("circle")).toHaveCount(3);
  await expect(diagnosticValue(latency, "Min")).toHaveText("80 ms");
  await expect(diagnosticValue(latency, "Moyenne")).toHaveText("133 ms");
  await expect(diagnosticValue(latency, "Max")).toHaveText("200 ms");
  await expect(chart.locator("polyline")).toHaveCount(1);
  await setDocumentVisibility(page, false);
  await page.clock.runFor(20_000);
  expect(match.pingRequests()).toBe(3);
  await setDocumentVisibility(page, true);
  await expect.poll(() => match.pingRequests()).toBe(4);
  await page.clock.runFor(60);
  match.pong(3);
  await expect(measuredLatency).toHaveText("60 ms");
  await expect(chart.locator("circle")).toHaveCount(4);
  await expect(chart.locator("polyline")).toHaveCount(2);
  expect(match.metadataRequests()).toBe(1);
  await expect(debugTab).toBeFocused();
  await expect(page.locator(".match-clock")).not.toHaveText(previousTime);
  for (const viewport of [...DESKTOP_SIZES, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.clock.runFor(50);
    const layout = await page
      .locator(".pause-dialog-body")
      .evaluate((body) => ({
        clientWidth: body.clientWidth,
        scrollWidth: body.scrollWidth,
        pageWidth: document.documentElement.scrollWidth,
      }));
    expect(layout.scrollWidth).toBe(layout.clientWidth);
    expect(layout.pageWidth).toBe(viewport.width);
    await expect(debugTab).toBeFocused();
    await page.screenshot({
      path: `.local/verification/room-debug-${viewport.width}.png`,
    });
    if (viewport.width === 390) {
      await latency.locator(".room-debug-statistics").scrollIntoViewIfNeeded();
      await page.screenshot({
        path: ".local/verification/room-debug-latency-390.png",
      });
    }
  }
  // The chart retains at most sixty actual replies, even after a long open menu.
  let sinceLastCadence = 60 + (DESKTOP_SIZES.length + 1) * 50;
  for (let pingIndex = 4; pingIndex < 64; pingIndex += 1) {
    await page.clock.runFor(5000 - sinceLastCadence);
    await expect.poll(() => match.pingRequests()).toBe(pingIndex + 1);
    await page.clock.runFor(40);
    match.pong(pingIndex);
    await expect(chart.locator("circle")).toHaveCount(
      Math.min(pingIndex + 1, 60),
    );
    sinceLastCadence = 40;
  }
  await expect(chart).toHaveAccessibleName(/60 mesures/);
  await expect(chart.locator("circle")).toHaveCount(60);
  expect(match.metadataRequests()).toBe(1);
  expect(match.connections()).toBe(1);
  await page
    .locator(".pause-dialog")
    .getByLabel("Langue", { exact: true })
    .selectOption("en");
  await page.getByRole("tab", { name: "Debug", exact: true }).click();
  await expect(route).toContainText("Connected player routes");
  await expect(route.locator('[data-own="true"]')).toContainText("You");
  await expect(route.locator('[data-own="false"]')).toContainText(
    "North America",
  );
  await expect(route.locator(".room-debug-object")).toContainText(
    "SQLite inside this object",
  );
  await expect(route.getByText("Jurisdiction", { exact: true })).toHaveCount(0);
  await expect(
    route.getByText("Host / data center", { exact: true }),
  ).toHaveCount(0);
  await expect(
    latency.getByRole("img", { name: /Game ping history/ }),
  ).toHaveAccessibleName(/60 samples/);
  expect(match.connections()).toBe(1);
});

test("room diagnostics use the game socket only while Debug is visible and refresh metadata on reconnect", async ({
  page,
}) => {
  await page.route("**/connection-probe.txt**", (route) =>
    route.fulfill(FRANKFURT_PROBE),
  );
  let diagnostics: RoomDiagnostics = FRANKFURT_ROOM;
  const match = await enterMatch(page, {
    roomDiagnostics: () => diagnostics,
  });
  await freezeClock(page);
  await openSettings(page);
  await page.clock.runFor(10_000);
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  await page.clock.runFor(10_000);
  expect(match.metadataRequests()).toBe(0);
  expect(match.pingRequests()).toBe(0);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  const route = page.locator(".room-debug-route");
  const measuredLatency = page.locator(".room-debug-latency-heading strong");
  await expect(route).toContainText("GameRoom");
  await expect.poll(() => match.pingRequests()).toBe(1);
  expect(match.metadataRequests()).toBe(1);
  await page.clock.runFor(25);
  match.pong(0);
  await expect(measuredLatency).toHaveText("25 ms");
  await page.clock.runFor(4975);
  await expect.poll(() => match.pingRequests()).toBe(2);
  await setDocumentVisibility(page, false);
  await page.clock.runFor(20_000);
  expect(match.pingRequests()).toBe(2);
  expect(match.metadataRequests()).toBe(1);
  await setDocumentVisibility(page, true);
  await expect.poll(() => match.pingRequests()).toBe(3);
  // The outstanding reply from before hiding consumes its expired FIFO slot.
  match.pong(1);
  await page.clock.runFor(50);
  match.pong(2);
  await expect(measuredLatency).toHaveText("50 ms");
  expect(match.metadataRequests()).toBe(1);
  await setBrowserOnline(page, false);
  await page.clock.runFor(20_000);
  expect(match.pingRequests()).toBe(3);
  await setBrowserOnline(page, true);
  await expect.poll(() => match.pingRequests()).toBe(4);
  await page.clock.runFor(35);
  match.pong(3);
  await expect(measuredLatency).toHaveText("35 ms");
  expect(match.metadataRequests()).toBe(1);
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  await setBrowserOnline(page, true);
  await page.clock.runFor(20_000);
  expect(match.pingRequests()).toBe(4);
  expect(match.metadataRequests()).toBe(1);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  await expect.poll(() => match.pingRequests()).toBe(5);
  await expect.poll(() => match.metadataRequests()).toBe(2);
  await page.clock.runFor(45);
  match.pong(4);
  await expect(measuredLatency).toHaveText("45 ms");
  await page.getByRole("button", { name: "Revenir au plateau" }).click();
  await setBrowserOnline(page, true);
  await setDocumentVisibility(page, true);
  await page.clock.runFor(20_000);
  expect(match.pingRequests()).toBe(5);
  expect(match.metadataRequests()).toBe(2);
  await openSettings(page);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  await expect.poll(() => match.pingRequests()).toBe(6);
  await expect.poll(() => match.metadataRequests()).toBe(3);
  await page.clock.runFor(55);
  match.pong(5);
  await expect(measuredLatency).toHaveText("55 ms");
  diagnostics = {
    ...FRANKFURT_ROOM,
    worker: {
      ...FRANKFURT_ROOM.worker,
      cloudflare: {
        colo: "ZRH",
        location: "Zurich, Switzerland",
        region: "Europe",
      },
    },
    peers: [
      {
        ...FRANKFURT_ROOM.peers[0],
        colo: "ZRH",
        location: "Zurich, Switzerland",
      },
      FRANKFURT_ROOM.peers[1],
    ],
  };
  await match.disconnect();
  await expect(page.locator(".room-debug-chart")).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect.poll(() => match.connections()).toBe(2);
  await expect.poll(() => match.metadataRequests()).toBe(4);
  await expect.poll(() => match.pingRequests()).toBe(7);
  await expect(diagnosticValue(route, "Votre entrée WebSocket")).toContainText(
    "ZRH",
  );
  await expect(route.locator('[data-own="true"]')).toContainText("ZRH");
  await expect(diagnosticValue(route, "Endpoint Worker")).toContainText(
    new URL(page.url()).hostname,
  );
  await expect(
    diagnosticValue(page.locator(".pause-debug"), "Point d’entrée Cloudflare"),
  ).toContainText("FRA");
  await page.clock.runFor(65);
  match.pong(6);
  await expect(measuredLatency).toHaveText("65 ms");
  await expect(page.locator(".room-debug-chart circle")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await setBrowserOnline(page, true);
  await page.clock.runFor(20_000);
  expect(match.pingRequests()).toBe(7);
  expect(match.metadataRequests()).toBe(4);
  const ordinaryMessages = match.messages.filter(
    (raw) =>
      raw !== DEBUG_PING_REQUEST && JSON.parse(raw).type !== "debug-info",
  );
  // One proof of life for each return: visible again, then each new network.
  expect(ordinaryMessages.map((raw) => JSON.parse(raw).type)).toEqual([
    "sync",
    "ping",
    "ping",
    "ping",
    "ping",
    "sync",
    "ping",
  ]);
});

test("late room pongs from timed out or closed Debug cannot become a fresh latency sample", async ({
  page,
}) => {
  await page.route("**/connection-probe.txt**", (route) =>
    route.fulfill(FRANKFURT_PROBE),
  );
  const match = await enterMatch(page, {
    roomDiagnostics: () => FRANKFURT_ROOM,
    observePongs: true,
  });
  await freezeClock(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  await expect.poll(() => match.pingRequests()).toBe(1);
  await page.clock.runFor(5000);
  await expect.poll(() => match.pingRequests()).toBe(2);
  await page.getByRole("button", { name: "Revenir au plateau" }).click();
  await page.clock.runFor(1000);
  expect(match.pingRequests()).toBe(2);
  await openSettings(page);
  await page.getByRole("tab", { name: "Débogage", exact: true }).click();
  await expect.poll(() => match.pingRequests()).toBe(3);
  await expect.poll(() => match.metadataRequests()).toBe(2);
  const measuredLatency = page.locator(".room-debug-latency-heading strong");
  await page.clock.runFor(100);
  match.pong(0);
  await expect(page.locator("html")).toHaveAttribute(
    "data-room-pongs-received",
    "1",
  );
  await expect(measuredLatency).toHaveText("-");
  await expect(page.locator(".room-debug-chart")).toHaveCount(0);
  await page.clock.runFor(100);
  match.pong(1);
  await expect(page.locator("html")).toHaveAttribute(
    "data-room-pongs-received",
    "2",
  );
  await expect(measuredLatency).toHaveText("-");
  await expect(page.locator(".room-debug-chart")).toHaveCount(0);
  await page.clock.runFor(100);
  match.pong(2);
  await expect(measuredLatency).toHaveText("300 ms");
  await expect(page.locator(".room-debug-chart circle")).toHaveCount(1);
  match.pong(2);
  await page.clock.runFor(100);
  await expect(page.locator("html")).toHaveAttribute(
    "data-room-pongs-received",
    "4",
  );
  await expect(measuredLatency).toHaveText("300 ms");
  await expect(page.locator(".room-debug-chart circle")).toHaveCount(1);
  expect(match.connections()).toBe(1);
});

test("the rules icon is read only, invitations stay separate, and leaving needs confirmation", async ({
  page,
}) => {
  const match = await enterMatch(page);
  await page
    .getByRole("button", { name: "Règles de la partie", exact: true })
    .click();
  await expect(page.locator(".pause-rules")).toContainText(
    "Les réglages sont fixés pour toute la durée de cette partie.",
  );
  const controls = page.locator(".pause-rules").locator("input, select");
  expect(await controls.count()).toBeGreaterThan(0);
  for (const control of await controls.all())
    await expect(control).toBeDisabled();
  await expect(page.locator(".pause-dialog")).toHaveCount(1);
  // Opened from their own tool, they never lead to a menu nobody asked for.
  await expect(page.locator(".pause-back")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Règles de la partie", exact: true }),
  ).toBeFocused();
  // Opened from the pause menu, the settings go back to it first.
  const pause = page.getByRole("button", { name: "Menu pause", exact: true });
  const settings = page
    .locator(".pause-dialog")
    .getByRole("button", { name: "Réglages", exact: true });
  await pause.click();
  await settings.click();
  await expect(page.locator(".pause-back")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(settings).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  await expect(pause).toBeFocused();
  await page
    .getByRole("button", { name: "Inviter des joueurs", exact: true })
    .click();
  await expect(page.locator(".room-tool")).toContainText("ABCD35");
  // No match settings here: the room leader's lock is the panel's only control.
  const roomControls = page.locator(".room-tool").locator("input, select");
  await expect(roomControls).toHaveCount(1);
  await expect(roomControls).toHaveAccessibleName(/Verrouiller la salle/);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.getByRole("button", { name: "Quitter", exact: true }).click();
  await expect(page.locator(".pause-dialog").getByRole("heading")).toHaveText(
    "Quitter la partie ?",
  );
  await expect(
    page.getByRole("button", { name: "Rester dans la partie", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    page
      .locator(".pause-dialog")
      .getByRole("button", { name: "Quitter", exact: true }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Quitter", exact: true }).click();
  await page
    .getByRole("button", { name: "Rester dans la partie", exact: true })
    .click();
  await expect(page.locator(".pause-dialog").getByRole("heading")).toHaveText(
    "Menu pause",
  );
  await page.getByRole("button", { name: "Quitter", exact: true }).click();
  await page
    .getByRole("button", { name: "Quitter la partie", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Jouer", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  expect(
    await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
  ).toBeNull();
  expect(match.connections()).toBe(1);
  expect(
    match.messages.map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync"]);
});

test("an answer saved by the old Accessibility page no longer quiets the match", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("polytour.reducedMotion", "true");
    localStorage.setItem(
      "polytour.settings.v1",
      JSON.stringify({ version: 1, locale: "fr", reducedMotion: "on" }),
    );
  });
  await enterMatch(page);
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  await openSettings(page);
  await expect(page.locator(".pause-dialog")).not.toContainText("animations");
});

async function zoomBoard(page: Page, deltaY: number, expected: number) {
  const board = page.locator(".canvas-layer");
  const bounds = await board.boundingBox();
  if (!bounds) throw new Error("Expected the mounted board");
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.wheel(0, deltaY);
  await expect(board).toHaveAttribute("data-board-zoom", String(expected));
}

test("board zoom uses wheel and keys, respects fields and dialogs, and persists on reload", async ({
  page,
}) => {
  const match = await enterMatch(page);
  const board = page.locator(".canvas-layer");
  await zoomBoard(page, -100, 1.1);
  await board.focus();
  await page.keyboard.press("+");
  await expect(board).toHaveAttribute("data-board-zoom", "1.2");
  await page.keyboard.press("-");
  await expect(board).toHaveAttribute("data-board-zoom", "1.1");
  const bounds = await board.boundingBox();
  if (!bounds) throw new Error("Expected the mounted board");
  const wheelPoint = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
  await page.keyboard.down("Control");
  expect(
    await board.locator("canvas").evaluate((element, point) => {
      const event = new WheelEvent("wheel", {
        deltaY: -100,
        ctrlKey: true,
        clientX: point.x,
        clientY: point.y,
        bubbles: true,
        cancelable: true,
      });
      return element.dispatchEvent(event);
    }, wheelPoint),
  ).toBe(true);
  await page.keyboard.up("Control");
  await expect(board).toHaveAttribute("data-board-zoom", "1.1");
  await page.keyboard.press("Control++");
  await expect(board).toHaveAttribute("data-board-zoom", "1.1");
  await openSettings(page);
  await page.getByRole("tab", { name: "Jeu", exact: true }).click();
  await page.keyboard.press("+");
  await board.dispatchEvent("wheel", { deltaY: -100 });
  await expect(board).toHaveAttribute("data-board-zoom", "1.1");
  const zoomIn = page.getByRole("button", {
    name: "Zoomer le plateau",
    exact: true,
  });
  for (let value = 12; value <= 20; value += 1) {
    await zoomIn.click();
    await expect(board).toHaveAttribute("data-board-zoom", String(value / 10));
  }
  await expect(zoomIn).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await board.focus();
  await page.keyboard.press("+");
  await expect(board).toHaveAttribute("data-board-zoom", "2");
  await page.reload();
  await expect(board).toHaveAttribute("data-scene-ready", "true");
  await expect(board).toHaveAttribute("data-board-zoom", "2");
  await board.focus();
  await page.keyboard.press("0");
  await expect(board).toHaveAttribute("data-board-zoom", "1");
  await zoomBoard(page, 100, 0.9);
  await zoomBoard(page, 100, 0.8);
  await zoomBoard(page, 100, 0.8);
  await openSettings(page);
  await page.getByRole("tab", { name: "Jeu", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Dézoomer le plateau", exact: true }),
  ).toBeDisabled();
  const field = page.getByLabel("Langue", { exact: true });
  await field.focus();
  await page.keyboard.press("0");
  await expect(board).toHaveAttribute("data-board-zoom", "0.8");
  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync", "sync"]);
});

test("a turn of the wheel shows at once and is saved once, when it stops", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const saved: number[] = [];
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === "polytour.settings.v1")
        saved.push((JSON.parse(value) as { boardZoom: number }).boardZoom);
      setItem.call(this, key, value);
    };
    Object.assign(window, { savedZooms: saved });
  });
  await enterMatch(page);
  await freezeClock(page);
  const board = page.locator(".canvas-layer");
  const savedZooms = () =>
    page.evaluate(
      () => (window as unknown as { savedZooms: number[] }).savedZooms,
    );
  const before = await savedZooms();
  for (const zoom of [1.1, 1.2, 1.3]) await zoomBoard(page, -100, zoom);
  expect(await savedZooms()).toEqual(before);
  await page.clock.runFor(250);
  expect(await savedZooms()).toEqual([...before, 1.3]);
  // The default view wins over a wheel that has just stopped.
  await zoomBoard(page, -100, 1.4);
  await board.focus();
  await page.keyboard.press("0");
  await page.clock.runFor(1000);
  await expect(board).toHaveAttribute("data-board-zoom", "1");
  expect(await savedZooms()).toEqual([...before, 1.3, 1]);
  // The settings follow the wheel, and the wheel goes on from the settings.
  await page.clock.resume();
  await zoomBoard(page, -100, 1.1);
  await openSettings(page);
  await page.getByRole("tab", { name: "Jeu", exact: true }).click();
  await expect(
    page.getByRole("slider", { name: "Zoom du plateau", exact: true }),
  ).toHaveValue("1.1");
  await page
    .getByRole("button", { name: "Zoomer le plateau", exact: true })
    .click();
  await expect(board).toHaveAttribute("data-board-zoom", "1.2");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator(".pause-dialog")).toHaveCount(0);
  // A page that closes takes the last zoom with it.
  await Promise.all([
    page.waitForEvent("load"),
    board.locator("canvas").evaluate((canvas) => {
      const turn = { deltaY: -100, bubbles: true, cancelable: true };
      for (let step = 0; step < 3; step++)
        canvas.dispatchEvent(new WheelEvent("wheel", turn));
      location.reload();
    }),
  ]);
  await expect(board).toHaveAttribute("data-scene-ready", "true");
  await expect(board).toHaveAttribute("data-board-zoom", "1.5");
});

test("laptop trackpad pinch zooms the board without magnifying the page", async ({
  page,
}) => {
  await enterMatch(page, { realClock: true });
  const board = page.locator(".canvas-layer");
  const input = await page.context().newCDPSession(page);
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    const center = await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 });
    const bounds = await board.boundingBox();
    if (!bounds) throw new Error("Expected the mounted board");
    const background = {
      x: bounds.x + 20,
      y: bounds.y + bounds.height / 2,
    };
    const pageSize = () =>
      page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        scale: visualViewport?.scale,
        dpr: devicePixelRatio,
      }));
    const initial = await pageSize();
    for (const [point, deltaY, zoom] of [
      [center, -100, "1.1"],
      [center, 100, "1"],
      [background, -100, "1.1"],
      [background, 100, "1"],
    ] as const) {
      // Precision trackpads emit trusted Ctrl+wheel without a Control keydown.
      await input.send("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        ...point,
        deltaX: 0,
        deltaY,
        modifiers: 2,
      });
      await expect(board).toHaveAttribute("data-board-zoom", zoom);
      expect(await pageSize()).toEqual(initial);
      if (zoom === "1.1") {
        await page.screenshot({
          path: `.local/verification/laptop-trackpad-${viewport.width}.png`,
        });
      }
    }
  }
  await input.detach();
});

test("board pinch and rotation preserve click inspection and Default view resets", async ({
  page,
}) => {
  await enterMatch(page, { realClock: true });
  const board = page.locator(".canvas-layer");
  const bounds = await board.boundingBox();
  if (!bounds) throw new Error("Expected the mounted board");
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  const touch = await page.context().newCDPSession(page);
  await touch.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  // A real pinch often starts one finger before the second joins. Transfer of
  // implicit canvas capture must not discard the still-active first pointer.
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: x - 50, y, id: 1 }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [{ x: x - 48, y, id: 1 }],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: x - 48, y, id: 1 },
      { x: x + 50, y, id: 2 },
    ],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: [
      { x: x - 95, y, id: 1 },
      { x: x + 95, y, id: 2 },
    ],
  });
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect
    .poll(async () => Number(await board.getAttribute("data-board-zoom")))
    .toBeGreaterThan(1);
  await expect(board).toHaveAttribute("data-board-yaw", "0");
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y, id: 3 }],
  });
  for (const dx of [15, QUARTER_DRAG]) {
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + dx, y: y + 10, id: 3 }],
    });
  }
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expectQuarterTurn(page);
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await touch.detach();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 120, y + 60, { steps: 8 });
  await page.mouse.up();
  await expect
    .poll(async () => Number(await board.getAttribute("data-board-pitch")))
    .toBeGreaterThan(0.05);
  await expectQuarterTurn(page);
  await expect(page.locator(".city-card-dialog[open]")).toHaveCount(0);
  await openSettings(page);
  await page.getByRole("tab", { name: "Jeu", exact: true }).click();
  await page
    .getByRole("button", { name: "Vue par défaut", exact: true })
    .click();
  await expect(board).toHaveAttribute("data-board-zoom", "1");
  await expect(board).toHaveAttribute("data-board-pan-x", "0");
  await expect(board).toHaveAttribute("data-board-pan-y", "0");
  await expect(board).toHaveAttribute("data-board-yaw", "0");
  await expect(board).toHaveAttribute("data-board-pitch", "0");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  // Plain inspection preserves the previous tool focus after a dragged gesture.
  const pauseTrigger = page.getByRole("button", {
    name: "Menu pause",
    exact: true,
  });
  await pauseTrigger.focus();
  await import("./board-interactions.js").then(({ clickBoardSpace }) =>
    clickBoardSpace(page, 1),
  );
  await expect(page.locator(".city-card-dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pauseTrigger).toBeFocused();
});

for (const viewport of DESKTOP_SIZES) {
  test(`board zoom extremes keep HUDs and actions visible at ${viewport.width}`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await enterMatch(page);
    const board = page.locator(".canvas-layer");
    for (const zoom of [0.8, 2]) {
      await openSettings(page);
      await page.getByRole("tab", { name: "Jeu", exact: true }).click();
      await page
        .getByRole("slider", { name: "Zoom du plateau", exact: true })
        .press(zoom === 2 ? "End" : "Home");
      await expect(board).toHaveAttribute("data-board-zoom", String(zoom));
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await page.clock.runFor(100);

      if (zoom === 2) {
        await page.mouse.move(viewport.width / 2, viewport.height * 0.4);
        await page.keyboard.down("Shift");
        await page.mouse.down();
        await page.mouse.move(viewport.width - 1, viewport.height - 1, {
          steps: 8,
        });
        await page.mouse.up();
        await page.keyboard.up("Shift");
        await expect
          .poll(async () =>
            Number(await board.getAttribute("data-board-pan-y")),
          )
          .toBeLessThan(0);
        await page.clock.runFor(100);
      }
      for (const element of await page
        .locator(".player-card, .decision-panel")
        .all()) {
        const rect = await element.boundingBox();
        expect(rect).not.toBeNull();
        if (!rect) continue;
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.y).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(viewport.width);
        expect(rect.y + rect.height).toBeLessThanOrEqual(viewport.height);
      }
      const roll = await page
        .getByRole("button", { name: "Lancer les dés", exact: true })
        .boundingBox();
      if (!roll) throw new Error("Expected a visible roll button");
      for (const hud of await page.locator(".player-card").all()) {
        const rect = await hud.boundingBox();
        if (!rect) throw new Error("Expected a visible player HUD");
        expect(
          roll.x < rect.x + rect.width &&
            roll.x + roll.width > rect.x &&
            roll.y < rect.y + rect.height &&
            roll.y + roll.height > rect.y,
        ).toBe(false);
      }
      expect(
        await page.evaluate(() => ({
          width: document.documentElement.scrollWidth,
          height: document.documentElement.scrollHeight,
        })),
      ).toEqual(viewport);
      await page.screenshot({
        path: `.local/verification/board-zoom-${viewport.width}-${zoom}.png`,
      });
    }
  });
}

test("the match timer stands in the top bar, clear of the rest of the screen", async ({
  page,
}) => {
  await enterMatch(page, { realClock: true });
  const timer = page
    .locator(".match-topbar")
    .getByRole("timer", { name: "Temps de partie restant", exact: true });
  for (const viewport of DESKTOP_SIZES) {
    await page.setViewportSize(viewport);
    await expect(timer).toBeVisible();
    await expect(page.locator(".match-clock")).toHaveCount(1);
    const { time, fontSize, others } = await timer.evaluate((element) => {
      const box = (target: Element) => {
        const { left, right, top, bottom } = target.getBoundingClientRect();
        return { left, right, top, bottom };
      };
      return {
        time: box(element),
        fontSize: Number.parseFloat(getComputedStyle(element).fontSize),
        others: [
          ...document.querySelectorAll(".game-tool-button, .player-card"),
        ].map(box),
      };
    });
    expect(fontSize).toBeGreaterThanOrEqual(18);
    expect(others.length).toBeGreaterThanOrEqual(12);
    for (const other of others)
      expect(
        time.right <= other.left ||
          other.right <= time.left ||
          time.bottom <= other.top ||
          other.bottom <= time.top,
      ).toBe(true);
  }
  await page.setViewportSize(DESKTOP_SIZES[0]);
  await chooseLanguage(page, "en");
  await expect(
    page.getByRole("timer", { name: "Time remaining", exact: true }),
  ).toBeVisible();
});

test("the dice total stays over the dice at every board angle", async ({
  page,
}) => {
  await enterMatch(page, {
    realClock: true,
    lastRoll: { seat: 0, dice: [6, 4] },
  });
  const board = page.locator(".canvas-layer");
  /** The scoreboard's size on the board and its lower half on the page. */
  const totalOnPage = () =>
    page.evaluate(async () => {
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
      const scene = canvas && _roots.get(canvas)?.store.getState();
      const sprite = scene?.scene.getObjectByName("dice-total");
      if (!canvas || !scene || !sprite?.visible)
        throw new Error("Expected the dice total on the board");
      const camera = scene.camera as import("three").OrthographicCamera;
      sprite.updateWorldMatrix(true, false);
      const spot = camera.position
        .clone()
        .setFromMatrixPosition(sprite.matrixWorld)
        .project(camera);
      const rect = canvas.getBoundingClientRect();
      const scale = (rect.height * camera.zoom) / (camera.top - camera.bottom);
      const middle = rect.y + ((1 - spot.y) * rect.height) / 2;
      const half = (sprite.scale.y * scale) / 2;
      const x = rect.x + ((spot.x + 1) * rect.width) / 2;
      return {
        size: sprite.scale.y,
        left: x - half,
        right: x + half,
        bottom: middle + half,
      };
    });
  const views = [
    { name: "default", yaw: 0, pitch: 0, grabs: 0 },
    { name: "tilted", yaw: 0, pitch: 180, grabs: 2 },
    { name: "overhead", yaw: 0, pitch: 180, grabs: 4 },
    { name: "low", yaw: 0, pitch: -180, grabs: 4 },
    // Past half a quarter turn, the board settles on the next side.
    { name: "overhead-turned", yaw: 400, pitch: 180, grabs: 4 },
  ];
  // The smallest screen is the tightest; dice-total.test.ts covers every angle.
  await page.setViewportSize(DESKTOP_SIZES[0]);
  for (const view of views) {
    await page
      .getByRole("button", { name: "Recentrer le plateau", exact: true })
      .click();
    await expect(board).toHaveAttribute("data-board-pitch", "0");
    for (let grab = 0; grab < view.grabs; grab++)
      await dragBoard(
        page,
        await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 }),
        grab ? 0 : view.yaw,
        view.pitch,
      );
    await expect
      .poll(async () => Number(await board.getAttribute("data-board-yaw")))
      .toBe(view.yaw ? Math.PI / 2 : 0);
    // The dice face the player however far the board has turned.
    const yaw = Number(await board.getAttribute("data-board-yaw"));
    const faces: { x: number; y: number }[] = [];
    for (const [x, z] of DICE_REST)
      for (const [dx, dz] of [
        [-1, -1],
        [-1, 1],
        [1, 1],
        [1, -1],
      ]) {
        const corner = facingPlayer(
          [
            x + (dx * DIE_WIDTH) / 2,
            LAWN_TOP + DIE_WIDTH,
            z + (dz * DIE_WIDTH) / 2,
          ],
          yaw,
        );
        faces.push(
          await boardScreenPoint(page, {
            x: corner[0],
            y: corner[1],
            z: corner[2],
          }),
        );
      }
    const total = await totalOnPage();
    expect(total.size).toBe(TOTAL_SIZE);
    // No point on the edges of a die's top face lies behind the total.
    for (let index = 0; index < faces.length; index++) {
      const from = faces[index];
      const to = faces[index - (index % 4) + ((index + 1) % 4)];
      for (let step = 0; step <= 20; step++) {
        const x = from.x + ((to.x - from.x) * step) / 20;
        const y = from.y + ((to.y - from.y) * step) / 20;
        if (x > total.left && x < total.right)
          expect(y, `${view.name}: die under the total`).toBeGreaterThan(
            total.bottom,
          );
      }
    }
    await page.screenshot({
      path: `.local/verification/dice-total-${view.name}.png`,
    });
  }
});

test("the accessible flat board keeps camera controls inert", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, contextId: string, options?: unknown) {
        return contextId.includes("webgl")
          ? null
          : Reflect.apply(original, this, [contextId, options]);
      },
    });
    localStorage.setItem(
      "polytour.settings.v1",
      JSON.stringify({ version: 1, boardZoom: 1.4 }),
    );
  });
  await enterMatch(page, { flatBoard: true });
  // The timer is there without the 3D board too.
  await expect(
    page.locator(".match-topbar").getByRole("timer", {
      name: "Temps de partie restant",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator(".match-clock")).toHaveCount(1);
  await openSettings(page);
  await page.getByRole("tab", { name: "Jeu", exact: true }).click();
  for (const name of [
    "Dézoomer le plateau",
    "Zoomer le plateau",
    "Vue par défaut",
  ]) {
    await expect(
      page.getByRole("button", { name, exact: true }),
    ).toBeDisabled();
  }
  await expect(page.getByRole("tabpanel")).toContainText(
    "Le plateau simplifié ne permet pas de zoomer ni de déplacer la vue.",
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".flat-board button").first().focus();
  await page.keyboard.press("+");
  expect(
    await page.evaluate(
      () =>
        (
          JSON.parse(
            localStorage.getItem("polytour.settings.v1") ?? "null",
          ) as { boardZoom: number } | null
        )?.boardZoom,
    ),
  ).toBe(1.4);
});

async function dragBoard(
  page: Page,
  point: { x: number; y: number },
  dx: number,
  dy: number,
  pan = false,
) {
  await page.mouse.move(point.x, point.y);
  if (pan) await page.keyboard.down("Shift");
  await page.mouse.down();
  await page.mouse.move(point.x + dx, point.y + dy, { steps: 8 });
  await page.mouse.up();
  if (pan) await page.keyboard.up("Shift");
}

async function boardView(page: Page) {
  return page.locator(".canvas-layer").evaluate((element) => {
    const data = (element as HTMLElement).dataset;
    return [
      data.boardZoom,
      data.boardPanX,
      data.boardPanY,
      data.boardYaw,
      data.boardPitch,
    ];
  });
}

test("home preview fills its stage and personal settings mirror the welcome streamer shortcut", async ({
  page,
}) => {
  await page.goto("/");
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    await expect(page.locator(".canvas-layer")).toHaveAttribute(
      "data-scene-ready",
      "true",
    );
    await expect
      .poll(async () => {
        const stage = await page
          .locator(".welcome-board-preview")
          .boundingBox();
        const canvas = await page.locator(".canvas-layer canvas").boundingBox();
        if (!stage || !canvas) return Infinity;
        return Math.abs(stage.height - canvas.height);
      })
      .toBeLessThan(2);
    const stage = await page.locator(".welcome-board-preview").boundingBox();
    expect(stage?.height).toBeGreaterThan(350);
    await page.screenshot({
      path: `.local/verification/board-view-home-${viewport.width}.png`,
    });
  }
  const shortcut = page
    .locator(".topbar")
    .getByRole("button", { name: "Streamer", exact: true });
  await shortcut.click();
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  await expect(
    page.getByRole("tab", { name: "Jeu", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("button", { name: "Vue par défaut", exact: true }),
  ).toBeVisible();
  const setting = page
    .locator(".pause-dialog")
    .getByRole("button", { name: "Streamer", exact: true });
  await expect(setting).toHaveAttribute("aria-pressed", "true");
  await setting.click();
  await expect(shortcut).toHaveAttribute("aria-pressed", "false");
  await page
    .getByLabel("Verrouiller la vue du plateau", { exact: true })
    .check();
  await expect(
    page.getByRole("slider", { name: "Zoom du plateau", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.reload();
  await page.getByRole("button", { name: "Réglages", exact: true }).click();
  await expect(
    page.getByLabel("Verrouiller la vue du plateau", { exact: true }),
  ).toBeChecked();
  await page.keyboard.press("Escape");
  await page.goto("/?room=ABCD23");
  await expect(page.locator(".invitation-entry")).toBeVisible();
  await expect
    .poll(async () => {
      const stage = await page.locator(".welcome-board-preview").boundingBox();
      const canvas = await page.locator(".canvas-layer canvas").boundingBox();
      return stage && canvas
        ? Math.abs(stage.height - canvas.height)
        : Infinity;
    })
    .toBeLessThan(2);
});

test("grabbing tiles, the center and edges rotates gently while clicks and floating controls stay separate", async ({
  page,
}) => {
  const match = await enterMatch(page, { realClock: true });
  const board = page.locator(".canvas-layer");
  const [x, z] = tilePoint(1, 0, -0.35);
  const tile = await boardScreenPoint(page, { x, y: LOT_TOP + 0.003, z });
  await dragBoard(page, tile, 3, 1);
  await expect(board).toHaveAttribute("data-board-yaw", "0");
  await expect(page.locator(".city-card-dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  for (const spot of [
    { x, y: LOT_TOP, z },
    { x: 0, y: LOT_TOP, z: 0 },
    { x: BOARD_HALF - 0.08, y: LOT_TOP, z: 0 },
  ]) {
    const grab = await boardScreenPoint(page, spot);
    await page.mouse.move(grab.x, grab.y);
    await page.mouse.down();
    await page.mouse.move(grab.x + 80, grab.y + 20, { steps: 8 });
    // The board follows the hand, then returns to its diagonal on release.
    await expect
      .poll(async () => Number(await board.getAttribute("data-board-yaw")))
      .toBeGreaterThan(0.05);
    expect(Number(await board.getAttribute("data-board-yaw"))).toBeLessThan(
      0.5,
    );
    await page.mouse.up();
    await expect(board).toHaveAttribute("data-board-yaw", "0");
    await expect(page.locator(".city-card-dialog[open]")).toHaveCount(0);
  }
  const reset = page.getByRole("button", {
    name: "Recentrer le plateau",
    exact: true,
  });
  await reset.click();
  await expect(board).toHaveAttribute("data-board-yaw", "0");
  await expect(board).toHaveAttribute("data-board-pitch", "0");
  const empty = { x: 4, y: 450 };
  const beforeEmpty = await boardView(page);
  await dragBoard(page, empty, 70, 40);
  expect(await boardView(page)).toEqual(beforeEmpty);
  const roll = page.getByRole("button", {
    name: "Lancer les dés",
    exact: true,
  });
  const rect = await roll.boundingBox();
  if (!rect) throw new Error("Expected the floating roll control");
  const center = await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 });
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(center.x, center.y, { steps: 8 });
  await page.mouse.up();
  expect(await boardView(page)).toEqual(beforeEmpty);
  await clickBoardSpace(page, 1);
  await expect(page.locator(".city-card-dialog[open]")).toBeVisible();
  await page.keyboard.press("Escape");
  // A tile stays under its printed face once the board shows its next side.
  await dragBoard(page, center, QUARTER_DRAG, 0);
  await expectQuarterTurn(page);
  await clickBoardSpace(page, 1);
  await expect(page.locator(".city-card-dialog[open]")).toBeVisible();
  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync"]);
});

test("vertical grabs orbit from low to overhead without zooming at desktop sizes", async ({
  page,
}) => {
  const match = await enterMatch(page, { realClock: true });
  const board = page.locator(".canvas-layer");
  const reset = page.getByRole("button", {
    name: "Recentrer le plateau",
    exact: true,
  });
  const projection = () =>
    page.evaluate(async () => {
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
      const scene = canvas && _roots.get(canvas)?.store.getState();
      const view = scene?.scene.getObjectByName("board-user-view");
      if (
        !scene ||
        !view ||
        !("left" in scene.camera) ||
        !("zoom" in scene.camera)
      )
        throw new Error("Expected the mounted orthographic board");
      const camera = scene.camera as import("three").OrthographicCamera;
      const normal = camera.position
        .clone()
        .set(0, 1, 0)
        .applyQuaternion(view.quaternion);
      const towardCamera = camera
        .getWorldDirection(camera.position.clone())
        .negate();
      return {
        width: (camera.right - camera.left) / camera.zoom,
        height: (camera.top - camera.bottom) / camera.zoom,
        elevation: (Math.asin(normal.dot(towardCamera)) * 180) / Math.PI,
      };
    });
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    await reset.click();
    await expect(board).toHaveAttribute("data-board-pitch", "0");
    const initial = await projection();
    for (const direction of [1, -1]) {
      await reset.click();
      for (let grab = 0; grab < 4; grab++) {
        const center = await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 });
        await dragBoard(page, center, 0, direction * 180);
      }
      await expect(board).toHaveAttribute("data-board-zoom", "1");
      await expect(board).toHaveAttribute("data-board-yaw", "0");
      const orbit = await projection();
      expect(orbit.width).toBeCloseTo(initial.width, 6);
      expect(orbit.height).toBeCloseTo(initial.height, 6);
      if (direction === 1) expect(orbit.elevation).toBeGreaterThan(80);
      else expect(orbit.elevation).toBeLessThan(20);
      await page.screenshot({
        path:
          ".local/verification/board-orbit-" +
          viewport.width +
          (direction === 1 ? "-overhead.png" : "-low.png"),
      });
    }
    await reset.click();
    await zoomBoard(page, -100, 1.1);
    expect((await projection()).width).toBeCloseTo(initial.width / 1.1, 6);
    await reset.click();
    await expect(board).toHaveAttribute("data-board-zoom", "1");
    const restored = await projection();
    expect(restored.width).toBeCloseTo(initial.width, 6);
    expect(restored.elevation).toBeCloseTo(initial.elevation, 6);
  }
  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync"]);
});

test("locked board freezes every gesture and zoom preference but toolbar reset remains usable", async ({
  page,
}) => {
  const match = await enterMatch(page, { realClock: true });
  const board = page.locator(".canvas-layer");
  await zoomBoard(page, -100, 1.1);
  await dragBoard(
    page,
    await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 }),
    QUARTER_DRAG,
    30,
  );
  await expectQuarterTurn(page);
  await openSettings(page);
  await page.getByRole("tab", { name: "Jeu", exact: true }).click();
  await page
    .getByLabel("Verrouiller la vue du plateau", { exact: true })
    .check();
  for (const label of ["Zoomer le plateau", "Dézoomer le plateau"]) {
    await expect(
      page.getByRole("button", { name: label, exact: true }),
    ).toBeDisabled();
  }
  await expect(
    page.getByRole("slider", { name: "Zoom du plateau", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Vue par défaut", exact: true }),
  ).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const frozen = await boardView(page);
  const center = await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 });
  await dragBoard(page, center, 100, 30);
  await dragBoard(page, center, 80, 40, true);
  await page.mouse.wheel(0, -100);
  await board.focus();
  await page.keyboard.press("+");
  await page.keyboard.press("0");
  expect(await boardView(page)).toEqual(frozen);
  const touch = await page.context().newCDPSession(page);
  const pageScale = await page.evaluate(() => visualViewport?.scale);
  await expect(board).toHaveCSS("touch-action", "none");
  await touch.send("Input.dispatchMouseEvent", {
    type: "mouseWheel",
    ...center,
    deltaX: 0,
    deltaY: -100,
    modifiers: 2,
  });
  expect(await boardView(page)).toEqual(frozen);
  expect(await page.evaluate(() => visualViewport?.scale)).toBe(pageScale);
  await touch.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  for (const [type, distance] of [
    ["touchStart", 40],
    ["touchMove", 90],
  ] as const) {
    await touch.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: [
        { x: center.x - distance, y: center.y, id: 1 },
        { x: center.x + distance, y: center.y, id: 2 },
      ],
    });
  }
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await touch.send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await touch.detach();
  expect(await boardView(page)).toEqual(frozen);
  expect(await page.evaluate(() => visualViewport?.scale)).toBe(pageScale);
  const reset = page.getByRole("button", {
    name: "Recentrer le plateau",
    exact: true,
  });
  await reset.click();
  await expect(reset).toBeFocused();
  await expect(board).toHaveAttribute("data-board-zoom", "1");
  await expect(board).toHaveAttribute("data-board-yaw", "0");
  await expect(board).toHaveAttribute("data-board-pitch", "0");
  await expect(board).toHaveAttribute("data-board-pan-x", "0");
  await page.reload();
  await expect(board).toHaveAttribute("data-scene-ready", "true");
  await zoomBoard(page, -100, 1);
  await openSettings(page);
  await expect(
    page
      .locator(".game-tools")
      .getByRole("button", { name: "Streamer", exact: true }),
  ).toHaveCount(0);
  const streamer = page
    .locator(".pause-dialog")
    .getByRole("button", { name: "Streamer", exact: true });
  await streamer.click();
  await expect(streamer).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByLabel("Verrouiller la vue du plateau", { exact: true }),
  ).toBeChecked();
  await page
    .getByLabel("Verrouiller la vue du plateau", { exact: true })
    .uncheck();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await zoomBoard(page, -100, 1.1);
  // The view is nobody else's business. Streamer closes the door of the room, and
  // has the others hide its code.
  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => JSON.parse(raw) as { type: string; op?: unknown })
      .map(({ type, op }) => (op ? { type, op } : type)),
  ).toEqual([
    "sync",
    "sync",
    { type: "lobby", op: { type: "lock", locked: true, streamer: true } },
  ]);
});

test("the center map toolbar button explains itself without pinning help", async ({
  page,
}) => {
  await enterMatch(page, { realClock: true });
  const board = page.locator(".canvas-layer");
  const reset = page.getByRole("button", {
    name: "Recentrer le plateau",
    exact: true,
  });
  const hint = page.locator("#disabled-action-hint");
  await reset.hover();
  await expect(hint.locator("strong")).toHaveText("Recentrer le plateau");
  await expect(hint.locator("p")).toHaveText("Revenir à la vue par défaut.");
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Règles de la partie", exact: true })
    .focus();
  await reset.focus();
  await expect(hint.locator("strong")).toHaveText("Recentrer le plateau");
  await expect(reset).toHaveAttribute(
    "aria-describedby",
    /disabled-action-hint/,
  );
  await expect(reset).not.toHaveAttribute("title");
  await expect(reset).not.toHaveAttribute("aria-expanded");
  await expect(page.locator(".game-tools .streamer-toggle")).toHaveCount(0);
  await dragBoard(
    page,
    await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 }),
    QUARTER_DRAG,
    20,
  );
  await expectQuarterTurn(page);
  await reset.hover();
  await expect(hint).toBeVisible();
  await reset.click();
  await expect(hint).not.toBeVisible();
  await expect(board).toHaveAttribute("data-board-yaw", "0");
  await expect(board).toHaveAttribute("data-board-pitch", "0");
});

test("center map eases the whole view home", async ({ page }) => {
  const match = await enterMatch(page, { realClock: true });
  const board = page.locator(".canvas-layer");
  const reset = page.getByRole("button", {
    name: "Recentrer le plateau",
    exact: true,
  });
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "false",
  );
  // The move must show its middle even when the renderer takes a third of a
  // second per frame: each frame then advances it by one small step.
  await page.evaluate(async () => {
    const modulePath = performance
      .getEntriesByType("resource")
      .find((entry) => /\/gsap\.js/.test(entry.name))?.name;
    if (!modulePath) throw new Error("Expected the loaded GSAP module");
    const { gsap } = (await import(modulePath)) as typeof import("gsap");
    gsap.ticker.lagSmoothing(40, 40);
  });
  for (const viewport of DESKTOP_SIZES.slice(0, 3)) {
    await page.setViewportSize(viewport);
    await board.focus();
    for (let step = 0; step < 6; step++) await page.keyboard.press("+");
    await expect(board).toHaveAttribute("data-board-zoom", "1.6");
    await dragBoard(
      page,
      await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 }),
      QUARTER_DRAG,
      60,
    );
    await expectQuarterTurn(page);
    await dragBoard(
      page,
      await boardScreenPoint(page, { x: 0, y: LOT_TOP, z: 0 }),
      80,
      35,
      true,
    );
    const initial = (await boardView(page)).map(Number);
    expect(initial[3]).toBeGreaterThan(0);
    expect(initial[4]).toBeGreaterThan(0);
    expect(Math.abs(initial[1])).toBeGreaterThan(0);
    expect(Math.abs(initial[2])).toBeGreaterThan(0);
    const recording = board.evaluate(
      (element) =>
        new Promise<number[][]>((resolve) => {
          const frames: number[][] = [];
          const started = performance.now();
          // At 40 ms per frame, a slow software renderer can need many seconds
          // for this 0.55 s move.
          const sample = () => {
            const data = (element as HTMLElement).dataset;
            frames.push(
              [
                data.boardZoom,
                data.boardPanX,
                data.boardPanY,
                data.boardYaw,
                data.boardPitch,
              ].map(Number),
            );
            const home = String(frames.at(-1)) === "1,0,0,0,0";
            if (home || performance.now() - started >= 30_000) resolve(frames);
            else requestAnimationFrame(sample);
          };
          sample();
        }),
    );
    await reset.click();
    const frames = await recording;
    expect(
      frames.some(
        (view) =>
          view[0] > 1 &&
          view[0] < 1.6 &&
          Math.abs(view[0] * 10 - Math.round(view[0] * 10)) > 0.001,
      ),
    ).toBe(true);
    for (let axis = 1; axis < 5; axis++) {
      expect(
        frames.some(
          (view) =>
            Math.abs(view[axis]) > 0 &&
            Math.abs(view[axis]) < Math.abs(initial[axis]),
        ),
      ).toBe(true);
    }
    await expect
      .poll(async () => (await boardView(page)).map(Number))
      .toEqual([1, 0, 0, 0, 0]);
    await page.screenshot({
      path: `.local/verification/smooth-center-${viewport.width}.png`,
    });
  }
  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync"]);
});

test("new zoom input interrupts an active center map transition", async ({
  page,
}) => {
  const match = await enterMatch(page);
  const board = page.locator(".canvas-layer");
  const reset = page.getByRole("button", {
    name: "Recentrer le plateau",
    exact: true,
  });
  const box = await board.boundingBox();
  if (!box) throw new Error("Expected the mounted board");
  await dragBoard(
    page,
    { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    QUARTER_DRAG,
    60,
  );
  await expectQuarterTurn(page);
  const beforeReset = await boardView(page);
  // Control time only for interruption: runner latency can outlast the reset.
  await freezeClock(page);
  await reset.click();
  await page.clock.runFor(150);
  const duringReset = await boardView(page);
  expect(Number(duringReset[3])).toBeGreaterThan(0);
  expect(Number(duringReset[3])).toBeLessThan(Number(beforeReset[3]));
  await board.focus();
  await page.keyboard.press("+");
  const interrupted = await boardView(page);
  expect(Number(interrupted[0])).toBeGreaterThan(Number(duringReset[0]));
  expect(Number(interrupted[3])).toBeGreaterThan(0);
  // Wait beyond the old reset's duration and verify it cannot overwrite new input.
  // Only the turn moves on: it finishes on the nearest diagonal.
  await page.clock.runFor(700);
  await expectQuarterTurn(page);
  const [zoom, panX, panY, , pitch] = interrupted;
  expect(await boardView(page)).toEqual([
    zoom,
    panX,
    panY,
    String(Math.PI / 2),
    pitch,
  ]);
  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync"]);
});

test("a released board settles on its diagonal and a new grab takes over", async ({
  page,
}) => {
  const match = await enterMatch(page);
  const board = page.locator(".canvas-layer");
  const yaw = async () => Number(await board.getAttribute("data-board-yaw"));
  const expectSettling = async (from: number) => {
    await expect.poll(yaw).toBeGreaterThan(from + 0.001);
    expect(await yaw()).toBeLessThan(Math.PI / 2);
  };

  // The controlled clock hides the module list that boardScreenPoint reads.
  const box = await board.boundingBox();
  if (!box) throw new Error("Expected the mounted board");
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + QUARTER_DRAG, center.y, { steps: 8 });
  await expect.poll(yaw).toBeCloseTo(1, 6);
  await freezeClock(page);
  // Holding the board still never settles it.
  expect(await yaw()).toBeCloseTo(1, 6);
  await page.mouse.up();
  await page.clock.runFor(100);
  await expectSettling(1);

  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  const held = await yaw();
  await page.clock.runFor(500);
  expect(await yaw()).toBe(held);
  await page.mouse.up();
  await page.clock.runFor(500);
  await expectQuarterTurn(page);

  // Zooming leaves a running settle alone.
  await dragBoard(page, center, -100, 0);
  await expect.poll(yaw).toBeCloseTo(Math.PI / 2 - 0.25, 6);
  await page.clock.runFor(100);
  await expectSettling(Math.PI / 2 - 0.25);
  await zoomBoard(page, -100, 1.1);
  await page.clock.runFor(500);
  await expectQuarterTurn(page);
  await expect(board).toHaveAttribute("data-board-zoom", "1.1");

  // Potato PC needs no animation frame.
  await openSettings(page);
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  await page.getByRole("radio", { name: "Potato PC", exact: true }).check();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.locator("main")).toHaveAttribute(
    "data-reduced-motion",
    "true",
  );
  await dragBoard(page, center, -QUARTER_DRAG, 0);
  await expect(board).toHaveAttribute("data-board-yaw", "0");

  // A turn that springs back also returns to the same place on a close view.
  for (let step = 12; step <= 20; step++)
    await zoomBoard(page, -100, step / 10);
  await dragBoard(page, center, 500, 0, true);
  const pan = async () => Number(await board.getAttribute("data-board-pan-x"));
  await expect.poll(pan).toBeGreaterThan(2);
  const chosen = await pan();
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + 300, center.y, { steps: 8 });
  await expect.poll(pan).toBeLessThan(chosen - 0.5);
  await page.mouse.up();
  await expect(board).toHaveAttribute("data-board-yaw", "0");
  await expect.poll(pan).toBeCloseTo(chosen, 6);

  expect(
    match.messages
      .filter((raw) => raw.startsWith("{"))
      .map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync"]);
});
