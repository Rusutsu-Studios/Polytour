import { expect, type Page } from "@playwright/test";
import { linkUrl } from "../src/client/display.js";
import type { ServerMessage } from "../src/shared/protocol/index.js";
import { test } from "./test.js";

test.use({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });

/** Opens this page's room, whatever its display, with the lightest board. */
const lightBoard = (page: Page) =>
  page.addInitScript(() =>
    localStorage.setItem("polytour.settings.v1", '{"graphics":"potato"}'),
  );

/** The room code, as the television writes it for people who cannot scan. */
const codeOn = async (tv: Page) => {
  const code = tv.locator(".join-ticket-room");
  await expect(code).toHaveText(/^[A-Z0-9]{6}$/);
  return (await code.textContent()) ?? "";
};

async function sitDown(page: Page, code: string, name: string) {
  await page.goto(`/?room=${code}`);
  await page.locator("input").first().fill(name);
  await page.locator("input").first().press("Enter");
  await expect(page.locator(".lobby-seat").first()).toBeVisible();
}

test("a television opens a table and follows the match without a seat", async ({
  page: tv,
  browser,
  baseURL,
}) => {
  await lightBoard(tv);
  await tv.goto("/");
  // The way in from the first page, then only the remote.
  await tv.getByRole("link", { name: "Mode TV" }).click();
  await expect(
    tv.getByRole("button", { name: /Nouvelle partie/ }),
  ).toBeFocused();
  await tv.keyboard.press("ArrowDown");
  await expect(
    tv.getByRole("button", { name: /Afficher une salle/ }),
  ).toBeFocused();
  await tv.keyboard.press("ArrowUp");
  const opened = tv.waitForRequest("**/api/rooms");
  await tv.keyboard.press("Enter");
  // A choice lasts longer there: players look up at the board, then down again.
  expect((await opened).postDataJSON()).toMatchObject({
    screen: true,
    config: { decisionSeconds: 60 },
  });
  const code = await codeOn(tv);
  const table = tv.locator(".tv-seats");
  await expect(table.getByText("Place libre")).toHaveCount(8);

  const context = await browser.newContext({
    baseURL,
    locale: "fr-CH",
    reducedMotion: "reduce",
  });
  const player = await context.newPage();
  await lightBoard(player);
  await sitDown(player, code, "Anna");
  await expect(table.getByText("Anna")).toBeVisible();
  await expect(tv.locator(".tv-news")).toContainText(
    "Il manque encore un joueur",
  );
  await player
    .getByRole("button", { name: /^Ajouter un bot à/ })
    .first()
    .click();
  await expect(tv.locator(".tv-news")).toContainText("Anna lance la partie");
  // Only the leader starts, on their own device.
  await expect(tv.getByRole("button", { name: "Démarrer" })).toHaveCount(0);
  await player
    .getByRole("button", { name: /Démarrer|Lancer la partie/ })
    .click();

  await expect(tv.locator(".player-card")).toHaveCount(2);
  const plate = tv.locator(".tv-turn");
  await expect(plate).toContainText("Anna", { timeout: 60_000 });
  await expect(plate).toContainText("Réponse sur son téléphone ou son PC");
  const roll = player.locator(".roll-button");
  await expect(roll).toBeEnabled({ timeout: 60_000 });
  await expect(tv.locator(".roll-button")).toHaveCount(0);
  await expect(tv.locator(".decision-popup")).toHaveCount(0);
  await expect(tv.getByText(/liste d’attente|spectateur/i)).toHaveCount(0);

  // Anna's computer does not wait for the television, which shows the whole wheel
  // and may still hold its answer: the remote works on the page once it is gone.
  await expect(tv.locator(".start-order-dialog[open]")).toHaveCount(0);
  // The way in stays one press away, for a phone or somebody who arrives late.
  await tv.keyboard.press("ArrowDown");
  await expect(tv.getByRole("button", { name: "Rejoindre" })).toBeFocused();
  await tv.keyboard.press("Enter");
  await expect(tv.locator(".join-ticket-room")).toHaveText(code);
  await tv.keyboard.press("Enter");
  await expect(tv.locator(".join-ticket-room")).toHaveCount(0);

  await context.close();
});

test("a computer in TV display answers again when the phone goes", async ({
  page: tv,
  browser,
  baseURL,
}) => {
  // What the television hears: the address behind its QR code, and how many
  // devices play Anna's place.
  let link = "";
  let devices = 1;
  tv.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if (typeof payload !== "string" || !payload.startsWith("{")) return;
      const message = JSON.parse(payload) as ServerMessage;
      if (message.type === "link")
        link = linkUrl(
          "",
          /room\/(\w+)/.exec(socket.url())?.[1] ?? "",
          message.key,
        );
      if (message.type === "lobby")
        devices = message.lobby.seats[0].devices ?? 1;
    }),
  );
  await lightBoard(tv);
  await tv.goto("/");
  await tv.locator("#player-name").fill("Anna");
  await tv.locator("#player-name").press("Enter");
  await expect(tv.locator(".lobby-seat").first()).toBeVisible();
  await tv
    .getByRole("button", { name: /^Ajouter un bot à/ })
    .first()
    .click();
  await expect(tv.locator(".lobby-seat.bot")).toHaveCount(1);
  await tv.evaluate(() => sessionStorage.setItem("polytour.display", "tv"));
  await tv.reload();
  const start = tv.getByRole("button", { name: "Démarrer" });
  await expect(start).toBeEnabled();

  // The phone comes in with the link of its QR code.
  await tv.getByRole("button", { name: "Mode TV" }).click();
  await expect.poll(() => link).not.toBe("");
  const context = await browser.newContext({ baseURL, locale: "fr-CH" });
  const phone = await context.newPage();
  await lightBoard(phone);
  await phone.goto(link);
  await expect(tv.getByText("Votre appareil est connecté.")).toBeVisible();
  await tv.keyboard.press("Escape");
  // The television leaves the room to the leader's phone, then takes it back.
  await expect(start).toHaveCount(0);
  await phone.goto("about:blank");
  await expect(start).toBeVisible();
  await start.click();

  const roll = tv.locator(".roll-button");
  const plate = tv.locator(".tv-turn");
  await expect(roll).toBeEnabled({ timeout: 60_000 });
  await phone.goto("/");
  await expect(plate).toContainText("Réponse sur son téléphone");
  await expect(roll).toHaveCount(0);
  await phone.goto("about:blank");
  await expect(roll).toBeEnabled();

  // A choice begun on the television is finished there.
  await tv.keyboard.press("ArrowDown");
  await expect(roll).toBeFocused();
  await phone.goto("/");
  await expect(phone.locator("main")).toBeVisible();
  await expect.poll(() => devices).toBe(2);
  await expect(roll).toBeFocused();
  await tv.keyboard.press("Enter");
  await expect(roll).toHaveCount(0);

  await context.close();
});
