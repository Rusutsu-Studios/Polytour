import { expect, type Page } from "@playwright/test";
import { LOT_TOP } from "../src/client/scene/board-layout.js";
import { hidesPrint } from "../src/client/scene/pawn-cover.js";
import {
  ALONE,
  pawnPlaces,
  pawnScale,
  pawnSpot,
} from "../src/client/scene/pawn-places.js";
import { SEATS } from "../src/shared/board/index.js";
import type { GameEvent, Seat } from "../src/shared/engine/index.js";
import {
  boardScreenPoint,
  drawnObject,
  expectQuarterTurn,
  QUARTER_DRAG,
} from "./board-interactions.js";
import { DESKTOP_SIZES } from "./desktop-sizes.js";
import { tableOfEight } from "./table-of-eight.js";
import { test } from "./test.js";

test.use({ reducedMotion: "reduce" });

/** Two pawns share city 3; the others are spread over lots and corners. */
const PLACES = [3, 3, 13, 0, 8, 19, 24, 29] as const;

function placed<T extends { readonly seat: Seat }>(players: readonly T[]) {
  return players.map((player) => ({
    ...player,
    position: PLACES[player.seat],
  }));
}

/** Where each of them stands among those who share its space. */
const standing = (spaces: readonly number[]) => {
  const places = pawnPlaces(
    SEATS.map((seat) => ({ seat, position: spaces[seat], bankrupt: false })),
  );
  return (seat: Seat) => places.get(seat) ?? ALONE;
};
const placeOf = standing(PLACES);

/** A house on Lyon and a Hotel in Marseille. */
const LEVELS: Readonly<Record<number, 1 | 4>> = { 1: 1, 2: 4 };

function turnOf(seat: Seat): GameEvent[] {
  return [
    { type: "DecisionClosed" },
    {
      type: "TurnAdvanced",
      activeSeat: seat,
      round: 1,
      roundSeatsRemaining: SEATS.filter((other) => other >= seat),
    },
    {
      type: "DecisionOpened",
      pending: { kind: "roll", seat, deadline: Date.now() + 60_000 },
    },
  ];
}

const solidPawns = async (page: Page) => {
  const pawns = await Promise.all(
    SEATS.map((seat) => drawnObject(page, `pawn-${seat}`)),
  );
  return SEATS.filter((seat) => {
    const pawn = pawns[seat];
    if (!pawn) throw new Error(`Expected the pawn of seat ${seat}`);
    // What the scene says about a pawn is what its materials draw.
    expect(pawn.opacity < 1).toBe(pawn.seeThrough);
    // Its base is as see-through as its hat.
    expect(pawn.even).toBe(true);
    return !pawn.seeThrough;
  });
};

const expectSolid = (page: Page, seat: Seat) =>
  expect.poll(() => solidPawns(page), { timeout: 20_000 }).toEqual([seat]);

/** Flat shades everywhere, and no dark line around anything. */
const expectDrawn = async (page: Page, quality: string) => {
  const potato = quality === "potato";
  const drawn = { ink: false, shaded: true };
  const expected: Record<string, typeof drawn | null> = {
    "lot-house": drawn,
    "city-hotels": drawn,
  };
  for (const seat of SEATS) expected[`pawn-${seat}`] = drawn;
  // Potato PC leaves these out altogether.
  for (const name of ["parasols", "island", "stadium", "airport"])
    expected[name] = potato ? null : drawn;
  // The scene follows a new graphics level a moment after the page does.
  await expect
    .poll(
      async () => {
        const looks: typeof expected = {};
        for (const name of Object.keys(expected)) {
          const object = await drawnObject(page, name);
          looks[name] = object && { ink: object.ink, shaded: object.shaded };
        }
        return looks;
      },
      { message: `the drawn look on ${quality}`, timeout: 20_000 },
    )
    .toEqual(expected);
};

