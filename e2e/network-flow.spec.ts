import { expect, type Page, type WebSocketRoute } from "@playwright/test";
import {
  OPENED_ELSEWHERE_CODE,
  PROTOCOL_VERSION,
  RoomConfigSchema,
} from "../src/shared/protocol/index.js";
import { test } from "./test.js";

// These clocks run for minutes: a living board would draw each second of them.
test.use({ lowGraphics: true });

const credentials = {
  roomCode: "ABCD23",
  seat: 0,
  token: "test-capability-not-real",
};
const welcome = (seq = 0, protocolVersion = PROTOCOL_VERSION) =>
  JSON.stringify({
    type: "welcome",
    protocolVersion,
    you: { seat: 0 },
    seq,
    snapshot: null,
    randomness: null,
    lobby: {
      roomCode: credentials.roomCode,
      hostSeat: 0,
      status: "lobby",
      config: RoomConfigSchema.parse({}),
      seats: [0, 1, 2, 3].map((seat) => ({
        seat,
        name: ["Network fixture", "Milo", "", ""][seat],
        control: seat === 0 ? "human" : seat === 1 ? "bot" : null,
        online: seat === 0,
      })),
    },
  });

/** The music asks a room for its time whenever it likes: no part of these tests. */
const asksTheTime = (message: string | Buffer) =>
  (JSON.parse(String(message)) as { type: string }).type === "ping";
/** Welcoming again whoever asks the time would clear the page's own messages. */
const welcomes = (ws: WebSocketRoute) =>
  ws.onMessage((message) => {
    if (!asksTheTime(message)) ws.send(welcome());
  });

async function pauseTimers(page: Page) {
  const time = new Date("2026-10-01T07:00:00Z");
  await page.clock.install({ time });
  await page.clock.pauseAt(new Date(time.getTime() + 1000));
}

async function enterMockRoom(page: Page) {
  await page.route("**/api/rooms", (route) =>
    route.fulfill({ status: 201, json: credentials }),
  );
  await page.goto("/");
  await page.evaluate(() => {
    const BrowserWebSocket = window.WebSocket;
    let closed = 0;
    window.WebSocket = class extends BrowserWebSocket {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        this.addEventListener("close", () => {
          closed += 1;
          document.documentElement.dataset.fixtureSocketClosed = String(closed);
        });
      }
    };
  });
  await page.getByLabel("Votre nom de joueur").fill("Network fixture");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
}

test("shows an HTTP failure clearly and never stores failed room credentials", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/api/rooms", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      status: 500,
      contentType: "text/plain",
      body: "Internal Server Error",
    });
  });
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Network fixture");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("HTTP 500");
  await expect(page.getByRole("alert")).not.toContainText("Unexpected token");
  expect(requests).toHaveLength(1);
  expect(
    await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
  ).toBeNull();

  await page.route("**/api/rooms/ABCD23/join", (route) =>
    route.fulfill({ status: 409, json: { error: "room-full" } }),
  );
  await page.getByLabel("Vous avez un code ?").fill("ABCD23");
  await page.getByRole("button", { name: "Rejoindre", exact: false }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Cette salle est complète",
  );
  expect(
    await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
  ).toBeNull();
});

test("repeated Enter creates only one pending room request and permits retry after failure", async ({
  page,
}) => {
  let requests = 0;
  let releaseFirst: () => void = () => {};
  const firstResponse = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  await page.route("**/api/rooms", async (route) => {
    requests += 1;
    const first = requests === 1;
    if (first) await firstResponse;
    await route.fulfill({
      status: first ? 500 : 503,
      contentType: "text/plain",
      body: "Internal Server Error",
    });
  });
  await page.goto("/");
  const name = page.getByLabel("Votre nom de joueur");
  await name.fill("Network fixture");
  try {
    await name.press("Enter");
    await expect.poll(() => requests).toBe(1);
    await expect(page.locator(".welcome-play")).toBeDisabled();
    for (let index = 0; index < 5; index += 1) await name.press("Enter");
    expect(requests).toBe(1);
  } finally {
    releaseFirst();
  }
  await expect(page.getByRole("alert")).toContainText("HTTP 500");
  await expect(
    page.getByRole("button", { name: "Jouer", exact: true }),
  ).toBeEnabled();
  await name.press("Enter");
  await expect(page.getByRole("alert")).toContainText("HTTP 503");
  expect(requests).toBe(2);
  expect(
    await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
  ).toBeNull();
});

