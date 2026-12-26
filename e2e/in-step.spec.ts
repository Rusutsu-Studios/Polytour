import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
} from "@playwright/test";
import type { ServerMessage } from "../src/shared/protocol/index.js";
import { test } from "./test.js";

/** A television and two phones around it, which hear each other. */
const TELEVISION: BrowserContextOptions = {
  viewport: { width: 1280, height: 720 },
  locale: "fr-CH",
};
const PHONE: BrowserContextOptions = {
  viewport: { width: 393, height: 852 },
  screen: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
  locale: "fr-CH",
};

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
});

/** What each page says to the room, besides its answers. */
const said = new Map<Page, string[]>();
const steps = (page: Page) => said.get(page) ?? [];

async function device(
  browser: Browser,
  baseURL: string | undefined,
  options: BrowserContextOptions,
  /** What the room sends, as this page is to receive it. */
  receive?: (message: ServerMessage) => ServerMessage,
) {
  const context = await browser.newContext({ ...options, baseURL });
  contexts.push(context);
  await context.addInitScript(() => {
    localStorage.setItem(
      "polytour.settings.v1",
      JSON.stringify({ version: 1, locale: "fr", graphics: "potato" }),
    );
    // When each of these first stood on the page, by the clock they all share.
    const seen: Record<string, number> = {};
    Object.assign(window, { seen });
    const look = () => {
      for (const selector of [
        ".start-order-dialog[open]",
        '.start-order-dialog[data-revealed="true"]',
        '.ctl-story[data-event="GameCreated"][data-revealed="true"]',
      ])
        if (!seen[selector] && document.querySelector(selector))
          seen[selector] = Date.now();
    };
    new MutationObserver(look).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
    });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  const messages: string[] = [];
  said.set(page, messages);
  page.on("websocket", (socket) =>
    socket.on("framesent", ({ payload }) => {
      const type = /^\{"type":"(step|shown|skip)"/.exec(String(payload))?.[1];
      if (type) messages.push(type);
    }),
  );
  if (receive)
    await page.routeWebSocket("**/ws/room/**", (socket) => {
      const room = socket.connectToServer();
      room.onMessage((message) =>
        socket.send(
          String(message).startsWith("{")
            ? JSON.stringify(
                receive(JSON.parse(String(message)) as ServerMessage),
              )
            : message,
        ),
      );
    });
  return page;
}
const seen = (page: Page, selector: string) =>
  page.evaluate(
    (name) =>
      (window as unknown as { seen: Record<string, number> }).seen[name] ?? 0,
    selector,
  );

/** The television opens a table, and two phones join it as controllers. */
async function table(
  browser: Browser,
  baseURL: string | undefined,
  {
    receive,
    board,
  }: {
    receive?: (message: ServerMessage) => ServerMessage;
    /** The board of the television loads no sooner than this. */
    board?: Promise<void>;
  } = {},
) {
  const tv = await device(browser, baseURL, TELEVISION, receive);
  if (board)
    await tv.route(/\/(MatchView|BoardScene)\b/, async (route) => {
      await board;
      await route.continue();
    });
  await tv.goto("/tv");
  await tv.getByRole("button", { name: /Nouvelle partie/ }).click();
  const ticket = tv.locator(".join-ticket-room");
  await expect(ticket).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await ticket.textContent()) ?? "";
  const phones: Page[] = [];
  for (const name of ["Anna", "Ben"]) {
    const phone = await device(browser, baseURL, PHONE, receive);
    await phone.goto(`/?room=${code}&tv`);
    await phone.locator("input").first().fill(name);
    await phone.locator("input").first().press("Enter");
    await expect(phone.locator(".ctl-lobby")).toBeVisible();
    phones.push(phone);
  }
  await expect(tv.locator(".tv-seats")).toContainText("Ben");
  const [anna, ben] = phones;
  return { tv, anna, ben };
}
const start = (page: Page) =>
  page.getByRole("button", { name: /Démarrer/ }).click();

const WHEEL = ".start-order-dialog[open]";
const WHEEL_STOPPED = '.start-order-dialog[data-revealed="true"]';
const NAMED = '.ctl-story[data-event="GameCreated"][data-revealed="true"]';

test("no phone names the first player before a slow television has turned its wheel", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  let load = () => {};
  const board = new Promise<void>((resolve) => {
    load = resolve;
  });
  const { tv, anna, ben } = await table(browser, baseURL, { board });
  await start(anna);
  const story = anna.locator('.ctl-story[data-event="GameCreated"]');
  await expect(story).toBeVisible();
  const startedAt = Date.now();
  await tv.waitForTimeout(3_000);
  expect(await seen(tv, WHEEL)).toBe(0);
  for (const phone of [anna, ben]) {
    expect(await seen(phone, NAMED)).toBe(0);
    await expect(phone.locator(".ctl-who")).toContainText("La partie commence");
  }
  load();

  await expect(tv.locator(WHEEL_STOPPED)).toBeVisible({ timeout: 20_000 });
  const opened = await seen(tv, WHEEL);
  const stopped = await seen(tv, WHEEL_STOPPED);
  expect(opened - startedAt).toBeGreaterThan(2_900);
  // The whole wheel, however late: it opens, then turns for two seconds.
  expect(stopped - opened).toBeGreaterThan(2_000);
  for (const phone of [anna, ben]) {
    await expect.poll(() => seen(phone, NAMED)).toBeGreaterThan(0);
    const named = await seen(phone, NAMED);
    expect(named).toBeGreaterThanOrEqual(stopped);
    expect(named - stopped).toBeLessThan(1_000);
  }
  // Then it stays long enough to be read.
  await expect(tv.locator(WHEEL)).toBeHidden();
  expect(Date.now() - stopped).toBeGreaterThan(1_800);
  // One message each to say who they are, and one for the wheel.
  expect(steps(tv)).toEqual(["step", "shown"]);
  expect(steps(anna)).toEqual(["step"]);
});