test("only the player in turn is solid, at every size and graphics level", async ({
  page,
}) => {
  test.setTimeout(150_000);
  const table = await tableOfEight(page, (state) => ({
    ...state,
    players: placed(state.players),
    properties: state.properties.map((property) => {
      const level = LEVELS[property.tile];
      return level ? { ...property, owner: 0, level } : property;
    }),
  }));
  for (const [turn, size] of DESKTOP_SIZES.slice(0, 3).entries()) {
    await page.setViewportSize(size);
    await boardScreenPoint(page, { x: 0, y: 0, z: 0 });
    if (turn > 0) table.events(turnOf(SEATS[turn]));
    await expectSolid(page, SEATS[turn]);
    // Every pawn stands on screen, on the board rather than behind the cards.
    for (const seat of SEATS) {
      const pawn = await drawnObject(page, `pawn-${seat}`);
      if (!pawn) throw new Error(`Expected the pawn of seat ${seat}`);
      expect(pawn.left).toBeGreaterThan(size.width * 0.1);
      expect(pawn.right).toBeLessThan(size.width * 0.9);
      expect(pawn.top).toBeGreaterThan(0);
      expect(pawn.bottom).toBeLessThan(size.height);
    }
  }
  await expectDrawn(page, "high");
  // A waiting pawn fades more where it stands before a name or an amount.
  const waiting = await Promise.all(
    SEATS.filter((seat) => seat !== 2).map(async (seat) => ({
      hiding: hidesPrint(PLACES[seat], placeOf(seat)),
      opacity: (await drawnObject(page, `pawn-${seat}`))?.opacity ?? 1,
    })),
  );
  const looks = (hiding: boolean) => [
    ...new Set(
      waiting.filter((pawn) => pawn.hiding === hiding).map((p) => p.opacity),
    ),
  ];
  expect(looks(true)).toHaveLength(1);
  expect(looks(false)).toHaveLength(1);
  expect(looks(true)[0]).toBeLessThan(looks(false)[0] - 0.2);

  await page.setViewportSize(DESKTOP_SIZES[0]);
  await page.getByRole("button", { name: "Menu pause", exact: true }).click();
  await page
    .locator(".pause-dialog")
    .getByRole("button", { name: "Réglages", exact: true })
    .click();
  await page.getByRole("tab", { name: "Vidéo", exact: true }).click();
  for (const [name, quality] of [
    ["Faible", "low"],
    ["Potato PC", "potato"],
    // Back again: what was left out until then has to appear.
    ["Élevé", "high"],
  ]) {
    await page
      .locator(".graphics-quality")
      .getByRole("radio", { name, exact: true })
      .check();
    await expect(page.locator(".canvas-layer")).toHaveAttribute(
      "data-graphics-quality",
      quality,
    );
    await expectSolid(page, 2);
    await expectDrawn(page, quality);
  }
});

// Pawns take no clicks: one on the figure picks the space drawn behind it.
test("the ground under a pawn still opens its space", async ({ page }) => {
  await tableOfEight(page, (state) => ({
    ...state,
    players: placed(state.players),
  }));
  await page.setViewportSize(DESKTOP_SIZES[0]);
  // A solid and a see-through pawn on one space, then one on a back side.
  for (const seat of [0, 1, 2] as const) {
    const tile = PLACES[seat];
    const [x, z] = pawnSpot(tile, placeOf(seat));
    const foot = await boardScreenPoint(page, { x, y: LOT_TOP, z });
    await page.mouse.click(foot.x, foot.y);
    const card = page.locator(".city-card");
    await expect(card).toHaveAttribute("data-space", `${tile}`);
    await page.keyboard.press("Escape");
    await expect(card).not.toBeVisible();
  }
});