test("stops retrying an accepted socket that repeatedly fails before welcome", async ({
  page,
}) => {
  await pauseTimers(page);
  let attempts = 0;
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    attempts += 1;
    ws.onMessage(
      () => void ws.close({ code: 1011, reason: "Fixture sync failure" }),
    );
  });
  await enterMockRoom(page);
  await expect.poll(() => attempts).toBe(1);
  for (const [index, delay] of [1000, 2000, 4000, 8000, 8000].entries()) {
    // Route callbacks run in Node while reconnect timers run in the browser.
    // Wait for its actual close event before advancing that browser clock.
    await expect(page.locator("html")).toHaveAttribute(
      "data-fixture-socket-closed",
      String(index + 1),
    );
    await page.clock.runFor(delay);
    await expect.poll(() => attempts).toBe(index + 2);
  }
  await expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "offline",
  );
  await expect(page.locator(".network-error")).toContainText(
    "La salle ne répond pas",
  );
  await page.clock.runFor(60_000);
  expect(attempts).toBe(6);
});

test("says that a room has expired instead of retrying, and leads back home", async ({
  page,
}) => {
  // The real server refuses this connection: the room does not exist.
  await page.addInitScript(() =>
    sessionStorage.setItem(
      "polytour-room-v1",
      JSON.stringify({ roomCode: "ZZYYYY", seat: 0, token: "0".repeat(64) }),
    ),
  );
  await page.goto("/");
  const alert = page.locator(".network-error");
  await expect(alert).toContainText("Cette salle a expiré");
  await expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "offline",
  );
  await expect(alert.getByRole("button")).toHaveText("Retour à l’accueil");
  await alert.getByRole("button").click();
  await expect(page.locator(".welcome-play")).toBeVisible();
  await expect(alert).toBeHidden();
  expect(
    await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
  ).toBeNull();
});

test("coalesces snapshot recovery, suppresses duplicate commands and clears their timer on disconnect", async ({
  page,
}) => {
  await pauseTimers(page);
  const sockets: WebSocketRoute[] = [];
  const messages: string[][] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    const index = sockets.length;
    sockets.push(ws);
    messages.push([]);
    ws.onMessage((message) => {
      if (asksTheTime(message)) return;
      messages[index].push(String(message));
      if (messages[index].length === 1) ws.send(welcome());
    });
  });
  await enterMockRoom(page);
  await expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "online",
  );
  const gap = JSON.stringify({
    type: "events",
    fromSeq: 2,
    toSeq: 2,
    events: [],
  });
  for (let index = 0; index < 4; index += 1) sockets[0].send(gap);
  await expect.poll(() => messages[0].length).toBe(2);
  expect(
    messages[0].map((raw) => (JSON.parse(raw) as { type: string }).type),
  ).toEqual(["sync", "sync"]);
  sockets[0].send(welcome(2));
  await expect(
    page.getByRole("button", { name: "Démarrer la partie" }),
  ).toBeEnabled();
  await page
    .getByRole("button", { name: "Démarrer la partie" })
    .evaluate((button) => {
      (button as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
  await expect.poll(() => messages[0].length).toBe(3);
  expect((JSON.parse(messages[0][2]) as { type: string }).type).toBe("lobby");
  await sockets[0].close({ code: 1011, reason: "Fixture reconnect" });
  await page.clock.runFor(1000);
  await expect.poll(() => sockets.length).toBe(2);
  await expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "online",
  );
  await page.clock.runFor(10_000);
  expect(messages[1]).toHaveLength(1);
  await expect(page.locator(".network-error")).toHaveCount(0);
});

