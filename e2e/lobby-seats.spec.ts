import { expect, type Page } from "@playwright/test";
import { ofName } from "../src/client/i18n.js";
import { LOCALE_LIST } from "../src/client/locales.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { onLowGraphics } from "./graphics.js";
import { chooseLanguage } from "./language.js";
import { addBots, seatName } from "./lobby.js";
import { expectAtRest } from "./rest.js";
import { test } from "./test.js";

test.use({ lowGraphics: true });

/** Where each place stands on screen; nothing may move when one changes. */
const places = (page: Page) =>
  page
    .locator(".lobby-seat")
    .evaluateAll((cards) =>
      cards.map((card) =>
        (({ x, y, width, height }) =>
          [x, y, width, height].map(Math.round).join(" "))(
          card.getBoundingClientRect(),
        ),
      ),
    );

test("Play opens eight places with only their creator, and any of them takes a bot", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Alice");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  const cards = page.locator(".lobby-seat");
  const start = page.getByRole("button", { name: "Démarrer la partie" });
  await expect(cards).toHaveCount(8);
  await expect(cards.first()).toContainText("Alice");
  await expect(page.locator(".lobby-seat.filled")).toHaveCount(1);
  for (let place = 2; place <= 8; place++) {
    const card = cards.nth(place - 1);
    await expect(card).toContainText("Place libre");
    for (const name of [
      `Ajouter un bot à la place ${place}`,
      `Ajouter un joueur sur ce PC à la place ${place}`,
    ])
      await expect(
        card.getByRole("button", { name, exact: true }),
      ).toBeEnabled();
  }

  // One player is not enough, and the lobby says what to do about it.
  await expect(start).toBeDisabled();
  await expect(page.locator(".lobby-count")).toHaveText(
    "Il faut au moins 2 joueurs : ajoutez un bot ou invitez un ami.",
  );
  await start.focus();
  await expect(page.locator("#disabled-action-hint")).toContainText(
    "il faut au moins 2 joueurs",
  );

  // The last place takes the bot itself; no other card changes or moves.
  await expectAtRest(cards);
  const before = await places(page);
  await page
    .getByRole("button", { name: "Ajouter un bot à la place 8" })
    .press("Enter");
  await expect(cards.last()).toHaveClass(/\bbot\b/);
  await expect(page.locator(".lobby-seat.filled")).toHaveCount(2);
  await expect.poll(() => places(page)).toEqual(before);
  await expect(start).toBeEnabled();
  await expect(page.locator(".lobby-count")).toContainText(
    "Partie à 2 joueurs",
  );
  // The keyboard stays on that card, both ways.
  await expect(cards.last().locator(".seat-bot-difficulty")).toBeFocused();
  await cards
    .last()
    .getByRole("button", { name: /^Retirer le bot/ })
    .press("Enter");
  const addLast = page.getByRole("button", {
    name: "Ajouter un bot à la place 8",
  });
  await expect(addLast).toBeFocused();
  await expect(start).toBeDisabled();
  await expect.poll(() => places(page)).toEqual(before);

  // A friend beside them is named inside the card they chose.
  const local = page.getByRole("button", {
    name: "Ajouter un joueur sur ce PC à la place 6",
  });
  await local.press("Enter");
  const name = cards.nth(5).getByLabel("Joueur sur ce PC");
  await expect(name).toBeFocused();
  await expect.poll(() => places(page)).toEqual(before);
  await name.press("Escape");
  await expect(local).toBeFocused();
  await local.press("Enter");
  await name.fill("Bea");
  await name.press("Enter");
  await expect(cards.nth(5)).toContainText("Bea");
  await expect(
    cards.nth(5).getByRole("button", { name: /^Changer le pion de Bea/ }),
  ).toBeFocused();
  await addLast.click();
  await expect(cards.last()).toHaveClass(/\bbot\b/);
  const bot = await seatName(page, 7);
  const pawn = (scope: string) =>
    page.locator(`${scope} [data-pawn]`).first().getAttribute("data-pawn");
  const beaPawn = await pawn('.lobby-seat[data-seat="5"]');

  // The match gives everyone a corner, with the pawn they had in the lobby.
  await start.click();
  await expect(page.locator(".player-card")).toHaveCount(3);
  await expect(page.locator('.player-card[data-seat="1"]')).toContainText(
    "Bea",
  );
  await expect(page.locator('.player-card[data-seat="2"]')).toContainText(bot);
  expect(await pawn('.player-card[data-seat="1"]')).toBe(beaPawn);
  expect(errors).toEqual([]);
});