test.describe("with every animation", () => {
  test.use({ reducedMotion: "no-preference" });

  test("the others make room for a pawn that comes and close up behind it", async ({
    page,
  }) => {
    const spots = () =>
      page.evaluate(async (seats) => {
        const modulePath = performance
          .getEntriesByType("resource")
          .find((entry) => entry.name.includes("/@react-three_fiber.js"))?.name;
        if (!modulePath) throw new Error("Expected the loaded R3F module");
        const { _roots } = (await import(
          modulePath
        )) as typeof import("@react-three/fiber");
        const canvas = document.querySelector<HTMLCanvasElement>(
          ".canvas-layer canvas",
        );
        const scene = canvas && _roots.get(canvas)?.store.getState().scene;
        return seats.map((seat) => {
          const pawn = scene?.getObjectByName(`pawn-${seat}`);
          const size = pawn?.getObjectByName("pawn-figure")?.scale.x ?? 0;
          return [pawn?.position.x ?? 0, pawn?.position.z ?? 0, size].map(
            (value) => value.toFixed(3),
          );
        });
      }, SEATS);
    const expected = (spaces: readonly number[]) => {
      const place = standing(spaces);
      return SEATS.map((seat) =>
        [
          ...pawnSpot(spaces[seat], place(seat)),
          pawnScale(place(seat).count),
        ].map((value) => value.toFixed(3)),
      );
    };
    // Seat 0 leaves two others, goes round a third and joins two more.
    const before = [26, 26, 26, 28, 31, 31, 12, 12];
    const after = [31, ...before.slice(1)];
    const table = await tableOfEight(page, (state) => ({
      ...state,
      players: state.players.map((player) => ({
        ...player,
        position: before[player.seat],
      })),
    }));
    await expect.poll(spots, { timeout: 20_000 }).toEqual(expected(before));
    table.events([
      { type: "DecisionClosed" },
      {
        type: "PlayerMoved",
        seat: 0,
        from: 26,
        steps: 5,
        position: 31,
        laps: 0,
      },
    ]);
    await expect.poll(spots, { timeout: 30_000 }).toEqual(expected(after));
  });
});

test("the sign of a pawn leaves while its player chooses a space", async ({
  page,
}) => {
  const table = await tableOfEight(page, (state) => ({
    ...state,
    players: placed(state.players),
  }));
  const signed = () =>
    drawnObject(page, "pawn-sign-0").then((sign) => sign !== null);
  await expect.poll(signed, { timeout: 20_000 }).toBe(true);
  table.events([
    { type: "DecisionClosed" },
    {
      type: "DecisionOpened",
      pending: {
        kind: "travel",
        seat: 0,
        fee: 50_000,
        targets: [17, 18],
        deadline: Date.now() + 60_000,
      },
    },
  ]);
  await expect(page.locator(".strip-ribbon")).toBeVisible();
  await expect.poll(signed).toBe(false);
  table.events(turnOf(0));
  await expect.poll(signed).toBe(true);
});

test("the championship cup stays clear of the toolbar on every side", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const table = await tableOfEight(page, (state) => state);
  const host = (tile: number) => {
    table.events([
      { type: "ChampionshipChanged", host: { tile, multiplier: 3 } },
    ]);
  };
  const expectClear = async () => {
    await expect
      .poll(
        async () => {
          const cup = await drawnObject(page, "championship-cup");
          const tools = await page.locator(".game-tools").boundingBox();
          return cup && tools ? cup.top - (tools.y + tools.height) : null;
        },
        { timeout: 20_000 },
      )
      .toBeGreaterThan(1);
  };
  // Beside the back corner, then beside the left one once it is at the top.
  for (const tile of [15, 17]) {
    host(tile);
    for (const size of DESKTOP_SIZES) {
      await page.setViewportSize(size);
      await boardScreenPoint(page, { x: 0, y: 0, z: 0 });
      await expectClear();
    }
  }
  await page.setViewportSize(DESKTOP_SIZES[0]);
  const { x, y } = await boardScreenPoint(page, { x: 0, y: 0, z: 0 });
  await page.mouse.move(x - QUARTER_DRAG / 2, y + 60);
  await page.mouse.down();
  await page.mouse.move(x + QUARTER_DRAG / 2, y + 60, { steps: 6 });
  await page.mouse.up();
  await expectQuarterTurn(page);
  for (const tile of [9, 7, 23, 25]) {
    host(tile);
    await expectClear();
  }
});
