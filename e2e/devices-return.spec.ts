import {
  type Browser,
  type BrowserContext,
  expect,
  type Page,
} from "@playwright/test";
import type { ServerMessage } from "../src/shared/protocol/index.js";
import { addBots } from "./lobby.js";
import { test } from "./test.js";

/** One player on several screens: each goes away, and comes back. */
test.use({ reducedMotion: "reduce", viewport: { width: 1280, height: 720 } });

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
});

const light = () =>
  localStorage.setItem(
    "polytour.settings.v1",
    JSON.stringify({ version: 1, locale: "fr", graphics: "potato" }),
  );

async function newPhone(browser: Browser, baseURL: string | undefined) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 393, height: 852 },
    screen: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
    locale: "fr-CH",
    reducedMotion: "reduce",
  });
  contexts.push(context);
  await context.addInitScript(light);
  return context;
}

/** What this page heard from the room. */
function hearing(page: Page) {
  const heard = { paused: false, resumed: 0, keys: [] as string[] };
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string" || !payload.startsWith("{")) return;
      const message = JSON.parse(payload) as ServerMessage;
      if (message.type === "link") heard.keys.push(message.key);
      if (message.type !== "events") return;
      for (const event of message.events) {
        if (event.type === "PauseChanged")
          heard.paused = event.pause?.kind === "paused";
        if (event.type !== "GameResumed") continue;
        heard.paused = false;
        heard.resumed += 1;
      }
    }),
  );
  return heard;
}

/** Anna alone in her lobby, with a bot. */
async function lobby(page: Page) {
  await page.addInitScript(light);
  const heard = hearing(page);
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Anna");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(".lobby-seat").first()).toBeVisible();
  await addBots(page, 1);
  const code = new URL(page.url()).searchParams.get("room") ?? "";
  return { heard, code };
}
const panel = (page: Page) => page.getByRole("dialog", { name: "Mode TV" });
/** Opens the panel that shows a code, and gives the address behind it. */
async function seatAddress(
  page: Page,
  code: string,
  { keys }: { keys: string[] },
): Promise<string> {
  await page.getByRole("button", { name: "Mode TV" }).click();
  await expect(panel(page).getByRole("img", { name: /Code QR/ })).toBeVisible();
  return `/?room=${code}#link=${keys.at(-1)}`;
}
const start = (page: Page) =>
  page.getByRole("button", { name: /^Démarrer/ }).click();
const resume = (page: Page) =>
  page.getByRole("button", { name: "Reprendre la partie" });

