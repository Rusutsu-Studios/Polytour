import {
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  expect,
  type Page,
} from "@playwright/test";
import { test } from "./test.js";

/** A room that is filmed: its code shows only while a hand asks for it. */
const COMPUTER: BrowserContextOptions = {
  viewport: { width: 1280, height: 720 },
  locale: "fr-CH",
  reducedMotion: "reduce",
};
const PHONE: BrowserContextOptions = {
  ...COMPUTER,
  viewport: { width: 393, height: 852 },
  screen: { width: 393, height: 852 },
  hasTouch: true,
  isMobile: true,
};
const HOLD = /^(Maintenir pour voir|Gardez appuyé|Relâchez pour cacher)$/;

const contexts: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
});

async function device(
  browser: Browser,
  baseURL: string | undefined,
  options: BrowserContextOptions,
  streamer = false,
) {
  const context = await browser.newContext({ ...options, baseURL });
  contexts.push(context);
  await context.addInitScript((filmed) => {
    localStorage.setItem(
      "polytour.settings.v1",
      JSON.stringify({ version: 1, locale: "fr", graphics: "potato" }),
    );
    if (filmed) localStorage.setItem("polytour.streamer", "true");
  }, streamer);
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  return page;
}
async function sitDown(page: Page, path: string, name: string) {
  await page.goto(path);
  await page.locator("input").first().fill(name);
  await page.locator("input").first().press("Enter");
}
const accept = (page: Page) => page.getByRole("button", { name: "Accepter" });

test("a filmed computer shows its code only while a button is held, and lets in each newcomer", async ({
  browser,
  baseURL,
}) => {
  const host = await device(browser, baseURL, COMPUTER, true);
  await sitDown(host, "/", "Anna");
  await expect(
    host.getByRole("checkbox", { name: /Verrouiller la salle/ }),
  ).toBeChecked();
  const written = host.locator(".room-code-block .room-code-text");
  await expect(written).toContainText("Code masqué");
  const eye = host
    .locator(".room-code-block")
    .getByRole("button", { name: HOLD });
  await eye.hover();
  await host.mouse.down();
  await expect(written).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await written.textContent()) ?? "";
  // The hand may slide off the button: letting go anywhere hides the code.
  await host.mouse.move(20, 700);
  await host.mouse.up();
  await expect(written).toContainText("Code masqué");
  await expect(host.locator("body")).not.toContainText(code);

  // The code of a phone works the same, with the keyboard too.
  await host.getByRole("button", { name: "Mode TV" }).click();
  const panel = host.getByRole("dialog", { name: "Mode TV" });
  const square = panel.getByRole("img", { name: /Code QR/ });
  const hold = panel.locator(".devices-link").getByRole("button", {
    name: HOLD,
  });
  await expect(hold).toBeVisible();
  await expect(square).toHaveCount(0);
  await hold.focus();
  await host.keyboard.down("Space");
  await expect(square).toBeVisible();
  await host.keyboard.up("Space");
  await expect(square).toHaveCount(0);
  await host.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  const guest = await device(browser, baseURL, PHONE);
  await sitDown(guest, `/?room=${code}`, "Nino");
  await expect(
    guest.getByText("Anna doit accepter votre entrée."),
  ).toBeVisible();
  await expect(host.locator(".lobby-seat.filled")).toHaveCount(1);
  await accept(host).click();
  await expect(host.locator(".lobby-seat.filled")).toHaveCount(2);
  await expect(guest.locator(".lobby-seat.filled")).toHaveCount(2);
});