test("rules closed while offline are sent once the room is back", async ({
  page,
}) => {
  await pauseTimers(page);
  const sockets: WebSocketRoute[] = [];
  const messages: string[][] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    const index = sockets.length;
    sockets.push(ws);
    messages.push([]);
    ws.onMessage((message) => {
      if (asksTheTime(message)) return;
      messages[index].push(String(message));
      if (messages[index].length === 1) ws.send(welcome());
    });
  });
  await enterMockRoom(page);
  await page.locator(".settings-trigger").click();
  const dialog = page.locator(".pause-dialog");
  await expect(dialog.locator(".pause-rules .field-note")).toHaveCount(0);
  await dialog
    .getByRole("group", { name: "Durée de partie" })
    .getByRole("radio", { name: "60 min", exact: true })
    .check();
  await sockets[0].close({ code: 1011, reason: "Fixture reconnect" });
  await expect(dialog.locator(".pause-rules .field-note")).toHaveText(
    "Reconnexion en cours. Vos changements seront envoyés ensuite.",
  );
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(messages[0]).toHaveLength(1);
  await page.clock.runFor(1000);
  await expect.poll(() => messages[1]?.length).toBe(2);
  expect(JSON.parse(messages[1][1])).toMatchObject({
    type: "lobby",
    op: { type: "settings", config: { timeLimitMinutes: 60 } },
  });
  await page.clock.runFor(5000);
  expect(messages[1]).toHaveLength(2);
});

test("does not retry a room that rejects its socket session", async ({
  page,
}) => {
  await pauseTimers(page);
  let attempts = 0;
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    attempts += 1;
    ws.onMessage(
      () => void ws.close({ code: 1008, reason: "Session missing" }),
    );
  });
  await enterMockRoom(page);
  await expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "offline",
  );
  await expect(page.locator(".network-error")).toContainText(
    "La connexion à cette salle a été refusée",
  );
  await page.clock.runFor(60_000);
  expect(attempts).toBe(1);
  // Only this connection was refused: the place is still there to go back to.
  await page.getByRole("button", { name: "Reconnecter" }).click();
  await expect.poll(() => attempts).toBe(2);
});

test("confirms leaving before clearing the lobby, even with a pending socket command", async ({
  page,
}) => {
  await pauseTimers(page);
  const sockets: WebSocketRoute[] = [];
  const messages: string[] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    sockets.push(ws);
    ws.onMessage((message) => {
      if (asksTheTime(message)) return;
      messages.push(String(message));
      if (messages.length === 1) ws.send(welcome());
    });
  });
  const requests: { method: string; authorization: string | undefined }[] = [];
  let releaseDeparture: () => void = () => {};
  const departureResponse = new Promise<void>((resolve) => {
    releaseDeparture = resolve;
  });
  await page.route("**/api/rooms/ABCD23/leave", async (route) => {
    requests.push({
      method: route.request().method(),
      authorization: route.request().headers().authorization,
    });
    await departureResponse;
    await route.fulfill({ status: 200, json: { ok: true } });
  });
  await enterMockRoom(page);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect.poll(() => messages.length).toBe(2);
  try {
    await page
      .getByRole("button", { name: "Quitter", exact: true })
      .evaluate((button) => {
        (button as HTMLButtonElement).click();
        (button as HTMLButtonElement).click();
      });
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      method: "POST",
      authorization: `Bearer ${credentials.token}`,
    });
    await expect(
      page.getByRole("button", { name: "Départ en cours…" }),
    ).toBeDisabled();
    expect(
      await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
    ).toBe(JSON.stringify(credentials));
    await expect(page).toHaveURL(/\?room=ABCD23$/);
    // The server closes departed sockets before the HTTP response can arrive.
    await sockets[0].close({ code: 1008, reason: "Left room" });
    await expect(page.locator(".connection-dot")).toHaveAttribute(
      "data-state",
      "offline",
    );
    await expect(page.locator(".network-error")).toHaveCount(0);
  } finally {
    releaseDeparture();
  }
  await expect(
    page.getByRole("button", { name: "Jouer", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
  ).toBeNull();
  await expect(page).not.toHaveURL(/\?room=/);
  await page.clock.runFor(60_000);
  expect(sockets).toHaveLength(1);
  expect(requests).toHaveLength(1);
  await expect(page.locator(".network-error")).toHaveCount(0);
});

