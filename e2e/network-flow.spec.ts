import { expect, type Page, test, type WebSocketRoute } from "@playwright/test";
import {
  PROTOCOL_VERSION,
  RoomConfigSchema,
} from "../src/shared/protocol/index.js";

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

test("only a room that does not exist marks the code as wrong", async ({
  page,
}) => {
  let answer: { status: number; json: { error: string } } = {
    status: 404,
    json: { error: "room-not-found" },
  };
  await page.route("**/api/rooms/ABCD23/join", (route) =>
    route.fulfill(answer),
  );
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Network fixture");
  const code = page.getByLabel("Vous avez un code ?");
  await code.fill("ABCD23");
  const join = page.getByRole("button", { name: "Rejoindre", exact: false });
  await join.click();
  const message = page.getByRole("alert");
  await expect(message).toBeVisible();
  await expect(code).toHaveAttribute("aria-invalid", "true");
  // The room exists but is full, then the server fails: the code is right.
  for (const next of [
    { status: 409, json: { error: "room-full" }, says: "complète" },
    { status: 503, json: { error: "unavailable" }, says: "HTTP 503" },
  ]) {
    answer = next;
    await join.click();
    await expect(message).toContainText(next.says);
    await expect(code).not.toHaveAttribute("aria-invalid", "true");
    // The message stands under the button that failed, in the same form.
    await expect(message).toHaveAttribute("id", "join-error");
  }
  await expect(page.getByLabel("Votre nom de joueur")).not.toHaveAttribute(
    "aria-invalid",
    "true",
  );
});

