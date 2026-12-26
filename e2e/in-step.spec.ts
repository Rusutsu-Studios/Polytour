import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
} from "@playwright/test";
import type { GameEvent, Seat } from "../src/shared/engine/index.js";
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

/** Whoever starts throws the dice. Returns the phone they hold. */
async function firstRoll(phones: readonly Page[]): Promise<Page> {
  const rolls = phones.map((page) =>
    page.getByRole("button", { name: /^Lancer/ }),
  );
  let starter = -1;
  await expect
    .poll(
      async () => {
        const mine = await Promise.all(rolls.map((roll) => roll.isVisible()));
        starter = mine.indexOf(true);
        return starter;
      },
      { timeout: 40_000 },
    )
    .toBeGreaterThanOrEqual(0);
  await rolls[starter].click();
  return phones[starter];
}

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

/**
 * Something to read for whoever has just rolled, after their walk. It takes the
 * number of another event of the same roll, so the room and the pages still
 * count alike.
 */
const reading =
  (news: (seat: Seat) => GameEvent) =>
  (message: ServerMessage): ServerMessage => {
    if (message.type !== "events") return message;
    const events = [...message.events];
    const roll = events.find((event) => event.type === "DiceRolled");
    const phase = events.findIndex(
      (event) => event.type === "TurnPhaseChanged" && event.phase === "resolve",
    );
    const asked = events.findLastIndex(
      (event) => event.type === "DecisionOpened",
    );
    if (!roll || phase < 0 || asked < 0) return message;
    events.splice(asked, 0, news(roll.seat));
    events.splice(phase, 1);
    return { ...message, events };
  };
const drawACard = reading((seat) => ({
  type: "CardDrawn",
  seat,
  card: "Escape",
  kept: false,
}));
const payTaxes = reading((seat) => ({
  type: "MoneyTransferred",
  from: seat,
  to: null,
  amount: 50_000,
  reason: "Tax",
}));

test("a card passed on from a phone closes everywhere and opens the choice", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const { tv, anna, ben } = await table(browser, baseURL, {
    receive: drawACard,
  });
  await start(anna);
  await expect(tv.locator(".player-card")).toHaveCount(2);
  const roller = await firstRoll([anna, ben]);
  const other = roller === anna ? ben : anna;

  // The card stands on the television and on both phones.
  const card = tv.locator('.chance-dialog[open][data-moment="card"]');
  const title = "Carte d’évasion";
  const told = (page: Page) =>
    page.locator('.ctl-story[data-event="CardDrawn"]', { hasText: title });
  await expect(told(other)).toBeVisible({ timeout: 40_000 });
  await expect(told(roller)).toBeVisible();
  await expect(card).toBeVisible();
  // Whoever plays may pass on, not only the one it is about.
  const skip = other.getByRole("button", {
    name: "Passer pour toute la table",
  });
  const box = await skip.boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(44);
  // Under the thumb: in the lower part of the phone, whole.
  expect(box?.y).toBeGreaterThan(852 / 2);
  // Sideways too, what the card does is read above the button.
  await other.setViewportSize({ width: 740, height: 340 });
  const words = await other.locator(".ctl-story > p").boundingBox();
  const low = await skip.boundingBox();
  if (!words || !low) throw new Error("Nothing to read");
  expect(words.y + words.height).toBeLessThanOrEqual(low.y);
  await other.setViewportSize({ width: 393, height: 852 });
  await expect(skip).toBeEnabled();
  const sent = steps(other).length;
  const passedAt = Date.now();
  await skip.tap();
  await expect(card).toBeHidden({ timeout: 2_000 });
  await expect(told(roller)).toBeHidden({ timeout: 2_000 });
  await expect(told(other)).toBeHidden({ timeout: 2_000 });
  // Whoever has to answer can, long before the eight seconds of the card.
  await expect
    .poll(async () => {
      const turns = await Promise.all(
        [roller, other].map((page) => page.locator(".ctl[data-turn]").count()),
      );
      return turns[0] + turns[1];
    })
    .toBe(1);
  expect(Date.now() - passedAt).toBeLessThan(4_000);
  expect(steps(other).slice(sent)).toEqual(["skip"]);
});

const cannotPay = reading((seat) => ({
  type: "PurchaseUnaffordable",
  seat,
  tile: 5,
  purchase: "buy",
  price: 9_000_000,
}));