test("the leader changes the pawn of a bot, and nobody else does", async ({
  page: alice,
  browser,
}) => {
  const errors: string[] = [];
  const context = await browser.newContext();
  await onLowGraphics(context);
  const bo = await context.newPage();
  for (const page of [alice, bo])
    page.on("pageerror", (error) => errors.push(error.message));
  const pawns = (page: Page) =>
    page
      .locator(".lobby-seat.filled [data-pawn]")
      .evaluateAll((pieces) =>
        pieces.map((piece) => piece.getAttribute("data-pawn")),
      );
  try {
    await alice.setViewportSize({ width: 1280, height: 720 });
    await alice.goto("/");
    await alice.getByLabel("Votre nom de joueur").fill("Alice");
    await alice.getByRole("button", { name: "Jouer", exact: true }).click();
    await addBots(alice, 2);
    const names = [await seatName(alice, 1), await seatName(alice, 2)];
    expect(new Set(["Alice", ...names]).size).toBe(3);
    const code = (
      await alice.locator(".room-code-block strong").textContent()
    )?.trim();
    await bo.goto(`/?room=${code}`);
    await bo.getByLabel("Votre nom de joueur").fill("Bo");
    await bo.getByRole("button", { name: "Rejoindre" }).click();
    await expect(alice.locator(".lobby-seat.filled")).toHaveCount(4);
    expect(await pawns(alice)).toEqual(["car", "balloon", "duck", "top-hat"]);
    await expect(bo.locator(".seat-bot-pawn")).toHaveCount(0);

    // The question names the bot, and people keep their pawns.
    const change = alice.locator('.lobby-seat[data-seat="1"] .seat-bot-pawn');
    await expect(change).toHaveAccessibleName(
      `Changer le pion ${ofName(names[0])} : Montgolfière`,
    );
    await change.press("Enter");
    const picker = alice.getByRole("dialog");
    await expect(picker.getByRole("heading")).toHaveText(
      `Le pion ${ofName(names[0])}`,
    );
    for (const holder of ["Alice", "Bo"])
      await expect(
        picker.getByRole("button", { name: new RegExp(`${holder}$`) }),
      ).toBeDisabled();
    await picker.getByRole("button", { name: /^Dinosaure/ }).click();
    await expect(picker).toHaveCount(0);
    await expect(change).toBeFocused();
    for (const page of [alice, bo])
      await expect
        .poll(() => pawns(page))
        .toEqual(["car", "dino", "duck", "top-hat"]);

    // Two bots swap their pawns.
    await alice
      .locator('.lobby-seat[data-seat="2"]')
      .getByRole("button", { name: /^Changer le pion/ })
      .click();
    await picker.getByRole("button", { name: /^Dinosaure/ }).click();
    for (const page of [alice, bo])
      await expect
        .poll(() => pawns(page))
        .toEqual(["car", "duck", "dino", "top-hat"]);
  } finally {
    await context.close();
  }
  expect(errors).toEqual([]);
});

