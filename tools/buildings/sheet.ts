// Draws one or more buildings into one PNG, to judge them without starting the game:
// enlarged and at their real size on a 1280 x 720 screen, in the owners' colours, next
// to a house and the grand hotel. It also prints each building's figures and, for a
// Hotel, the rules it breaks (the ones buildings.test.ts enforces). It reads the game's
// own files: run build.ts first.
//
// Usage: pnpm exec tsx tools/buildings/sheet.ts tokyo
//        pnpm exec tsx tools/buildings/sheet.ts tokyo --colors all
//        pnpm exec tsx tools/buildings/sheet.ts lyon house-france --colors 2,5,#ff8800
//        pnpm exec tsx tools/buildings/sheet.ts all
//
// The file is .local/buildings/<names>.png, or the path after --out. Its name follows
// from the arguments, so people drawing different buildings at the same time never
// overwrite each other.
//
// One or two buildings, for each one:
//   enlarged: house, grand hotel, then the building from +x, -x, back +x, back -x;
//   real size, per colour: house, grand hotel, the building from +x and -x.
// More buildings: four per row, each from +x and -x, enlarged above and real size
// below (house, grand hotel, +x, -x).

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { readBuildings } from "../../src/client/scene/buildings/buildings.js";
import {
  BUILDING_NAMES,
  type BuildingName,
  HOTEL_CITIES,
} from "../../src/client/scene/buildings/cities.js";
import {
  FRONTS,
  HOTEL_RULES,
  measure,
  SIDES,
} from "../../src/client/scene/buildings/measure.js";
import {
  buildingView,
  drawBuilding,
  type Picture,
  readLight,
} from "../../src/client/scene/buildings/picture.js";
import { readPng } from "../../src/client/scene/buildings/png.js";
import { PLAYER_COLORS } from "../../src/client/ui/player-colors.js";

const SCENE = "src/client/scene";
const fileOf = (path: string) => new Uint8Array(readFileSync(path)).buffer;
const buildings = await readBuildings(
  fileOf(`${SCENE}/buildings/buildings.bin`),
);
const gloss = await readPng(fileOf(`${SCENE}/pawns/reflections.png`));
const light = readLight(gloss.pixels, gloss.width, gloss.height);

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

const LIST = `Buildings: ${BUILDING_NAMES.join(" ")}`;

function readArguments(words: string[]) {
  const names: BuildingName[] = [];
  let colors: readonly string[] = PLAYER_COLORS.slice(0, 4);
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
          ? PLAYER_COLORS
          : value.split(",").map((color) => {
              if (/^#[0-9a-f]{6}$/i.test(color)) return color;
              return (
                PLAYER_COLORS[Number(color) - 1] ??
                fail(`Unknown colour ${color}: use 1-8 or #rrggbb.`)
              );
            });
    } else if (word === "all") {
      names.push(...BUILDING_NAMES);
    } else {
      const known = BUILDING_NAMES.find((name) => name === word);
      names.push(known ?? fail(`No building "${word}". ${LIST}`));
    }
  }
  if (!names.length) fail(`Name a building, or all. ${LIST}`);
  const unique = [...new Set(names)];
  const title =
    unique.length === BUILDING_NAMES.length ? "all" : unique.join("+");
  return {
    names: unique,
    colors,
    out: resolve(out || `.local/buildings/${title}${label}.png`),
  };
}

/** Draws finer than asked, then averages: the board's antialiasing. */
function draw(
  name: BuildingName,
  color: string,
  side: Side,
  scale: number,
): Tile {
  const fine = scale === REAL ? 4 : 2;
  const view = buildingView(SIDES[side], scale);
  const { width, height } = view;
  const large = drawBuilding(
    buildings[name],
    color,
    {
      ...view,
      scale: scale * fine,
      width: width * fine,
      height: height * fine,
    },
    light,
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

function report(name: BuildingName) {
  const hotel = measure(buildings[name]);
  const { min, max } = hotel;
  const both = (figure: "area" | "owner" | "raisedOwner", scale = 1) =>
    FRONTS.map((side) =>
      (hotel.sides[side][figure] * scale).toFixed(scale === 1 ? 2 : 0),
    ).join("/");
  console.log(
    [
      name.padEnd(18),
      `${hotel.triangles} triangles`.padEnd(14),
      `${(max[0] - min[0]).toFixed(2)} x ${(max[2] - min[2]).toFixed(2)}, ${max[1].toFixed(3)} high`,
      `owner ${both("owner", 100)}% (${both("raisedOwner", 100)}% above the base)`,
      `area ${both("area")}`,
    ].join("  "),
  );
  if (!(name in HOTEL_CITIES)) return;
  for (const [rule, check] of Object.entries(HOTEL_RULES)) {
    const problem = check(hotel);
    if (problem) console.log(`  ! ${rule}: ${problem.join(", ")}`);
  }
}

const { names, colors, out } = readArguments(process.argv.slice(2));

/** What every building is judged against. */
const reference = (color: string, scale: number) =>
  (["house-france", "hotel"] as const).map((name) =>
    draw(name, color, "+x", scale),
  );
const realSize = (name: BuildingName, color: string) =>
  beside([
    ...reference(color, REAL),
    ...FRONTS.map((side) => draw(name, color, side, REAL)),
  ]);
const [first] = colors;
const detailed = (name: BuildingName) =>
  below(
    [
      beside([
        ...reference(first, 220),
        ...(Object.keys(SIDES) as Side[]).map((side) =>
          draw(name, first, side, 220),
        ),
      ]),
      ...rows(colors, 4).map((row) =>
        beside(
          row.map((color) => realSize(name, color)),
          GAP * 3,
        ),
      ),
    ],
    GAP,
  );
const brief = (name: BuildingName) =>
  below([
    beside(FRONTS.map((side) => draw(name, first, side, 160))),
    realSize(name, first),
  ]);
const sheet =
  names.length <= 2
    ? below(names.map(detailed), GAP * 2)
    : below(
        rows(names, 4).map((row) => beside(row.map(brief), GAP)),
        GAP,
      );

mkdirSync(dirname(out), { recursive: true });
// Renaming a finished file: nobody ever opens half a picture.
const draft = `${out}.${process.pid}.tmp`;
writeFileSync(draft, png(sheet));
renameSync(draft, out);

for (const name of names) report(name);
console.log(`${out} (${sheet.width} x ${sheet.height})`);
