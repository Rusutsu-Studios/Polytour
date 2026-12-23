import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SEATS } from "../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  toPublic,
} from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "../ui/board-display.js";
import {
  boardViewRotation,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import {
  LOT_TOP,
  priceBandZ,
  saleQuotePoint,
  tilePoint,
} from "./board-layout.js";
import { PIXELS_PER_UNIT, RENT_INK, RENT_SIZE } from "./board-textures.js";
import {
  championshipPole,
  championshipSpot,
  cupGeometry,
} from "./ChampionshipMarker.js";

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

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Lower edge of the match toolbar with its shadow, from App.css: 57 px from the
 * top, 48 px on a short window, 33 px tall, then enlarged with the interface.
 */
const TOOLBAR = [
  { width: 1280, height: 720, ui: 1, bottom: 48 + 33 + 2 },
  { width: 1440, height: 900, ui: 1, bottom: 57 + 33 + 2 },
  { width: 1920, height: 1080, ui: 1, bottom: 57 + 33 + 2 },
  { width: 2560, height: 1440, ui: 4 / 3, bottom: (57 + 33 + 2) * (4 / 3) },
  { width: 3840, height: 2160, ui: 2, bottom: (57 + 33 + 2) * 2 },
] as const;

/** A long sale quote ("+1,11 M"), from BoardScene.css, before the interface zoom. */
const SALE_QUOTE = { width: 74, height: 27 };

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

  it.each(TOOLBAR)(
    "never covers a rent with the quote of a city for sale at $width x $height",
    ({ width, height, ui, bottom }) => {
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const screen = projector(width, height, ui, yaw);
        // The figures of a rent, but for the outer edge of the longest ones.
        const rents = state.properties.flatMap(({ tile }) =>
          [-0.32, -0.16, 0, 0.16, 0.32].flatMap((along) =>
            [-0.1, 0, 0.1].map((across) => {
              const [x, z] = tilePoint(tile, along, priceBandZ(tile) + across);
              return { tile, ...screen.at(x, LOT_TOP, z) };
            }),
          ),
        );
        for (const { tile } of state.properties) {
          const quote = screen.at(...saleQuotePoint(tile));
          const box = {
            left: quote.x - (SALE_QUOTE.width * ui) / 2,
            right: quote.x + (SALE_QUOTE.width * ui) / 2,
            top: quote.y - (SALE_QUOTE.height * ui) / 2,
            bottom: quote.y + (SALE_QUOTE.height * ui) / 2,
          };
          const at = `quote of ${tile} at ${yaw}`;
          expect(
            rents
              .filter(
                (rent) =>
                  rent.x > box.left &&
                  rent.x < box.right &&
                  rent.y > box.top &&
                  rent.y < box.bottom,
              )
              .map((rent) => rent.tile),
            at,
          ).toEqual([]);
          expect(box.top, at).toBeGreaterThan(bottom);
        }
      }
    },
  );

  it("keeps rents readable on the colour of all eight players", () => {
    for (const seat of SEATS)
      expect(
        (luminance(RENT_INK) + 0.05) / (luminance(PLAYER_COLORS[seat]) + 0.05),
      ).toBeGreaterThanOrEqual(4.5);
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
