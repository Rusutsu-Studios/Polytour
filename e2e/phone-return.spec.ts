import {
  type Browser,
  type BrowserContext,
  expect,
  type Page,
} from "@playwright/test";
import { addBots } from "./lobby.js";
import { test } from "./test.js";

/** Every way a phone loses its match, and finds its own seat again. */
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

/** Anna on a computer against a bot, with Zoé's phone in front of it. */
async function table(
  page: Page,
  browser: Browser,
  baseURL: string | undefined,
  prepare: (phone: Page) => Promise<unknown> = async () => {},
) {
  await page.addInitScript(light);
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Anna");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(".lobby-seat").first()).toBeVisible();
  const code = new URL(page.url()).searchParams.get("room") ?? "";
  const context = await newPhone(browser, baseURL);
  const phone = await context.newPage();
  await prepare(phone);
  // The address behind the code of a television.
  const address = `/?room=${code}&tv`;
  await phone.goto(address);
  await phone.locator("input").first().fill("Zoé");
  await phone.locator("input").first().press("Enter");
  await expect(phone.locator(".ctl-lobby-you")).toContainText("Zoé");
  await addBots(page, 1);
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(phone.locator(".ctl-who")).toContainText("Zoé");
  const token = await tokenOf(phone);
  return { context, phone, address, token };
}

const tokenOf = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(sessionStorage.getItem("polytour-room-v1") ?? "{}") as {
          token?: string;
        }
      ).token,
  );

/** The same person, on the same seat, in front of the same screen. */
async function expectBack(
  phone: Page,
  token: string | undefined,
  host: Page,
  players = 3,
) {
  await expect(phone.locator(".ctl-who")).toContainText("Zoé");
  expect(await tokenOf(phone)).toBe(token);
  await expect(host.locator(".player-card")).toHaveCount(players);
  await expect(
    host.locator(".player-card").filter({ hasText: "Zoé" }),
  ).toHaveCount(1);
  await expect(
    host.locator(".player-card").filter({ hasText: "Zoé" }),
  ).not.toContainText("Hors ligne");
}
const resume = (phone: Page) =>
  phone.getByRole("button", { name: "Reprendre la partie" });

test("a phone that scans the code again finds its seat, its old tab open or closed", async ({
  page,
  browser,
  baseURL,
}) => {
  const { context, phone, address, token } = await table(
    page,
    browser,
    baseURL,
  );
  // The camera opens a second tab in front of the first.
  const second = await context.newPage();
  await second.goto(address);
  await resume(second).tap();
  await expectBack(second, token, page);

  // Typing one's own name is the same wish.
  const third = await context.newPage();
  await third.goto(address);
  await expect(resume(third)).toBeVisible();
  await third.locator("input").first().fill("Zoé");
  await third.locator("input").first().press("Enter");
  await expectBack(third, token, page);

  // The browser closed every tab, and the battery died.
  for (const tab of [phone, second, third]) await tab.close();
  await expect(
    page.locator(".player-card").filter({ hasText: "Zoé" }),
  ).toContainText("Hors ligne");
  const last = await context.newPage();
  await last.goto(address);
  await resume(last).tap();
  await expectBack(last, token, page);

  // Without the code, the first page knows as well.
  await last.close();
  const home = await context.newPage();
  await home.goto("/");
  await resume(home).tap();
  // Still the controller it was, in front of the same screen.
  await expectBack(home, token, page);
});

test("a phone comes back by itself from a dead line, a cut and a reload", async ({
  page,
  browser,
  baseURL,
}) => {
  // Each connection of the phone to the room, and how to break it.
  const lines: { mute: () => void; cut: () => void }[] = [];
  const { phone, token } = await table(page, browser, baseURL, (tab) =>
    tab.routeWebSocket(/\/ws\/room\//, (socket) => {
      const server = socket.connectToServer();
      let mute = false;
      socket.onMessage((message) => {
        if (!mute) server.send(message);
      });
      server.onMessage((message) => {
        if (!mute) socket.send(message);
      });
      lines.push({
        mute: () => {
          mute = true;
        },
        cut: () => {
          void socket.close({ code: 1012 });
          void server.close();
        },
      });
    }),
  );
  const zoe = page.locator(".player-card").filter({ hasText: "Zoé" });
  const answers = async () => {
    const connections = lines.length;
    await phone.evaluate(() => window.dispatchEvent(new Event("online")));
    return connections;
  };
  // Another network: the old line looks open, and says nothing any more.
  lines.at(-1)?.mute();
  const before = await answers();
  await expect.poll(() => lines.length).toBe(before + 1);
  await expectBack(phone, token, page);

  // A line that still works is kept.
  const kept = await answers();
  await phone.waitForTimeout(3_500);
  expect(lines.length).toBe(kept);

  // Cut for good: nobody has to touch the phone.
  lines.at(-1)?.cut();
  await expect.poll(() => lines.length).toBe(kept + 1);
  await expectBack(phone, token, page);
  await phone.reload();
  await expectBack(phone, token, page);

  // Quitting is not final either, and gives the same seat back.
  await phone.getByRole("button", { name: "Salle" }).tap();
  await phone
    .getByRole("button", { name: /Quitter/ })
    .first()
    .tap();
  await phone
    .getByRole("button", { name: /Quitter/ })
    .last()
    .tap();
  await expect(zoe).toContainText("Hors ligne");
  await resume(phone).tap();
  await expectBack(phone, token, page);
});