test("a television waits with the match when the phone goes, and says how to go on", async ({
  page: tv,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { heard, code } = await lobby(tv);
  const address = await seatAddress(tv, code, heard);
  const context = await newPhone(browser, baseURL);
  const phone = await context.newPage();
  await phone.goto(address);
  await expect(phone.locator(".ctl-lobby-you")).toContainText("Anna");
  await panel(tv).getByRole("button", { name: /^Télé/ }).click();
  await start(phone);
  await expect(phone.locator(".ctl-who")).toContainText("Anna");
  const menu = tv.locator(".pause-dialog[open]");
  await phone.getByRole("button", { name: "Menu pause" }).tap();
  await expect.poll(() => heard.paused).toBe(true);
  // Neither the television nor one that was just turned on ends that pause.
  await expect(tv.locator(".tv-pause-sign")).toBeVisible();
  await expect(menu).toHaveCount(0);
  await tv.reload();
  await expect(tv.locator(".tv-pause-sign")).toBeVisible();
  await expect(menu).toHaveCount(0);

  // The phone goes: the television is all that is left, and offers to resume.
  await phone.close();
  await expect(menu).toBeVisible();
  await tv.waitForTimeout(2_500);
  expect(heard.resumed).toBe(0);
  await expect(resume(tv)).toBeEnabled();

  // It comes back as the controller it was, and takes the pause over.
  const back = await context.newPage();
  await back.goto("/");
  await resume(back).tap();
  await expect(back.locator(".ctl-who")).toContainText("Anna");
  await expect(menu).toHaveCount(0);
  await expect(tv.locator(".tv-pause-sign")).toBeVisible();
  await resume(back).tap();
  await expect.poll(() => heard.resumed).toBe(1);
  await expect(menu).toHaveCount(0);
  await expect(tv.locator(".tv-pause-sign")).toHaveCount(0);
});

test("whoever quits on the computer comes back to it, although their phone stays", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const { heard, code } = await lobby(page);
  const address = await seatAddress(page, code, heard);
  const context = await newPhone(browser, baseURL);
  const phone = await context.newPage();
  await phone.goto(address);
  await expect(phone.locator(".ctl-lobby-you")).toContainText("Anna");
  await panel(page).getByRole("button", { name: "Fermer" }).click();
  await start(page);
  await expect(page.locator(".player-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.getByRole("button", { name: "Quitter", exact: true }).click();
  await expect(page.locator(".pause-dialog")).toContainText(
    "Vous gardez votre place sur votre autre appareil.",
  );
  await page.getByRole("button", { name: "Quitter la partie" }).click();
  await expect(page.locator(".welcome-play")).toBeVisible();
  // The phone is still in the match, then its battery dies.
  await expect(phone.locator(".ctl-who")).toContainText("Anna");
  await phone.close();
  await resume(page).click();
  await expect(page.locator(".player-card[data-own]")).toContainText("Anna");
  await expect(page.locator(".player-card")).toHaveCount(2);
});

test("a code that did not get through is tried again, not joined as somebody else", async ({
  page,
  browser,
  baseURL,
}) => {
  const { heard, code } = await lobby(page);
  const address = await seatAddress(page, code, heard);
  const context = await newPhone(browser, baseURL);
  const phone = await context.newPage();
  let answers = 0;
  await context.route("**/api/rooms/*/link", async (route) => {
    answers += 1;
    // The first one is lost on the way out, the second on the way back.
    if (answers === 1) return route.abort("internetdisconnected");
    if (answers === 2) {
      await route.fetch();
      return route.abort("connectionreset");
    }
    return route.continue();
  });
  // The page of that room is open already: only what follows the hash changes.
  await phone.goto(`/?room=${code}`);
  await expect(phone.locator("#player-name")).toBeVisible();
  await phone.evaluate((next) => {
    window.location.href = next;
  }, address);
  const again = phone.getByRole("button", { name: "Réessayer" });
  await expect(phone.getByRole("alert")).toContainText("Impossible de joindre");
  await expect(phone.locator("#player-name")).toHaveCount(0);
  expect(new URL(phone.url()).hash).toBe("");
  await again.tap();
  await expect.poll(() => answers).toBe(2);
  await expect(again).toBeEnabled();
  await again.tap();
  await expect(phone.locator(".ctl-lobby-you")).toContainText("Anna");
  await expect(
    panel(page).getByText("2 appareils jouent pour vous."),
  ).toBeVisible();
  await expect(page.locator(".lobby-seat", { hasText: "Anna" })).toHaveCount(1);
});

test("a television back from a power cut shows its room, locked in the meantime", async ({
  page,
  browser,
  baseURL,
}) => {
  const { code } = await lobby(page);
  const context = await browser.newContext({ baseURL, locale: "fr-CH" });
  contexts.push(context);
  await context.addInitScript(light);
  const tv = await context.newPage();
  await tv.goto(`/tv?room=${code}`);
  const show = (screen: Page) =>
    screen.getByRole("button", { name: /^Afficher/ }).click();
  await show(tv);
  await expect(tv.locator(".join-ticket-room")).toContainText(code);
  const lock = page.locator(".room-lock").getByRole("checkbox");
  await lock.check();
  await expect(lock).toBeChecked();
  await tv.close();
  const back = await context.newPage();
  await back.goto(`/tv?room=${code}`);
  await show(back);
  await expect(back.locator(".join-ticket-room")).toContainText(code);

  // Any other television waits for the leader, who may refuse it.
  const stranger = await browser.newContext({ baseURL, locale: "fr-CH" });
  contexts.push(stranger);
  await stranger.addInitScript(light);
  const other = await stranger.newPage();
  await other.goto(`/tv?room=${code}`);
  await show(other);
  const door = other.getByRole("heading", {
    name: "Anna doit accepter cette télé.",
  });
  await expect(door).toBeVisible();
  await page.getByRole("button", { name: "Refuser" }).click();
  await expect(door).toHaveCount(0);
  await expect(
    other.getByRole("heading", { name: "Cette télé n’a pas été acceptée." }),
  ).toBeVisible();
  await expect(other.locator(".tv-lobby")).toHaveCount(0);
  await expect(back.locator(".join-ticket-room")).toContainText(code);
});

test("a pause the room refuses is asked again while the menu is open", async ({
  page: tv,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  await tv.addInitScript(light);
  await tv.goto("/tv");
  await tv.getByRole("button", { name: /Nouvelle partie/ }).click();
  const ticket = tv.locator(".join-ticket-room");
  await expect(ticket).toHaveText(/[A-Z0-9]{6}/);
  const code = ((await ticket.textContent()) ?? "").trim();
  const phone = await (await newPhone(browser, baseURL)).newPage();
  let asked = 0;
  await phone.routeWebSocket(/\/ws\/room\//, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      const text = String(message);
      if (text.includes("RequestPause")) asked += 1;
      if (!text.includes("RequestPause") || asked > 1)
        return server.send(message);
      // The time to decide had just run out, as far as the room can tell.
      const { id } = JSON.parse(text) as { id: string };
      socket.send(JSON.stringify({ type: "reject", id, reason: "stale" }));
    });
  });
  await phone.goto(`/?room=${code}&tv`);
  await phone.locator("input").first().fill("Zoé");
  await phone.locator("input").first().press("Enter");
  await expect(phone.locator(".ctl-lobby-you")).toContainText("Zoé");
  await phone
    .getByRole("button", { name: /^Ajouter un bot à/ })
    .first()
    .tap();
  await expect(phone.getByRole("button", { name: /^Démarrer/ })).toBeEnabled();
  await start(phone);
  await expect(phone.locator(".ctl-who")).toContainText("Zoé");
  await phone.getByRole("button", { name: "Menu pause" }).tap();
  await expect(phone.locator(".pause-note")).toContainText("en pause", {
    timeout: 30_000,
  });
  await expect(tv.locator(".tv-pause-sign")).toBeVisible();
  expect(asked).toBeGreaterThan(1);
});
