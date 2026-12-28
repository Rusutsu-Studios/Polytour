import { expect, type Page } from "@playwright/test";

/** Play opens a room with its creator alone: seats bots in its first places. */
export async function addBots(page: Page, count: number) {
  const levels = page.locator(".lobby-seat.bot .seat-bot-difficulty");
  for (let bot = 1; bot <= count; bot++) {
    await page
      .getByRole("button", { name: /^(Ajouter un bot à|Add a bot to) / })
      .first()
      .click();
    await expect(levels).toHaveCount(bot);
    // The room shows the new bot just before its answer, which unlocks the
    // levels. A click in between would be dropped.
    await expect(levels.last()).toBeEnabled();
  }
}

/** Bots draw their names: reads the one a place shows in the lobby. */
export const seatName = (page: Page, seat: number) =>
  page.locator(`.lobby-seat[data-seat="${seat}"] .seat-name`).innerText();