for (const motion of ["no-preference", "reduce"] as const)
  test(`one board goes from the home page to the lobby with motion ${motion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.addInitScript(() => {
      const slides: number[] = [];
      Object.assign(window, { slides });
      const { animate } = Element.prototype;
      Element.prototype.animate = function (...args) {
        if (this.matches(".room-preview, .welcome-board-preview"))
          slides.push(
            Number((args[1] as KeyframeAnimationOptions | undefined)?.duration),
          );
        return animate.apply(this, args);
      };
    });
    await page.routeWebSocket("**/ws/room/**", (ws) => {
      ws.onMessage((raw) => {
        if (String(raw).includes('"sync"')) ws.send(welcome());
      });
    });
    await page.route("**/api/rooms", (route) =>
      route.fulfill({ status: 201, json: credentials }),
    );
    await page.goto("/");
    const layer = page.locator(".canvas-layer");
    await expect(layer).toHaveAttribute("data-scene-ready", "true");
    await layer.locator("canvas").evaluate((canvas) => {
      (canvas as HTMLElement).dataset.first = "yes";
    });
    const slides = () =>
      page.evaluate(() => (window as unknown as { slides: number[] }).slides);
    expect(await slides()).toEqual([]);
    await page.getByLabel("Votre nom de joueur").fill("Network fixture");
    await page.getByRole("button", { name: "Jouer", exact: true }).click();
    await expect(page.locator(".room-lobby")).toBeVisible();
    await expect(page.locator(".room-preview canvas")).toHaveAttribute(
      "data-first",
      "yes",
    );
    await expect(page.locator("canvas")).toHaveCount(1);
    expect(await slides()).toEqual(motion === "reduce" ? [] : [320]);
    // The way back is the same.
    await page.getByRole("button", { name: "Quitter", exact: true }).click();
    await expect(page.locator(".welcome-board-preview canvas")).toHaveAttribute(
      "data-first",
      "yes",
    );
    expect(await slides()).toEqual(motion === "reduce" ? [] : [320, 320]);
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

test("lobby controls wait for the last answer instead of losing a click", async ({
  page,
}) => {
  await pauseTimers(page);
  let socket: WebSocketRoute | undefined;
  const commands: { id: string; op: { type: string } }[] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      if (!String(raw).startsWith("{")) return;
      const message = JSON.parse(String(raw)) as { type: string };
      if (message.type === "sync") ws.send(welcome());
      if (message.type === "lobby")
        commands.push(message as unknown as (typeof commands)[number]);
    });
  });
  await enterMockRoom(page);
  const add = page.getByRole("button", { name: /^Ajouter un bot/ }).first();
  const remove = page.getByRole("button", { name: /^Retirer/ });
  // "On this PC" only opens a name field, and place 4 waits for place 3 anyway.
  const controls = page.locator(
    '.seat-choices button[aria-label="Ajouter un bot à la place 3"], .seat-bot-difficulty, .seat-remove, .room-lock input, .lobby-start .button.primary',
  );
  await expect(add).toBeEnabled();
  const look = () =>
    controls.evaluateAll((elements) =>
      elements.map((element) => {
        const { color, backgroundColor, borderColor, opacity } =
          getComputedStyle(element);
        return [color, backgroundColor, borderColor, opacity].join(" ");
      }),
    );
  await page.mouse.move(2, 2);
  const calm = await look();
  expect(calm.length).toBeGreaterThan(4);
  await add.press("Enter");
  await expect.poll(() => commands.length).toBe(1);
  // Every control that would send a command waits, says why, and drops nothing.
  for (const control of await controls.all()) {
    await expect(control).toHaveAttribute("aria-disabled", "true");
    await expect(control).toHaveAttribute("data-waiting", "true");
  }
  await remove.focus();
  await expect(page.getByRole("tooltip")).toContainText(
    "En attente de confirmation.",
  );
  await expect(remove).toBeFocused();
  await remove.press("Enter");
  expect(commands).toHaveLength(1);
  // The answer frees them all, and the same click now counts.
  socket?.send(JSON.stringify({ type: "ack", id: commands[0].id }));
  await expect(remove).toBeEnabled();
  await expect(remove).toBeFocused();
  for (const control of await controls.all())
    await expect(control).not.toHaveAttribute("aria-disabled");
  await remove.press("Enter");
  await expect.poll(() => commands.length).toBe(2);
  expect(commands[1].op.type).toBe("remove-bot");
  socket?.send(JSON.stringify({ type: "ack", id: commands[1].id }));
  await expect(remove).toBeEnabled();
  // A normal answer comes within the time the look takes to change.
  await page.clock.resume();
  await expect.poll(look).toEqual(calm);
  const during = await page.evaluate(async (selector) => {
    const button = document.querySelector<HTMLElement>(selector);
    if (!button) throw new Error("Expected a free seat");
    button.click();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const waiting = document.querySelector<HTMLElement>(selector);
    const style = waiting && getComputedStyle(waiting);
    return {
      waiting: waiting?.dataset.waiting,
      delay: style?.transitionDelay,
      color: style?.color,
      background: style?.backgroundColor,
    };
  }, '.seat-choices button[aria-label="Ajouter un bot à la place 3"]');
  expect(during.waiting).toBe("true");
  expect(during.delay).toBe("0.2s");
  expect(calm[0]).toContain(during.color);
  expect(calm[0]).toContain(during.background);
});

test("rules closed while a command awaits its answer are sent right after it", async ({
  page,
}) => {
  let socket: WebSocketRoute | undefined;
  type Command = {
    id: string;
    op: { type: string; config?: { botDifficulty: string } };
  };
  const commands: Command[] = [];
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      if (!String(raw).startsWith("{")) return;
      const message = JSON.parse(String(raw)) as { type: string };
      if (message.type === "sync") ws.send(welcome());
      if (message.type === "lobby")
        commands.push(message as unknown as Command);
    });
  });
  await enterMockRoom(page);
  await page
    .getByRole("button", { name: "Ajouter un bot à la place 3" })
    .click();
  await expect.poll(() => commands.length).toBe(1);
  await page.locator(".settings-trigger").click();
  const dialog = page.locator(".pause-dialog");
  await dialog.getByRole("radio", { name: "Difficile", exact: true }).check();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(commands).toHaveLength(1);
  socket?.send(JSON.stringify({ type: "ack", id: commands[0].id }));
  await expect.poll(() => commands.length).toBe(2);
  expect(commands[1].op.type).toBe("settings");
  expect(commands[1].op.config?.botDifficulty).toBe("hard");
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
      ws.onMessage(() => ws.send(welcome()));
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
      ws.onMessage(() => ws.send(welcome()));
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
    ws.onMessage(() => ws.send(welcome()));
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
  await page.clock.runFor(60_000);
  expect(sockets).toHaveLength(1);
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