for (const failure of ["http", "network", "invalid-response"] as const) {
  test(`preserves the lobby after a ${failure} departure failure and allows retry`, async ({
    page,
  }) => {
    await pauseTimers(page);
    let sockets = 0;
    await page.routeWebSocket("**/ws/room/**", (ws) => {
      sockets += 1;
      welcomes(ws);
    });
    let requests = 0;
    await page.route("**/api/rooms/ABCD23/leave", async (route) => {
      requests += 1;
      if (requests > 1)
        return route.fulfill({ status: 200, json: { ok: true } });
      if (failure === "network") return route.abort("failed");
      if (failure === "invalid-response")
        return route.fulfill({ status: 200, json: { ok: false } });
      return route.fulfill({ status: 503, json: { error: "unavailable" } });
    });
    await enterMockRoom(page);
    const leave = page.getByRole("button", { name: "Quitter", exact: true });
    await leave.click();
    await expect(page.getByRole("alert")).toContainText(
      "Votre départ n’a pas été confirmé",
    );
    await expect(leave).toBeEnabled();
    await expect(page).toHaveURL(/\?room=ABCD23$/);
    expect(
      await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
    ).toBe(JSON.stringify(credentials));
    await expect(page.locator(".connection-dot")).toHaveAttribute(
      "data-state",
      "online",
    );
    await leave.click();
    await expect(
      page.getByRole("button", { name: "Jouer", exact: true }),
    ).toBeVisible();
    expect(requests).toBe(2);
    expect(
      await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
    ).toBeNull();
    await page.clock.runFor(60_000);
    expect(sockets).toBe(1);
    await expect(page.locator(".network-error")).toHaveCount(0);
  });
}

for (const status of [401, 404]) {
  test(`can leave an offline room when the departure endpoint returns ${status}`, async ({
    page,
  }) => {
    const sockets: WebSocketRoute[] = [];
    await page.routeWebSocket("**/ws/room/**", (ws) => {
      sockets.push(ws);
      welcomes(ws);
    });
    await page.route("**/api/rooms/ABCD23/leave", (route) =>
      route.fulfill({ status, json: { error: "gone" } }),
    );
    await enterMockRoom(page);
    await expect(page.locator(".connection-dot")).toHaveAttribute(
      "data-state",
      "online",
    );
    await sockets[0].close({ code: 1008, reason: "Session missing" });
    await expect(page.locator(".connection-dot")).toHaveAttribute(
      "data-state",
      "offline",
    );
    await page.getByRole("button", { name: "Quitter", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Jouer", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => sessionStorage.getItem("polytour-room-v1")),
    ).toBeNull();
    await expect(page.locator(".network-error")).toHaveCount(0);
  });
}

test("explains a departure from another tab and does not reconnect it", async ({
  page,
}) => {
  await pauseTimers(page);
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    sockets.push(ws);
    welcomes(ws);
  });
  await enterMockRoom(page);
  await expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "online",
  );
  await sockets[0].close({ code: 1008, reason: "Left room" });
  await expect(page.getByRole("alert")).toContainText(
    "Vous avez quitté cette salle depuis un autre onglet",
  );
  await expect(page.getByRole("alert").getByRole("button")).toHaveText([
    "Retour à l’accueil",
  ]);
  await page.clock.runFor(60_000);
  expect(sockets).toHaveLength(1);
});

