// Draws the Hotels of one or more cities into one PNG, to judge a model without
// starting the game: enlarged and at its real size on a 1280 x 720 screen, in the
// owners' colours, next to a house and the grand hotel. It also prints each
// building's figures and the rules it breaks (the ones hotels.test.ts enforces).
//
// Usage: pnpm exec tsx tools/hotels/sheet.ts tokyo
//        pnpm exec tsx tools/hotels/sheet.ts tokyo --colors all
//        pnpm exec tsx tools/hotels/sheet.ts lyon milan --colors 2,5,#ff8800
//        pnpm exec tsx tools/hotels/sheet.ts all
//
// The file is .local/hotels/<cities>.png, or the path after --out. Its name
// follows from the arguments, so people drawing different cities at the same time
// never overwrite each other.
//
// One or two cities, for each city:
//   enlarged: house, grand hotel, then the city from +x, -x, back +x, back -x;
//   real size, per colour: house, grand hotel, the city from +x and -x.
// More cities: four per row, each from +x and -x, enlarged above and real size
// below (house, grand hotel, +x, -x).

import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import {
  HOTEL_CITIES,
  type HotelCity,
} from "../../src/client/scene/hotels/cities.js";
import { HOTELS } from "../../src/client/scene/hotels/index.js";
import {
  FRONTS,
  HOTEL_RULES,
  type HotelMeasure,
  measureHotel,
  SIDES,
} from "../../src/client/scene/hotels/measure.js";
import {
  drawModel,
  hotelView,
  type Picture,
} from "../../src/client/scene/hotels/picture.js";
import { toyLine } from "../../src/client/scene/ink.js";
import type { Model } from "../../src/client/scene/model.js";
import { lotModels } from "../../src/client/scene/models.js";

// PLAYER_COLORS of ui/board-display.ts, which needs a browser to load, then the
// colours of the seats that rooms of eight add.
const PLAYERS = [
  "#be3d24",
  "#236cce",
  "#8151b5",
  "#26764c",
  "#007d92",
  "#3b4a54",
  "#7a4a12",
  "#c4287c",
];
/** Pixels per unit of the default view at 1280 x 720. */
const REAL = 63;
const PAPER = [221, 214, 200];
const GAP = 8;

type Tile = Pick<Picture, "width" | "height" | "pixels">;
type Side = keyof typeof SIDES;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function readArguments(words: string[]) {
  const known = Object.keys(HOTEL_CITIES) as HotelCity[];
  const cities: HotelCity[] = [];
  let colors = PLAYERS.slice(0, 4);
  let label = "";
  let out = "";
  for (let at = 0; at < words.length; at++) {
    const word = words[at];
    if (word === "--out") {
      out = words[++at] ?? fail("--out needs a path.");
    } else if (word === "--colors") {
      const value = words[++at] ?? fail("--colors needs all, 1-8 or #rrggbb.");
      label = `-${value.replace(/[^a-z0-9]+/gi, "-").replace(/^-/, "")}`;
      colors =
        value === "all"
          ? PLAYERS
          : value.split(",").map((color) => {
              if (/^#[0-9a-f]{6}$/i.test(color)) return color;
              return (
                PLAYERS[Number(color) - 1] ??
                fail(`Unknown colour ${color}: use 1-8 or #rrggbb.`)
              );
            });
    } else if (word === "all") {
      cities.push(...known);
    } else {
      const city = known.find((name) => name === word);
      cities.push(
        city ?? fail(`No city "${word}". Cities: ${known.join(" ")}`),
      );
    }
  }
  if (!cities.length) fail(`Name a city, or all. Cities: ${known.join(" ")}`);
  const unique = [...new Set(cities)];
  const name = unique.length === known.length ? "all" : unique.join("+");
  return {
    cities: unique,
    colors,
    out: resolve(out || `.local/hotels/${name}${label}.png`),
  };
}

/** Draws finer than asked, then averages: the board's antialiasing. */
function draw(model: Model, color: string, side: Side, scale: number): Tile {
  const fine = scale === REAL ? 4 : 2;
  const view = hotelView(SIDES[side], scale);
  const { width, height } = view;
  const large = drawModel(
    model,
    color,
    {
      ...view,
      scale: scale * fine,
      width: width * fine,
      height: height * fine,
    },
    toyLine(model.body, model.trim),
  );
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0, 0];
      for (let row = 0; row < fine; row++)
        for (let column = 0; column < fine; column++) {
          const from =
            ((y * fine + row) * width * fine + x * fine + column) * 4;
          if (!large.pixels[from + 3]) continue;
          for (let channel = 0; channel < 4; channel++)
            sum[channel] += large.pixels[from + channel];
        }
      const share = sum[3] / (255 * fine * fine);
      const to = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++)
        pixels[to + channel] =
          sum[channel] / (fine * fine) + PAPER[channel] * (1 - share);
      pixels[to + 3] = 255;
    }
  return { width, height, pixels };
}

