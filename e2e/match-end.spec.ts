import { expect, type Locator } from "@playwright/test";
import { SEATS } from "../src/shared/board/index.js";
import type { PublicState, Seat, WinKind } from "../src/shared/engine/index.js";
import {
  clickBoardSpace,
  drawnObject,
  framedSpaces,
} from "./board-interactions.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { expectAtRest } from "./rest.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

test.use({ lowGraphics: true });

/** A match of eight that Atlas has just won with these spaces. */
const won =
  (kind: WinKind, tiles: readonly number[], names?: string) =>
  (state: PublicState): PublicState => {
    const winner: Seat = 1;
    const properties = state.properties.map((property) => ({
      ...property,
      // Camille owns the rest of the front side, which wins nothing.
      owner: tiles.includes(property.tile)
        ? winner
        : property.tile > 24
          ? (0 as Seat)
          : null,
    }));
    return {
      ...state,
      status: "finished",
      pending: null,
      properties,
      players: state.players.map((player) => ({
        ...player,
        name: names ?? player.name,
        position: 1,
        bankrupt: kind === "last-standing" && player.seat !== winner,
        properties: properties
          .filter((property) => property.owner === player.seat)
          .map((property) => property.tile),
      })),
      result: {
        winner,
        kind,
        standings: [winner, 0, 2, 3, 4, 5, 6, 7].map((seat, index) => ({
          seat: seat as Seat,
          netWorth: 4_800_000 - index * 400_000,
        })),
      },
    };
  };

for (const [kind, tiles, reason] of [
  ["triple-monopoly", [1, 2, 3, 5, 6, 7, 9, 10, 11], /Trois monopoles/],
  ["line-monopoly", [1, 2, 3, 4, 5, 6, 7], /ligne entière/],
  ["resort-monopoly", [4, 14, 18, 25], /destinations de vacances/],
  ["last-standing", [], /faillite/],
] as const)
  test(`the podium folds away and the board shows what won: ${kind}`, async ({
    page,
  }) => {
    await tableOfEight(page, won(kind, tiles));
    await expect(page.locator("#winner-heading")).toBeVisible();
    // Nothing is lit behind the podium, and no key reaches the board there.
    await expect(page.locator(".board-stage")).toHaveAttribute("inert", "");
    expect(await framedSpaces(page, "winning-spaces")).toEqual([]);

    await page.getByRole("button", { name: "Voir le plateau" }).click();
    const folded = page.locator(".end-return");
    await expect(folded).toContainText("Atlas a gagné");
    await expect(page.locator(".board-stage")).not.toHaveAttribute("inert");
    await expect(folded).toContainText(reason);
    await expect
      .poll(() => framedSpaces(page, "winning-spaces"))
      .toEqual([...tiles]);
    if (tiles.length > 0) await expect(folded).toContainText("Cases gagnantes");
    // Of all the figures left on the board, only the winner's is solid.
    for (const seat of SEATS) {
      const pawn = await drawnObject(page, `pawn-${seat}`);
      if (pawn) expect(pawn.seeThrough).toBe(seat !== 1);
      else expect(seat).not.toBe(1);
    }

    // Every space can still be read, the winning ones like the others.
    const card = page.locator(".city-card");
    for (const tile of [12, ...tiles.slice(0, 1)]) {
      await clickBoardSpace(page, tile);
      await expect(card).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(card).toBeHidden();
    }

    await page.getByRole("button", { name: "Voir le podium" }).click();
    await expect(page.locator("#winner-heading")).toBeVisible();
    await expect.poll(() => framedSpaces(page, "winning-spaces")).toEqual([]);
  });

test("the end of a match of eight keeps its buttons clear at every size", async ({
  page,
}) => {
  await tableOfEight(
    page,
    won(
      "triple-monopoly",
      [1, 2, 3, 5, 6, 7, 9, 10, 11],
      "Bartholomew Montgomery",
    ),
  );
  const box = async (piece: Locator) => {
    const bounds = await piece.boundingBox();
    if (!bounds) throw new Error("Expected the bounds of a piece");
    return bounds;
  };
  const apart = async (one: Locator, other: Locator) => {
    const [a, b] = [await box(one), await box(other)];
    expect(
      a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y,
    ).toBe(true);
  };
  const tools = page.getByRole("navigation", { name: "Outils de la partie" });
  const folded = page.locator(".end-return");
  for (const size of [...DESKTOP_SIZES, { width: 1366, height: 650 }]) {
    await page.setViewportSize(size);
    const buttons = page.locator(".end-tools");
    await expect(buttons).toBeVisible();
    // The standings slide in from outside the window.
    await expect(page.locator(".end-sheet")).toBeInViewport({ ratio: 1 });
    await expectAtRest(page.locator(".end-sheet"));
    await apart(buttons, page.locator(".end-sheet"));
    await apart(buttons, tools);
    const sheet = await box(page.locator(".end-sheet"));
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(size.height);

    await page.getByRole("button", { name: "Voir le plateau" }).click();
    await expect(folded).toBeVisible();
    const strip = await box(folded);
    expect(strip.y + strip.height).toBeLessThanOrEqual(size.height);
    for (const card of await page.locator(".player-card").all())
      await apart(folded, card);
    await page.getByRole("button", { name: "Voir le podium" }).click();
  }
});