test("everyone has their own pawn from the first image of the match, on a slow line too", async ({
  page,
}) => {
  // Once the match starts, each message of the room comes well after the last one.
  let slow = false;
  let seated = false;
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    let line = Promise.resolve();
    ws.connectToServer().onMessage((message) => {
      line = line.then(async () => {
        if (slow) await new Promise((resolve) => setTimeout(resolve, 500));
        ws.send(message);
        const text = String(message);
        if (text.includes('"type":"lobby"') && text.includes('"playing"'))
          seated = true;
      });
    });
  });
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill("Alice");
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await page
    .getByRole("button", { name: "Ajouter un joueur sur ce PC à la place 6" })
    .click();
  const name = page.getByLabel("Joueur sur ce PC", { exact: true });
  await name.fill("Bea");
  await name.press("Enter");
  await expect(page.locator('.lobby-seat[data-seat="5"]')).toContainText("Bea");
  await page
    .getByRole("button", { name: "Ajouter un bot à la place 8" })
    .click();
  await expect(page.locator(".lobby-seat.bot")).toHaveCount(1);
  const chosen = await Promise.all(
    [0, 5, 7].map((seat) =>
      page
        .locator(`.lobby-seat[data-seat="${seat}"] [data-pawn]`)
        .first()
        .getAttribute("data-pawn"),
    ),
  );

  // Every pawn a player's card ever shows, however briefly.
  await page.evaluate(() => {
    const seen = new Set<string>();
    (window as unknown as { shownPawns: Set<string> }).shownPawns = seen;
    new MutationObserver(() => {
      for (const pawn of document.querySelectorAll<HTMLElement>(
        ".player-card [data-pawn]",
      ))
        seen.add(
          `${pawn.closest<HTMLElement>(".player-card")?.dataset.seat} ${pawn.dataset.pawn}`,
        );
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["data-pawn"],
    });
  });
  slow = true;
  await page.getByRole("button", { name: "Démarrer la partie" }).click();
  await expect(page.locator(".player-card")).toHaveCount(3);
  await expect.poll(() => seated).toBe(true);
  // Bea and the bot took the empty corners, each with their own pawn.
  await expect(page.locator('.player-card[data-seat="1"]')).toContainText(
    "Bea",
  );
  const shown = await page.evaluate(() => [
    ...(window as unknown as { shownPawns: Set<string> }).shownPawns,
  ]);
  expect(shown.sort()).toEqual(chosen.map((pawn, seat) => `${seat} ${pawn}`));
});

