import {
  type BrowserContext,
  expect,
  type Page,
  type WebSocketRoute,
} from "@playwright/test";
import {
  NOT_ADMITTED_CODE,
  PROTOCOL_VERSION,
  REMOVED_REASON,
  RoomConfigSchema,
  SEAT_GIVEN_CODE,
} from "../src/shared/protocol/index.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { addBots } from "./lobby.js";
import { expectAtRest } from "./rest.js";
import { test } from "./test.js";

test.use({ lowGraphics: true });

const SEATS_KEY = "polytour-seats-v1";
const offerOf = (page: Page) => page.locator(".resume-offer");
const savedSeats = (page: Page) =>
  page.evaluate((key) => localStorage.getItem(key), SEATS_KEY);
const tokenOf = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(sessionStorage.getItem("polytour-room-v1") ?? "{}") as {
          token?: string;
        }
      ).token,
  );
const online = (page: Page) =>
  expect(page.locator(".connection-dot")).toHaveAttribute(
    "data-state",
    "online",
  );

async function openRoom(page: Page, name: string) {
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill(name);
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await online(page);
  return new URL(page.url()).searchParams.get("room") ?? "";
}

/** A tab opened later, and how many times it reached a room. */
async function openHome(context: BrowserContext, path = "/") {
  const page = await context.newPage();
  const sockets: string[] = [];
  page.on("websocket", (socket) => {
    if (socket.url().includes("/ws/room/")) sockets.push(socket.url());
  });
  await page.goto(path);
  return { page, sockets };
}

test("a player who closed their tab resumes the paused match from the home screen", async ({
  context,
  page,
}) => {
  const code = await openRoom(page, "Poli");
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(page.locator(".player-card")).toHaveCount(2);
  await expect(page.locator(".start-order-dialog[open]")).toBeVisible();
  await expect(page.locator(".start-order-dialog[open]")).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  const paused = "La partie est en pause.";
  await expect(page.locator(".pause-note")).toContainText(paused);
  const clock = await page.locator(".match-clock").innerText();
  const token = await tokenOf(page);
  expect(token).toMatch(/^[a-f0-9]{64}$/);
  await page.close();

  const { page: home, sockets } = await openHome(context);
  const offer = offerOf(home);
  await expect(offer).toContainText("Partie en cours");
  await expect(offer).toContainText(code);
  await expect(offer).toContainText("Poli");
  await expectAtRest(offer);
  // The last one is the smallest window the home screen is made for.
  for (const size of [...DESKTOP_SIZES, { width: 1366, height: 650 }]) {
    await home.setViewportSize(size);
    const layout = await home.evaluate(() => {
      const box = (selector: string) =>
        document.querySelector(selector)?.getBoundingClientRect() ??
        new DOMRect();
      return {
        underHeader:
          box(".resume-offer").top >= box(".topbar .brand").bottom - 1,
        overConsole:
          box(".resume-offer").bottom < box(".welcome-head").top &&
          Math.abs(box(".resume-offer").left - box(".welcome-copy").left) < 2,
        scrolls: document.documentElement.scrollHeight > innerHeight,
      };
    });
    expect(layout, `${size.width}x${size.height}`).toEqual({
      underHeader: true,
      overConsole: true,
      scrolls: false,
    });
    if (size.width <= 1920 && size.height >= 720)
      await home.screenshot({
        path: `.local/verification/resume-offer-${size.width}.png`,
      });
  }
  await home.setViewportSize({ width: 1440, height: 900 });
  // It is only an offer: the page stays out of the room until it is accepted.
  expect(sockets).toEqual([]);
  expect(await home.content()).not.toContain(token);

  await offer.getByRole("button", { name: "Reprendre la partie" }).click();
  await expect(home.locator(".player-card")).toHaveCount(2);
  await expect(home.locator(".pause-note")).toContainText(paused);
  await expect(home.locator(".match-clock")).toHaveText(clock);
  await expect(home).toHaveURL(new RegExp(`\\?room=${code}$`));
  expect(await tokenOf(home)).toBe(token);

  // Quitting a running match is not final: the player may still change their mind.
  const quit = async () => {
    await home.getByRole("button", { name: "Quitter", exact: true }).click();
    await expect(home.locator(".pause-dialog")).toContainText(
      "La partie vous attendra en pause pendant 7 jours.",
    );
    await home.getByRole("button", { name: "Quitter la partie" }).click();
    await expect(home.locator(".welcome-play")).toBeVisible();
  };
  await quit();
  await expect(offer).toContainText("Partie en cours");
  await expect(offer).toContainText("Poli");
  await offer.getByRole("button", { name: "Reprendre la partie" }).click();
  await expect(home.locator(".player-card")).toHaveCount(2);
  expect(await tokenOf(home)).toBe(token);

  // Typing the code under the same name is the same wish, not a new player.
  await expect(home.locator(".pause-note")).toContainText(paused);
  await quit();
  await home.getByLabel("Vous avez un code ?").fill(code);
  await home.getByRole("button", { name: "Rejoindre", exact: true }).click();
  await expect(home.locator(".player-card")).toHaveCount(2);
  expect(await tokenOf(home)).toBe(token);

  // A player who declines the offer is not asked again.
  await expect(home.locator(".pause-note")).toContainText(paused);
  await quit();
  await offer
    .getByRole("button", { name: "Ne plus proposer cette partie" })
    .click();
  await expect(home.locator(".player-crew")).toBeVisible();
  expect(await savedSeats(home)).toBeNull();
  await home.reload();
  await expect(home.locator(".player-crew")).toBeVisible();
  await expect(offerOf(home)).toHaveCount(0);
});

