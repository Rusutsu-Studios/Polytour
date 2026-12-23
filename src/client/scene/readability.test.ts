import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SEATS } from "../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type Seat,
  toPublic,
} from "../../shared/engine/index.js";
import {
  PLAYER_COLORS,
  PLAYER_INKS,
  PLAYER_TEXTS,
} from "../ui/board-display.js";
import {
  boardViewRotation,
  frameBoard,
  initializeBoardCamera,
  MATCH_FRAME,
} from "./board-framing.js";
import {
  GROUND_Y,
  LOT_TOP,
  priceBandZ,
  reserveSpot,
  saleQuotePoint,
  screenTop,
  tilePoint,
} from "./board-layout.js";
import { PIXELS_PER_UNIT, RENT_SIZE } from "./board-textures.js";
import {
  championshipPole,
  championshipSpot,
  cupGeometry,
} from "./ChampionshipMarker.js";
import { PILE } from "./cash-pile.js";
import { barGeometry, coinGeometry, notesGeometry } from "./models.js";

/** Where `lotTexture` prints the middle of a name, from the middle of a lot. */
const NAME_LINE = 0.203;

/** Screen pixels of world points at the default zoom, for a settled board. */
function projector(width: number, height: number, ui = 1, yaw = 0) {
  const camera = initializeBoardCamera(new THREE.OrthographicCamera());
  const rotation = boardViewRotation({ yaw, pitch: 0 });
  const { unitsPerPixel } = frameBoard(
    camera,
    width,
    height,
    false,
    1,
    undefined,
    ui,
    rotation,
  );
  const point = new THREE.Vector3();
  return {
    unitsPerPixel,
    at(x: number, y: number, z: number) {
      point.set(x, y, z).applyQuaternion(rotation).project(camera);
      return {
        x: ((point.x + 1) * width) / 2,
        y: ((1 - point.y) * height) / 2,
      };
    },
  };
}

const linear = (color: string) =>
  [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
function luminance(color: string) {
  const [r, g, b] = linear(color);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(one: string, other: string) {
  const [dark, light] = [luminance(one), luminance(other)].sort(
    (a, b) => a - b,
  );
  return (light + 0.05) / (dark + 0.05);
}
/** Coordinates whose distances follow what an eye sees (OKLab). */
function seen(color: string) {
  const [r, g, b] = linear(color);
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0514 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [
    0.2105 * l + 0.7936 * m - 0.0041 * s,
    1.978 * l - 2.4286 * m + 0.4506 * s,
    0.0259 * l + 0.7828 * m - 0.8087 * s,
  ];
}

/** Lower edge of the match toolbar, enlarged like --hud-zoom in tokens.css. */
const TOOLBAR = [
  { width: 1280, height: 720, ui: 1 },
  { width: 1440, height: 900, ui: 1 },
  { width: 1920, height: 1080, ui: 1.15 },
  { width: 2560, height: 1440, ui: 1.333 * 1.15 },
  { width: 3840, height: 2160, ui: 2 * 1.15 },
].map((size) => ({ ...size, bottom: MATCH_FRAME.tools * size.ui }));

/** The sizes of a sale: those above, and two ordinary browser windows. */
const SALE_WINDOWS = [
  ...TOOLBAR,
  { width: 1536, height: 730, ui: 1 },
  { width: 1920, height: 945, ui: 1.15 },
].map((size) => ({ ...size, bottom: MATCH_FRAME.tools * size.ui }));

/** The longest sale quote ("+1,09 M") in window pixels, from BoardScene.css. */
function saleQuoteSize(width: number, height: number, ui: number) {
  const interfaceZoom = width >= 1700 && height >= 940 ? ui / 1.15 : ui;
  const font = Math.max(
    13,
    Math.min(0.0102 * width, 0.018 * height, 16 * interfaceZoom),
  );
  return { width: 6.15 * font, height: 1.8 * font };
}

/** Every corner of the money beside the board, with the fullest piles. */
function moneyPoints(seats: readonly Seat[]) {
  const shapes = {
    notes: notesGeometry(),
    coin: coinGeometry(),
    silver: barGeometry(),
    gold: barGeometry(),
  };
  return seats.flatMap((seat) =>
    PILE.flatMap(({ kind, x, y, z }) => {
      const shape = shapes[kind];
      shape.computeBoundingBox();
      const { min, max } = shape.boundingBox as THREE.Box3;
      return [min.x, max.x].flatMap((dx) =>
        [min.y, max.y].flatMap((dy) =>
          [min.z, max.z].map((dz) =>
            reserveSpot(seat, seats, x + dx, z + dz, GROUND_Y + y + dy),
          ),
        ),
      );
    }),
  );
}

const state = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    SEATS.map((seat) => ({
      playerId: `p${seat}`,
      name: `P${seat}`,
      control: "human" as const,
    })),
    35,
    { now: 0 },
  ).state,
);