test("the television pauses as soon as the only phone goes, and goes on when it is back", async ({
  page: tv,
  browser,
  baseURL,
}) => {
  await tv.addInitScript(light);
  await tv.goto("/");
  await tv.getByRole("link", { name: "Mode TV" }).click();
  await tv.getByRole("button", { name: /Nouvelle partie/ }).click();
  const code = tv.locator(".join-ticket-room");
  await expect(code).toHaveText(/^[A-Z0-9]{6}$/);
  const context = await newPhone(browser, baseURL);
  const phone = await context.newPage();
  await phone.goto(`/?room=${await code.textContent()}&tv`);
  await phone.locator("input").first().fill("Zoé");
  await phone.locator("input").first().press("Enter");
  await expect(phone.locator(".ctl-lobby-you")).toContainText("Zoé");
  await phone
    .getByRole("button", { name: /^Ajouter un bot/ })
    .first()
    .tap();
  await phone.getByRole("button", { name: /Démarrer|Lancer la partie/ }).tap();
  await expect(tv.locator(".player-card")).toHaveCount(2);
  await expect(phone.locator(".ctl-who")).toContainText("Zoé");
  const token = await tokenOf(phone);
  const paused = tv.locator(".tv-pause");
  await expect(paused).toHaveCount(0);

  // No minute to wait for: nobody else plays.
  await phone.goto("about:blank");
  await expect(paused).toContainText("Partie en pause", { timeout: 5_000 });
  await expect(paused).toContainText("Il n’y avait plus personne");
  await tv.screenshot({ path: ".local/verification/tv-nobody-left.png" });

  // Back in time, without a tap on anything.
  await phone.goto("/");
  await expectBack(phone, token, tv, 2);
  await expect(paused).toHaveCount(0);
  await expect(phone.locator(".ctl-paused")).toHaveCount(0);
});

test("a match everybody left waits, and one tap on the phone resumes it", async ({
  page,
  browser,
  baseURL,
}) => {
  const { context, phone, address, token } = await table(
    page,
    browser,
    baseURL,
  );
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page.getByRole("button", { name: "Demander une pause" }).click();
  await phone.getByRole("button", { name: /Accepter/ }).tap();
  await expect(page.locator(".pause-note")).toContainText("en pause");
  await page.getByRole("button", { name: "Quitter", exact: true }).click();
  await page.getByRole("button", { name: "Quitter la partie" }).click();
  await expect(page.locator(".welcome-play")).toBeVisible();
  await phone.close();

  // A pause of the room itself ends when somebody is back within a minute (see
  // test/worker-steady-room.test.ts): this one was asked for, and here it says
  // what the room would say later.
  const back = await context.newPage();
  await back.routeWebSocket(/\/ws\/room\//, (socket) => {
    const server = socket.connectToServer();
    server.onMessage((message) =>
      socket.send(
        String(message).replace(
          '"pause":{"kind":"paused",',
          '"pause":{"kind":"paused","unattended":true,',
        ),
      ),
    );
  });
  await back.goto(address);
  await resume(back).tap();
  const paused = back.locator(".ctl-paused");
  await expect(paused).toContainText("Elle vous attendait");
  await expect(back.locator(".pause-dialog[open]")).toHaveCount(0);
  await back.screenshot({ path: ".local/verification/phone-resume.png" });
  await resume(back).tap();
  await expect(paused).toHaveCount(0);
  await expect(back.locator(".ctl-who")).toContainText("Zoé");
  expect(await tokenOf(back)).toBe(token);
  // It plays on: the menu asks for no other pause.
  await back.waitForTimeout(1_500);
  await expect(paused).toHaveCount(0);
});