test("no late tap on the button that goes answers in its place", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000);
  const { anna, ben } = await table(browser, baseURL, { receive: cannotPay });
  for (const phone of [anna, ben]) {
    // What the page does at the very moment the button goes.
    await phone.evaluate(() => {
      let there = false;
      const gone: boolean[] = [];
      Object.assign(window, { gone });
      new MutationObserver(() => {
        const now = document.querySelector(".ctl-skip") !== null;
        if (there && !now)
          gone.push(document.querySelector(".ctl[data-lifting]") !== null);
        there = now;
      }).observe(document, { subtree: true, childList: true });
    });
  }
  await start(anna);
  const roller = await firstRoll([anna, ben]);
  const skip = roller.locator(".ctl-skip");
  await expect(skip).toBeVisible({ timeout: 40_000 });
  // Nobody skips: the four seconds run out under the thumb.
  await expect(skip).toBeHidden({ timeout: 10_000 });
  expect(
    await roller.evaluate(
      () => (window as unknown as { gone: boolean[] }).gone,
    ),
  ).toEqual([true]);
  // Then the phone answers again.
  await expect(roller.locator(".ctl[data-lifting]")).toHaveCount(0);
});

test("a computer that shows the table says so once a place there is its own", async ({
  browser,
  baseURL,
}) => {
  const host = await device(browser, baseURL, TELEVISION);
  await host.goto("/");
  await host.getByLabel("Votre nom de joueur").fill("Anna");
  await host
    .getByRole("button", { name: /^Jouer/ })
    .first()
    .click();
  await host.getByLabel(/Verrouiller la salle/).check();
  const code = await host.locator(".room-code-block strong").innerText();
  const visitor = await device(browser, baseURL, TELEVISION);
  await visitor.goto(`/?room=${code}`);
  await visitor.getByLabel("Votre nom de joueur").fill("Cora");
  await visitor.getByRole("button", { name: /^Rejoindre/ }).click();
  const admit = host.getByRole("button", { name: "Accepter Cora" });
  await expect(admit).toBeVisible();
  await visitor.getByRole("button", { name: "Mode TV" }).click();
  await visitor.locator(".screen-choice", { hasText: "Télé" }).last().click();
  await expect(visitor.locator(".tv-seats")).toBeVisible();
  // The room would refuse it from somebody who only waits, and never hear it
  // again.
  expect(steps(visitor)).toEqual([]);
  await admit.click();
  await expect.poll(() => steps(visitor)).toEqual(["step"]);
});

for (const { what, receive, read, key } of [
  {
    what: "OK, a card",
    receive: drawACard,
    read: '.chance-dialog[open][data-moment="card"]',
    key: { key: "Enter", keyCode: 13 },
  },
  {
    // A note beside a medallion never takes the focus.
    what: "OK, a note",
    receive: payTaxes,
    read: '.event-note[data-moment="tax"]:not([data-leaving])',
    key: { key: "Enter", keyCode: 13 },
  },
  {
    what: "Back, a card",
    receive: drawACard,
    read: '.chance-dialog[open][data-moment="card"]',
    key: { key: "Unidentified", keyCode: 461 },
  },
])
  test(`the remote passes on for the phones: ${what}`, async ({
    browser,
    baseURL,
  }) => {
    test.setTimeout(150_000);
    const { tv, anna, ben } = await table(browser, baseURL, { receive });
    const press = () =>
      key.key === "Enter"
        ? tv.keyboard.press("Enter")
        : tv.evaluate((init) => {
            document.body.dispatchEvent(
              new KeyboardEvent("keydown", { ...init, bubbles: true }),
            );
          }, key);
    await start(anna);
    await firstRoll([anna, ben]);
    const told = (page: Page) =>
      page.locator(
        '.ctl-story:is([data-event="CardDrawn"], [data-event="MoneyTransferred"])',
      );
    await expect(tv.locator(read)).toBeVisible({ timeout: 40_000 });
    for (const phone of [anna, ben]) await expect(told(phone)).toBeVisible();
    await tv.waitForTimeout(800);
    await press();
    await expect(tv.locator(read)).toBeHidden({ timeout: 2_000 });
    for (const phone of [anna, ben])
      await expect(told(phone)).toBeHidden({ timeout: 2_000 });
    expect(steps(tv).at(-1)).toBe("skip");
  });