test("a filmed leader hides the code on the screens of their friends too", async ({
  browser,
  baseURL,
}) => {
  const host = await device(browser, baseURL, COMPUTER);
  await sitDown(host, "/", "Anna");
  const written = host.locator(".room-code-block .room-code-text");
  await expect(written).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await written.textContent()) ?? "";
  const guest = await device(browser, baseURL, COMPUTER);
  await sitDown(guest, `/?room=${code}`, "Nino");
  const seen = guest.locator(".room-code-block .room-code-text");
  await expect(seen).toHaveText(code);

  const settings = async (page: Page) => {
    await page.locator(".personal-settings-trigger").click();
    return page.locator(".pause-dialog").getByRole("button", {
      name: "Streamer",
      exact: true,
    });
  };
  const hosts = await settings(host);
  await hosts.click();
  await expect(seen).toContainText("Code masqué");
  await expect(guest.locator("body")).not.toContainText(code);
  await expect(guest).not.toHaveURL(new RegExp(code));
  // Their own hand still shows it, and only the leader ends it.
  await guest
    .locator(".room-code-block")
    .getByRole("button", { name: HOLD })
    .hover();
  await guest.mouse.down();
  await expect(seen).toHaveText(code);
  await guest.mouse.up();
  await expect(seen).toContainText("Code masqué");
  const guests = await settings(guest);
  await expect(guests).toHaveAttribute("aria-pressed", "true");
  await expect(guests).toHaveAttribute("aria-disabled", "true");
  // Never on the screen of somebody who comes back, not even for a moment.
  await guest.addInitScript((secret) => {
    new MutationObserver(() => {
      if (document.body?.textContent?.includes(secret))
        document.documentElement.dataset.leaked = "true";
    }).observe(document, { subtree: true, childList: true });
  }, code);
  await guest.reload();
  await expect(guest.locator(".lobby-seat.filled")).toHaveCount(2);
  await expect(seen).toContainText("Code masqué");
  await expect(guest.locator("html")).not.toHaveAttribute("data-leaked");

  await hosts.click();
  await expect(hosts).toHaveAttribute("aria-pressed", "false");
  await expect(seen).toHaveText(code);
  // It was the room's choice, not theirs.
  expect(
    await guest.evaluate(() => localStorage.getItem("polytour.streamer")),
  ).toBeNull();
});

test("a filmed television shows its code while a button is held, and another one waits at the door", async ({
  browser,
  baseURL,
}) => {
  const tv = await device(browser, baseURL, COMPUTER, true);
  await tv.goto("/tv");
  await tv.getByRole("button", { name: /Nouvelle partie/ }).click();
  const written = tv.locator(".join-ticket-room");
  const square = tv.getByRole("img", { name: /^Code à scanner/ });
  const hold = tv.getByRole("button", { name: HOLD });
  await expect(hold).toBeVisible();
  await expect(square).toHaveCount(0);
  // The OK button of a remote is an Enter key that stays down.
  await hold.focus();
  await tv.keyboard.down("Enter");
  await expect(square).toBeVisible();
  await expect(written).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await written.textContent()) ?? "";
  await tv.keyboard.up("Enter");
  await expect(square).toHaveCount(0);
  await expect(tv.locator("body")).not.toContainText(code);

  // Nobody can accept the first person: they come in, and lead the room.
  const leader = await device(browser, baseURL, PHONE);
  await sitDown(leader, `/?room=${code}&tv`, "Anna");
  await expect(leader.locator(".ctl-lobby-you")).toContainText("Anna");
  await expect(tv.locator(".tv-seats")).toContainText("Anna");

  const other = await device(browser, baseURL, COMPUTER);
  await other.goto(`/tv?room=${code}`);
  await other.getByRole("button", { name: "Afficher" }).click();
  await expect(
    other.getByRole("heading", { name: "Anna doit accepter cette télé." }),
  ).toBeVisible();
  await expect(other.locator("body")).not.toContainText("Rejoignez la table");
  await accept(leader).tap();
  await expect(other.locator(".tv-seats")).toContainText("Anna");
});

test("whoever leads from the television lets people in with the remote", async ({
  browser,
  baseURL,
}) => {
  const tv = await device(browser, baseURL, COMPUTER, true);
  await sitDown(tv, "/", "Anna");
  await expect(tv.locator(".lobby-seat").first()).toBeVisible();
  const eye = tv.locator(".room-code-block").getByRole("button", {
    name: HOLD,
  });
  await eye.focus();
  await tv.keyboard.down("Enter");
  const written = tv.locator(".room-code-block .room-code-text");
  await expect(written).toHaveText(/^[A-Z0-9]{6}$/);
  const code = (await written.textContent()) ?? "";
  await tv.keyboard.up("Enter");
  await tv.getByRole("button", { name: "Mode TV" }).click();
  await tv
    .getByRole("dialog", { name: "Mode TV" })
    .getByRole("button", { name: /^Télé/ })
    .click();
  await expect(tv.locator(".tv-lobby")).toBeVisible();

  const guest = await device(browser, baseURL, PHONE);
  await sitDown(guest, `/?room=${code}`, "Nino");
  await expect(tv.getByText("Nino demande à entrer.")).toBeVisible();
  await accept(tv).focus();
  await tv.keyboard.press("Enter");
  await expect(tv.locator(".tv-seats")).toContainText("Nino");
  await expect(guest.locator(".lobby-seat.filled")).toHaveCount(2);
});