test("the leader takes a friend out of the lobby after a question", async ({
  page: alice,
  browser,
}) => {
  const errors: string[] = [];
  const context = await browser.newContext();
  await onLowGraphics(context);
  const bo = await context.newPage();
  for (const page of [alice, bo])
    page.on("pageerror", (error) => errors.push(error.message));
  try {
    await alice.setViewportSize({ width: 1280, height: 720 });
    await alice.goto("/");
    await alice.getByLabel("Votre nom de joueur").fill("Alice");
    await alice.getByRole("button", { name: "Jouer", exact: true }).click();
    const code = (
      await alice.locator(".room-code-block strong").textContent()
    )?.trim();
    await bo.goto(`/?room=${code}`);
    // Nobody could tell who this is.
    await bo.getByLabel("Votre nom de joueur").fill("\u200b");
    await bo.getByRole("button", { name: "Rejoindre" }).click();
    await expect(bo.getByRole("alert")).toBeVisible();
    await bo.getByLabel("Votre nom de joueur").fill("Bo");
    await bo.getByRole("button", { name: "Rejoindre" }).click();
    await expect(bo.locator(".lobby-seat.filled")).toHaveCount(2);
    await bo
      .getByRole("button", { name: "Ajouter un joueur sur ce PC à la place 3" })
      .click();
    const local = bo.getByLabel("Joueur sur ce PC", { exact: true });
    await local.fill("Zoé");
    await local.press("Enter");

    // Only the leader can take out somebody with their own device.
    const cards = alice.locator(".lobby-seat");
    await expect(cards.nth(2)).toContainText("Zoé");
    await expect(bo.getByRole("button", { name: "Retirer Alice" })).toHaveCount(
      0,
    );
    await expect(
      alice.getByRole("button", { name: "Retirer Alice" }),
    ).toHaveCount(0);
    // Zoé's card is still popping in.
    await expectAtRest(cards);
    const before = await places(alice);
    const remove = alice.getByRole("button", {
      name: "Retirer Bo",
      exact: true,
    });
    const question = alice.locator(".seat-question");
    await remove.press("Enter");
    await expect(question.getByRole("heading")).toHaveText(
      "Retirer Bo de la salle ?",
    );
    await expect(question).toContainText("Zoé");
    await expect(
      question.getByRole("button", { name: "Garder Bo" }),
    ).toBeFocused();
    await alice.keyboard.press("Enter");
    await expect(question).toHaveCount(0);
    await expect(remove).toBeFocused();
    await expect(cards.nth(1)).toContainText("Bo");

    await remove.click();
    await question.getByRole("button", { name: "Retirer Bo" }).click();
    for (const place of [2, 3])
      await expect(cards.nth(place - 1)).toContainText("Place libre");
    await expect(question).toHaveCount(0);
    await expect(
      alice.getByRole("button", { name: "Ajouter un bot à la place 2" }),
    ).toBeFocused();
    await expect(
      alice.locator(".room-lock").getByRole("checkbox"),
    ).toBeChecked();
    await expect.poll(() => places(alice)).toEqual(before);

    // Bo learns why. Coming back to that place can never work, so the notice
    // stays and only leads home; a reload leads to the invitation.
    const notice = bo.locator(".network-error");
    const home = notice.getByRole("button");
    await expect(notice).toContainText(
      "Le chef de salle vous a retiré de la salle.",
    );
    await expect(home).toHaveText(["Retour à l’accueil"]);
    await bo.reload();
    await bo.getByRole("button", { name: "Rejoindre" }).click();
    await expect(bo.locator(".waiting-notice")).toContainText(
      "Alice doit accepter votre entrée.",
    );
    // The leader answers no: that is just as final.
    await alice.getByRole("button", { name: "Refuser Bo" }).click();
    await expect(notice).toContainText(
      "Le chef de salle n’a pas accepté votre entrée.",
    );
    await expect(home).toHaveText(["Retour à l’accueil"]);
    await home.click();
    await expect(notice).toHaveCount(0);
    await expect(
      bo.getByRole("button", { name: "Jouer", exact: true }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
  expect(errors).toEqual([]);
});

for (const locale of LOCALE_LIST)
  test(`the code, eight places and the start button share every desktop screen in ${locale}`, async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByLabel("Votre nom de joueur").fill("W".repeat(24));
    await page.getByRole("button", { name: "Jouer", exact: true }).click();
    await expect(page.locator(".lobby-seat.filled")).toHaveCount(1);
    for (const bots of [0, 7]) {
      // The labels of this helper are French or English.
      await chooseLanguage(page, "fr");
      await addBots(page, bots);
      await chooseLanguage(page, locale);
      // The smallest is a small laptop's browser window.
      for (const size of [{ width: 1366, height: 650 }, ...DESKTOP_SIZES]) {
        await page.setViewportSize(size);
        await page.evaluate(() => scrollTo(0, 0));
        for (const part of [".room-code-block", ".lobby-seats"])
          await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
        await expect(
          page.locator(".lobby-launch > .welcome-play"),
        ).toBeInViewport({ ratio: 1 });
        for (const part of [".room-lock", ".lobby-count", ".settings-trigger"])
          await expect(page.locator(part)).toBeInViewport({ ratio: 1 });
        // The tab hangs between the cards and the title, on neither.
        const tab = await page
          .locator(".settings-trigger")
          .evaluate((piece) => {
            const tag = piece
              .querySelector(".toy-tag")
              ?.getBoundingClientRect();
            const cards = document.querySelector(".lobby-seats");
            const words = document.createRange();
            const title = piece.querySelector(".settings-trigger-title");
            if (!tag || !cards || !title?.firstChild)
              throw new Error("Rules button expected");
            words.selectNode(title.firstChild);
            const text = words.getBoundingClientRect();
            return {
              title: Math.max(text.top - tag.bottom, tag.left - text.right),
              cards: tag.top - cards.getBoundingClientRect().bottom,
            };
          });
        expect(tab.title).toBeGreaterThan(1);
        expect(tab.cards).toBeGreaterThan(2);
        // Nothing of the lobby hides below the window either.
        expect(
          await page.evaluate(
            () => document.documentElement.scrollHeight - innerHeight,
          ),
        ).toBeLessThanOrEqual(0);
        const cut = await page.locator(".lobby-seat").evaluateAll((cards) =>
          cards.flatMap((card) => {
            const box = card.getBoundingClientRect();
            return [...card.querySelectorAll("button")]
              .filter((button) => {
                const inner = button.getBoundingClientRect();
                // The leader's small buttons hang on the card's upper edge.
                const edge = box.width * 0.1;
                return (
                  inner.left < box.left - edge ||
                  inner.right > box.right + edge ||
                  inner.top < box.top - edge ||
                  inner.bottom > box.bottom
                );
              })
              .map((button) => button.getAttribute("aria-label"));
          }),
        );
        expect(cut).toEqual([]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth - innerWidth,
          ),
        ).toBeLessThanOrEqual(0);
      }
    }
  });