/** Tiles side by side; a row has the height of its tallest tile. */
function beside(tiles: readonly Tile[], gap = 0): Tile {
  const width = tiles.reduce((sum, tile) => sum + tile.width + gap, -gap);
  return paste(
    width,
    Math.max(...tiles.map((tile) => tile.height)),
    tiles.map((tile, index) => ({
      tile,
      x: tiles.slice(0, index).reduce((sum, { width }) => sum + width + gap, 0),
      y: 0,
    })),
  );
}

function below(tiles: readonly Tile[], gap = 0): Tile {
  const height = tiles.reduce((sum, tile) => sum + tile.height + gap, -gap);
  return paste(
    Math.max(...tiles.map((tile) => tile.width)),
    height,
    tiles.map((tile, index) => ({
      tile,
      x: 0,
      y: tiles
        .slice(0, index)
        .reduce((sum, { height }) => sum + height + gap, 0),
    })),
  );
}

function paste(
  width: number,
  height: number,
  items: readonly { tile: Tile; x: number; y: number }[],
): Tile {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++)
    pixels.set([...PAPER, 255], pixel * 4);
  for (const { tile, x, y } of items)
    for (let row = 0; row < tile.height; row++)
      pixels.set(
        tile.pixels.subarray(row * tile.width * 4, (row + 1) * tile.width * 4),
        ((y + row) * width + x) * 4,
      );
  return { width, height, pixels };
}

/** Splits a list into rows of at most `length`. */
const rows = <T>(list: readonly T[], length: number) =>
  Array.from({ length: Math.ceil(list.length / length) }, (_, row) =>
    list.slice(row * length, (row + 1) * length),
  );

function png({ width, height, pixels }: Tile): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const frame = Buffer.alloc(body.length + 8);
    frame.writeUInt32BE(data.length, 0);
    body.copy(frame, 4);
    frame.writeUInt32BE(crc32(body), body.length + 4);
    return frame;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // Eight bits per channel, red green blue alpha.
  header.set([8, 6, 0, 0, 0], 8);
  const lines = Buffer.alloc(height * (width * 4 + 1));
  for (let row = 0; row < height; row++)
    lines.set(
      pixels.subarray(row * width * 4, (row + 1) * width * 4),
      row * (width * 4 + 1) + 1,
    );
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(lines)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function report(name: string, hotel: HotelMeasure, judge: boolean) {
  const { min, max } = hotel.box;
  const both = (figure: "area" | "owner" | "raisedOwner", scale = 1) =>
    FRONTS.map((side) =>
      (hotel.sides[side][figure] * scale).toFixed(scale === 1 ? 2 : 0),
    ).join("/");
  console.log(
    [
      name.padEnd(12),
      `${hotel.triangles} triangles`.padEnd(14),
      `${(max.x - min.x).toFixed(2)} x ${(max.z - min.z).toFixed(2)}, ${max.y.toFixed(3)} high`,
      `owner ${both("owner", 100)}% (${both("raisedOwner", 100)}% above the base)`,
      `area ${both("area")}`,
    ].join("  "),
  );
  if (!judge) return;
  for (const [rule, check] of Object.entries(HOTEL_RULES)) {
    const problem = check(hotel);
    if (problem) console.log(`  ! ${rule}: ${problem.join(", ")}`);
  }
}

const { cities, colors, out } = readArguments(process.argv.slice(2));
const { house, hotel: grandHotel } = lotModels();
const models = new Map(cities.map((city) => [city, HOTELS[city]()]));

const realSize = (model: Model, color: string) =>
  beside([
    draw(house, color, "+x", REAL),
    draw(grandHotel, color, "+x", REAL),
    ...FRONTS.map((side) => draw(model, color, side, REAL)),
  ]);
const [first] = colors;
const detailed = (model: Model) =>
  below(
    [
      beside([
        draw(house, first, "+x", 220),
        draw(grandHotel, first, "+x", 220),
        ...(Object.keys(SIDES) as Side[]).map((side) =>
          draw(model, first, side, 220),
        ),
      ]),
      ...rows(colors, 4).map((row) =>
        beside(
          row.map((color) => realSize(model, color)),
          GAP * 3,
        ),
      ),
    ],
    GAP,
  );
const brief = (model: Model) =>
  below([
    beside(FRONTS.map((side) => draw(model, first, side, 160))),
    realSize(model, first),
  ]);
const all = [...models.values()];
const sheet =
  all.length <= 2
    ? below(all.map(detailed), GAP * 2)
    : below(
        rows(all, 4).map((row) => beside(row.map(brief), GAP)),
        GAP,
      );

mkdirSync(dirname(out), { recursive: true });
// Renaming a finished file: nobody ever opens half a picture.
const draft = `${out}.${process.pid}.tmp`;
writeFileSync(draft, png(sheet));
renameSync(draft, out);

report("(house)", measureHotel(house), false);
report("(hotel)", measureHotel(grandHotel), false);
for (const [city, model] of models) report(city, measureHotel(model), true);
console.log(`${out} (${sheet.width} x ${sheet.height})`);