test("says that the game goes on in another window and comes back on request", async ({
  page,
}) => {
  await pauseTimers(page);
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    sockets.push(ws);
    welcomes(ws);
  });
  await enterMockRoom(page);
  const dot = page.locator(".connection-dot");
  await expect(dot).toHaveAttribute("data-state", "online");
  await sockets[0].close({
    code: OPENED_ELSEWHERE_CODE,
    reason: "Opened elsewhere",
  });
  await expect(page.getByRole("alert")).toContainText(
    "La partie continue dans une autre fenêtre",
  );
  await page.clock.runFor(60_000);
  expect(sockets).toHaveLength(1);
  await page.getByRole("button", { name: "Reconnecter" }).click();
  await expect(dot).toHaveAttribute("data-state", "online");
  await expect(page.getByRole("alert")).toHaveCount(0);
  expect(sockets).toHaveLength(2);
});

test("requires refresh for a previous protocol and never enables stale game actions", async ({
  page,
}) => {
  await pauseTimers(page);
  let attempts = 0;
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    attempts += 1;
    ws.onMessage(() => ws.send(welcome(0, PROTOCOL_VERSION - 1)));
  });
  await enterMockRoom(page);
  await expect(page.locator(".network-error")).toContainText(
    "Le jeu a été mis à jour. Actualisez la page pour retrouver votre salle.",
  );
  await expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "offline",
  );
  await expect(
    page.getByRole("button", { name: "Démarrer la partie" }),
  ).toHaveCount(0);
  await expect(page.locator(".decision-panel")).toHaveCount(0);
  await page.clock.runFor(60_000);
  expect(attempts).toBe(1);
});

test("a seat command in flight holds the others back without a flicker", async ({
  page,
}) => {
  await pauseTimers(page);
  const sockets: WebSocketRoute[] = [];
  const commands: { id: string; op: { type: string } }[] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    sockets.push(ws);
    ws.onMessage((raw) => {
      if (asksTheTime(raw)) return;
      const message = JSON.parse(String(raw));
      if (message.type === "sync") ws.send(welcome());
      else commands.push(message);
    });
  });
  await enterMockRoom(page);
  const level = page.locator(".seat-bot-difficulty");
  const remove = page.locator(".seat-remove");
  const add = page.locator(".seat-choice").first();
  await expect(add).toBeVisible();
  const look = () =>
    Promise.all(
      [level, remove, add].map((button) =>
        button.evaluate((element) => {
          const style = getComputedStyle(element);
          return [style.opacity, style.filter, style.color, style.background];
        }),
      ),
    );
  // The pointer leaves the button it pressed, so only the state can differ.
  const press = async (button: typeof level) => {
    await button.dispatchEvent("click");
  };
  const idle = await look();
  await press(level);
  await expect.poll(() => commands.length).toBe(1);

  // Unavailable at once, so the room never drops a click in silence.
  for (const button of [level, remove, add]) {
    await expect(button).toHaveAttribute("aria-disabled", "true");
    await expect(button).not.toHaveAttribute("data-disabled-reason", /./);
  }
  await press(remove);
  await press(add);
  expect(commands).toHaveLength(1);
  // A normal answer comes back before anything on screen has changed.
  await page.clock.runFor(150);
  expect(await look()).toEqual(idle);

  // A long wait is explained on each of them.
  await page.clock.runFor(100);
  for (const button of [level, remove, add])
    await expect(button).toHaveAttribute(
      "data-disabled-reason",
      "En attente de la réponse de la salle.",
    );
  sockets[0].send(JSON.stringify({ type: "ack", id: commands[0].id }));
  for (const button of [level, remove, add])
    await expect(button).not.toHaveAttribute("aria-disabled", "true");
  await press(add);
  await expect.poll(() => commands.length).toBe(2);
  expect(commands[1].op.type).toBe("add-bot");
});
