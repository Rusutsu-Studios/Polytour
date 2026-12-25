import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
} from "@playwright/test";
import { test } from "./test.js";

/** One table, and every way to sit at it at the same time. */
const COMPUTER: BrowserContextOptions = {
  viewport: { width: 1280, height: 720 },
  locale: "fr-CH",
  reducedMotion: "reduce",
};
const PHONE: BrowserContextOptions = {
  viewport: { width: 393, height: 852 },
  screen: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
  locale: "fr-CH",
  reducedMotion: "reduce",
};

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
});

async function device(
  browser: Browser,
  baseURL: string | undefined,
  options: BrowserContextOptions,
) {
  const context = await browser.newContext({ ...options, baseURL });
  contexts.push(context);
  await context.addInitScript(() =>
    localStorage.setItem(
      "polytour.settings.v1",
      JSON.stringify({ version: 1, locale: "fr", graphics: "potato" }),
    ),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  return page;
}

async function join(page: Page, path: string, name: string) {
  await page.goto(path);
  await page.locator("input").first().fill(name);
  await page.locator("input").first().press("Enter");
}

const ROLL = /^Lancer/;
/** The answers that end a question at once, whatever it is about. */
const PASS = /^(Passer(?! en )|Continuer|Rester|Ne pas|Non merci|Refuser)/;

/**
 * Plays one turn from this device, doubles included, until the television says
 * that somebody else plays.
 */
async function takeTurn(page: Page, name: string, tv: Page) {
  // On the island the choice comes first, and the button that confirms it last.
  const roll = page.getByRole("button", { name: ROLL }).last();
  await expect(roll).toBeEnabled({ timeout: 150_000 });
  await roll.click();
  const pass = page.getByRole("button", { name: PASS });
  await expect(async () => {
    for (const button of [roll, pass])
      if (
        await button
          .first()
          .isEnabled({ timeout: 100 })
          .catch(() => false)
      )
        await button
          .first()
          .click({ timeout: 1_000 })
          .catch(() => {});
    await expect(tv.locator(".tv-turn")).not.toContainText(name, {
      timeout: 400,
    });
  }).toPass({ timeout: 90_000 });
}

test("a television, a controller, a computer with its phone, a remote friend and a bot share one match", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(360_000);
  // The television opens the table.
  const tv = await device(browser, baseURL, COMPUTER);
  await tv.goto("/tv");
  await tv.getByRole("button", { name: /Nouvelle partie/ }).click();
  const ticket = tv.locator(".join-ticket-room");
  await expect(ticket).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await ticket.textContent()) ?? "";

  // Anna scans it from the sofa: her phone is a controller, and she leads.
  const anna = await device(browser, baseURL, PHONE);
  await join(anna, `/?room=${code}&tv`, "Anna");
  await expect(anna.locator(".ctl-lobby")).toBeVisible();

  // Ben types the code on his computer, and keeps the whole board.
  const ben = await device(browser, baseURL, COMPUTER);
  await join(ben, `/?room=${code}`, "Ben");
  await expect(ben.locator(".lobby-seat.filled")).toHaveCount(2);

  // Chloé is far away with the invitation on her phone: no television there.
  const chloe = await device(browser, baseURL, PHONE);
  await join(chloe, `/?room=${code}`, "Chloé");
  await expect(chloe.locator(".lobby-seat.filled")).toHaveCount(3);
  await expect(chloe.locator(".ctl-lobby")).toHaveCount(0);

  await expect(tv.locator(".tv-seats")).toContainText("Chloé");
  await anna.getByRole("button", { name: /bot/i }).first().click();
  await expect(ben.locator(".lobby-seat.filled")).toHaveCount(4);
  await anna.getByRole("button", { name: /Démarrer/ }).click();
  await expect(tv.locator(".player-card")).toHaveCount(4);
  await expect(ben.locator(".player-card")).toHaveCount(4);
  await expect(chloe.locator(".player-card")).toHaveCount(4);
  await expect(anna.locator(".ctl-who")).toContainText("Anna");

  // Ben plugs his computer into another television and answers with his phone.
  await ben.getByRole("button", { name: "Mode TV" }).click();
  const panel = ben.getByRole("dialog", { name: "Mode TV" });
  await ben.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          document.documentElement.dataset.copied = text;
        },
      },
    });
  });
  await panel.getByRole("button", { name: "Copier le lien" }).click();
  const link = (await ben.locator("html").getAttribute("data-copied")) ?? "";
  const benPhone = await device(browser, baseURL, PHONE);
  await benPhone.goto(link);
  await expect(benPhone.locator(".ctl-who")).toContainText("Ben");
  await panel.getByRole("button", { name: /^Télé/ }).click();
  await expect(ben.locator(".tv-turn")).toBeVisible();

  // Everyone plays a turn from what they hold, in the order the room drew.
  const played: string[] = [];
  const turn = async (name: string, page: Page) => {
    await takeTurn(page, name, tv);
    played.push(name);
  };
  await Promise.all([
    turn("Anna", anna),
    turn("Ben", benPhone),
    turn("Chloé", chloe),
  ]);
  expect(played.sort()).toEqual(["Anna", "Ben", "Chloé"]);
  // No television offered anybody's choice while their devices were there.
  await expect(tv.getByRole("button", { name: ROLL })).toHaveCount(0);

  // Ben's battery dies: his computer, still on the television, takes over.
  await benPhone.close();
  await Promise.all([
    takeTurn(ben, "Ben", tv),
    takeTurn(anna, "Anna", tv),
    takeTurn(chloe, "Chloé", tv),
  ]);

  // Whatever they look at, they all saw the same match.
  const amounts = async (page: Page) =>
    page.locator(".player-card").evaluateAll((cards) =>
      cards
        .map((card) => ({
          name: /Anna|Ben|Chloé/.exec(card.textContent ?? "")?.[0],
          money: card.querySelector(".player-money")?.textContent ?? "",
        }))
        .flatMap(({ name, money }) =>
          name ? [`${name} ${money.replace(/\s/g, "")}`] : [],
        )
        .sort(),
    );
  // A phone has room for three digits of the others' money: 890 500 is 891 k.
  const onPhone = (all: readonly string[], own: string) =>
    all.map((entry) => {
      const [name = "", money = ""] = entry.split(" ");
      const value = Number(money);
      if (name === own || Math.abs(value) < 1000) return entry;
      const millions = Math.abs(value) >= 999_500;
      const digits = (value / (millions ? 1_000_000 : 1000)).toPrecision(3);
      return `${name} ${String(Number(digits)).replace(".", ",")}${millions ? "M" : "k"}`;
    });
  await expect
    .poll(async () => {
      const [first, second, third] = await Promise.all(
        [tv, ben, chloe].map(amounts),
      );
      return (
        first.length === 3 &&
        JSON.stringify(first) === JSON.stringify(second) &&
        JSON.stringify(onPhone(first, "Chloé")) === JSON.stringify(third)
      );
    })
    .toBe(true);
});
