import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SEATS } from "../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  toPublic,
} from "../../shared/engine/index.js";
import {
  PLAYER_COLORS,
  PLAYER_INKS,
  PLAYER_TEXTS,
} from "../ui/board-display.js";
import { frameBoard, initializeBoardCamera } from "./board-framing.js";
import { LOT_TOP, priceBandZ, tilePoint } from "./board-layout.js";
import { PIXELS_PER_UNIT, RENT_SIZE } from "./board-textures.js";
import { championshipPole, championshipSpot } from "./ChampionshipMarker.js";

/** Screen pixels of world points at the default view of a window. */
function projector(width: number, height: number) {
  const camera = initializeBoardCamera(new THREE.OrthographicCamera());
  const { unitsPerPixel } = frameBoard(camera, width, height, false, 1);
  const point = new THREE.Vector3();
  return {
    unitsPerPixel,
    at(x: number, y: number, z: number) {
      point.set(x, y, z).project(camera);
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