describe("reading the board at a glance", () => {
  it.each([
    [1280, 720],
    [1440, 900],
    [1920, 1080],
  ])("prints rents at least 20 pixels tall at %ix%i", (width, height) => {
    const screen = projector(width, height);
    for (const { tile } of state.properties) {
      const [x, z] = tilePoint(tile, 0, 0);
      const [topX, topZ] = tilePoint(tile, 0, RENT_SIZE / PIXELS_PER_UNIT);
      const foot = screen.at(x, LOT_TOP, z);
      const top = screen.at(topX, LOT_TOP, topZ);
      expect(Math.hypot(top.x - foot.x, top.y - foot.y)).toBeGreaterThanOrEqual(
        20,
      );
    }
  });

  it.each(TOOLBAR)(
    "keeps the whole championship cup below the toolbar at $width x $height",
    ({ width, height, ui, bottom }) => {
      // The cup turns on its pole: each of its points draws a flat circle.
      const position = cupGeometry().getAttribute("position");
      const shape = Array.from({ length: position.count }, (_, vertex) => ({
        radius: Math.hypot(position.getX(vertex), position.getZ(vertex)),
        y: position.getY(vertex),
      }));
      const [cos, sin] = [Math.sqrt(2 / 3), Math.sqrt(1 / 3)];
      const reach = Math.max(
        ...shape.map((at) => at.y * cos + at.radius * sin),
      );
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const screen = projector(width, height, ui, yaw);
        for (const { tile } of state.properties)
          for (const shielded of [false, true]) {
            const match = {
              ...state,
              properties: [
                {
                  ...state.properties[0],
                  tile,
                  shielded: shielded || undefined,
                },
              ],
            } as typeof state;
            const [x, z] = championshipSpot(tile);
            const foot = screen.at(
              x,
              LOT_TOP + championshipPole(match, tile),
              z,
            );
            expect(
              foot.y - reach / screen.unitsPerPixel,
              `cup of ${tile} at ${yaw}${shielded ? " with a shield" : ""}`,
            ).toBeGreaterThan(bottom);
          }
      }
    },
  );

  it.each(SALE_WINDOWS)(
    "hangs the quotes of a sale clear of names, rents, money and each other at $width x $height",
    ({ width, height, ui, bottom }) => {
      const size = saleQuoteSize(width, height, ui);
      const money = [SEATS.slice(0, 4), SEATS].flatMap(moneyPoints);
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const screen = projector(width, height, ui, yaw);
        // What must be read on each lot, and the money beside the board.
        const marks = state.properties.flatMap(({ tile }) =>
          [-0.4, -0.2, 0, 0.2, 0.4].flatMap((along) => {
            const mark = (what: string, across: number) => {
              const [x, z] = tilePoint(tile, along, across);
              return { what: `${what} ${tile}`, ...screen.at(x, LOT_TOP, z) };
            };
            const name = screenTop(tile) * NAME_LINE;
            const rent = priceBandZ(tile);
            return [
              ...[-0.05, 0, 0.05].map((dz) => mark("name", name + dz)),
              ...[-0.15, 0, 0.15].map((dz) => mark("rent", rent + dz)),
            ];
          }),
        );
        for (const at of money)
          marks.push({ what: "money", ...screen.at(...at) });
        const boxes = state.properties.map(({ tile }) => {
          const quote = screen.at(...saleQuotePoint(tile, yaw));
          return {
            tile,
            left: quote.x - size.width / 2,
            right: quote.x + size.width / 2,
            top: quote.y - size.height / 2,
            bottom: quote.y + size.height / 2,
          };
        });
        for (const box of boxes) {
          const at = `quote of ${box.tile} at ${yaw}`;
          expect(
            marks
              .filter(
                (mark) =>
                  mark.x > box.left &&
                  mark.x < box.right &&
                  mark.y > box.top &&
                  mark.y < box.bottom,
              )
              .map((mark) => mark.what),
            at,
          ).toEqual([]);
          expect(
            boxes
              .filter(
                (other) =>
                  other.tile !== box.tile &&
                  other.left < box.right &&
                  other.right > box.left &&
                  other.top < box.bottom &&
                  other.bottom > box.top,
              )
              .map((other) => other.tile),
            at,
          ).toEqual([]);
          expect(box.top, at).toBeGreaterThan(bottom);
        }
      }
    },
  );

  it("keeps text readable on and in the colour of all eight players", () => {
    for (const seat of SEATS) {
      expect(
        contrast(PLAYER_INKS[seat], PLAYER_COLORS[seat]),
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrast(PLAYER_TEXTS[seat], "#fffaf0")).toBeGreaterThanOrEqual(
        4.5,
      );
    }
  });

  it("tells any two of the eight players' colours apart", () => {
    const colors = PLAYER_COLORS.map(seen);
    for (const seat of SEATS)
      for (const other of SEATS.slice(0, seat))
        expect(
          Math.hypot(...colors[seat].map((v, i) => v - colors[other][i])),
          `${PLAYER_COLORS[seat]} and ${PLAYER_COLORS[other]}`,
        ).toBeGreaterThan(0.15);
  });

  it.each([false, true])(
    "never hides a rent behind the championship cup (shields: %s)",
    (shielded) => {
      const screen = projector(1280, 720);
      const match = shielded
        ? {
            ...state,
            properties: state.properties.map((property) => ({
              ...property,
              shielded: true as const,
            })),
          }
        : state;
      for (const { tile: host } of state.properties) {
        const [x, z] = championshipSpot(host);
        const foot = screen.at(x, LOT_TOP + championshipPole(match, host), z);
        // The cup stands on that point, and its tag hangs right below.
        const units = (value: number) => value / screen.unitsPerPixel;
        const box = {
          left: foot.x - units(0.27),
          right: foot.x + units(0.27),
          top: foot.y - units(0.36),
          bottom: foot.y + units(0.32),
        };
        for (const { tile } of state.properties)
          for (const along of [-0.2, 0, 0.2]) {
            const [rentX, rentZ] = tilePoint(tile, along, priceBandZ(tile));
            const rent = screen.at(rentX, LOT_TOP, rentZ);
            expect(
              rent.x > box.left &&
                rent.x < box.right &&
                rent.y > box.top &&
                rent.y < box.bottom,
              `cup of ${host} over the rent of ${tile}`,
            ).toBe(false);
          }
      }
    },
  );
});