test("the pieces stand up in the pause menu, and a lobby left on purpose is forgotten", async ({
  page,
}) => {
  await openRoom(page, "Poli");
  expect(await savedSeats(page)).not.toBeNull();
  await page.getByRole("button", { name: "Quitter", exact: true }).click();
  await expect(page.locator(".player-crew")).toBeVisible();
  expect(await savedSeats(page)).toBeNull();

  await openRoom(page, "Poli");
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(page.locator(".start-order-dialog[open]")).toBeVisible();
  await expect(page.locator(".start-order-dialog[open]")).toHaveCount(0, {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await expect(page.locator(".pause-note")).toContainText("en pause");
  const pieces = page.locator(".pause-dialog .avatar-pawn");
  await expect(pieces).toHaveCount(2);
  for (const piece of await pieces.all())
    await expect(piece).toHaveCSS("transform", "none");
  for (const size of [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    await page.screenshot({
      path: `.local/verification/pause-crew-${size.width}.png`,
    });
  }
});

test("two tabs of one browser keep their own seats, and only a closed one is offered", async ({
  context,
  page: ada,
}) => {
  const code = await openRoom(ada, "Ada");
  const { page: bob } = await openHome(context, `/?room=${code}`);
  await bob.getByLabel("Votre nom de joueur").fill("Bob");
  // Ada's seat is open in the first tab: Bob takes another one.
  await expect(offerOf(bob)).toHaveCount(0);
  await bob.getByRole("button", { name: "Rejoindre", exact: true }).click();
  await online(bob);
  await expect(ada.locator(".lobby-seats")).toContainText("Bob");
  const [adaToken, bobToken] = [await tokenOf(ada), await tokenOf(bob)];
  expect(adaToken).not.toBe(bobToken);

  // A refresh gives each tab its own player back.
  await bob.reload();
  await online(bob);
  expect(await tokenOf(bob)).toBe(bobToken);

  const { page: home, sockets } = await openHome(context);
  await expect(home.locator(".player-crew")).toBeVisible();
  await home.waitForTimeout(500);
  await expect(offerOf(home)).toHaveCount(0);
  await bob.close();
  await expect(offerOf(home)).toContainText("Votre salle est ouverte");
  await expect(offerOf(home)).toContainText("Bob");
  expect(sockets).toEqual([]);

  // Two tabs show the same offer: once one accepts it, the other has nothing.
  const { page: other } = await openHome(context);
  await expect(offerOf(other)).toContainText("Bob");
  await offerOf(home)
    .getByRole("button", { name: "Revenir dans la salle" })
    .click();
  await online(home);
  expect(await tokenOf(home)).toBe(bobToken);
  await expect(offerOf(other)).toHaveCount(0);
  await online(ada);
  expect(await tokenOf(ada)).toBe(adaToken);
  await expect(ada.locator(".network-error")).toHaveCount(0);

  // The invitation of the room offers a closed seat too, without its code.
  await ada.close();
  const { page: back } = await openHome(context, `/?room=${code}`);
  await expect(offerOf(back)).toContainText("Ada");
  await expect(offerOf(back)).not.toContainText(code);
  await offerOf(back)
    .getByRole("button", { name: "Revenir dans la salle" })
    .click();
  await online(back);
  expect(await tokenOf(back)).toBe(adaToken);
});

test("streamer mode offers the seat without showing the room code", async ({
  context,
  page,
}) => {
  const code = await openRoom(page, "Poli");
  await page.close();
  await context.addInitScript(() =>
    localStorage.setItem("polytour.streamer", "true"),
  );
  const { page: home } = await openHome(context);
  await expect(offerOf(home)).toContainText("Poli");
  expect(await home.content()).not.toContain(code);
  await offerOf(home)
    .getByRole("button", { name: "Revenir dans la salle" })
    .click();
  await online(home);
  await expect(home).toHaveURL(/\/$/);
});

const credentials = {
  roomCode: "ABCD23",
  seat: 0,
  token: "test-capability-not-real",
};

for (const [reason, code, message] of [
  ["Room expired", 1000, "Cette salle a expiré"],
  [REMOVED_REASON, NOT_ADMITTED_CODE, "Le chef de salle vous a retiré"],
  ["Léa", SEAT_GIVEN_CODE, "Léa joue maintenant à votre place."],
] as const) {
  test(`forgets a seat that the room closed: ${reason}`, async ({
    context,
    page,
  }) => {
    let socket: WebSocketRoute | undefined;
    await page.route("**/api/rooms", (route) =>
      route.fulfill({ status: 201, json: credentials }),
    );
    await page.routeWebSocket("**/ws/room/**", (ws) => {
      socket = ws;
      ws.onMessage(() =>
        ws.send(
          JSON.stringify({
            type: "welcome",
            protocolVersion: PROTOCOL_VERSION,
            you: { seat: 0, member: null },
            seq: 0,
            snapshot: null,
            randomness: null,
            lobby: {
              roomCode: credentials.roomCode,
              hostSeat: 0,
              status: "lobby",
              config: RoomConfigSchema.parse({}),
              seats: [0, 1, 2, 3].map((seat) => ({
                seat,
                name: seat ? "" : "Poli",
                control: seat ? null : "human",
                online: !seat,
              })),
            },
          }),
        ),
      );
    });
    await openRoom(page, "Poli");
    expect(await savedSeats(page)).toContain(credentials.token);
    await socket?.close({ code, reason });
    await expect(page.locator("body")).toContainText(message);
    expect(await savedSeats(page)).toBeNull();
    await page.close();
    const { page: home } = await openHome(context);
    expect(await savedSeats(home)).toBeNull();
  });
}

test("asks the server before offering a seat, and drops one whose room or date is over", async ({
  page,
}) => {
  const lookups: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith("/api/rooms/")) lookups.push(pathname);
  });
  const save = (until: number) =>
    page.evaluate(([key, value]) => localStorage.setItem(key, value), [
      SEATS_KEY,
      JSON.stringify([
        {
          roomCode: "ZZYYYY",
          seat: 0,
          token: "0".repeat(64),
          name: "P",
          until,
        },
      ]),
    ] as const);
  await page.goto("/");
  await expect(page.locator(".player-crew")).toBeVisible();
  expect(lookups).toEqual([]);

  await save(Date.now() - 1);
  await page.reload();
  await expect.poll(() => savedSeats(page)).toBeNull();
  expect(lookups).toEqual([]);

  // The real server knows no such room.
  await save(Date.now() + 60_000);
  await page.reload();
  await expect.poll(() => savedSeats(page)).toBeNull();
  expect(new Set(lookups)).toEqual(new Set(["/api/rooms/ZZYYYY"]));
  await expect(offerOf(page)).toHaveCount(0);
});
