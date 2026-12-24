// Sculpts every building of the board and writes what the game needs:
//   src/client/scene/buildings/buildings.bin   each one as a light mesh
//
// Usage: pnpm exec tsx tools/buildings/build.ts             every building
//        pnpm exec tsx tools/buildings/build.ts milan rome  these; the others as last built
//
// Then judge them with sheet.ts, which draws them like the game does.
//
// figures/ builds each one from the blocks of kit.ts, sculpt.ts works out its soft
// shadows, and here it loses the triangles nobody would miss. A building is sculpted
// in its own process, a few at a time, and only again once it has changed.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import {
  fold,
  type Heading,
  SHADES,
  STEPS,
} from "../../src/client/scene/buildings/buildings.js";
import {
  BUILDING_NAMES,
  type BuildingName,
  HOTEL_CITIES,
} from "../../src/client/scene/buildings/cities.js";
import { SLOTS } from "../../src/client/scene/buildings/paint.js";
import { FIGURES } from "./figures/index.ts";
import { Kit } from "./kit.ts";
import { type Sculpted, sculpt } from "./sculpt.ts";

/**
 * The largest change simplifying may make, as a share of the whole building. A small
 * one takes up fewer pixels, and up to three of them stand on a lot.
 */
const CHANGE = { large: 0.004, small: 0.006 };
/** How much a turned face, a lost shadow and another paint count in that change. */
const WEIGHTS = [0.1, 0.1, 0.1, 0.25, 4];
/** Nothing looks at the board from below: a face turned down this far is never seen. */
const DOWN = -0.9;

const WORK = ".local/buildings/meshes";
const TARGET = "src/client/scene/buildings/buildings.bin";
const meshFile = (name: string) => `${WORK}/${name}.json`;

const isBuilding = (word: string): word is BuildingName => word in FIGURES;

function sculptOne(name: BuildingName) {
  const start = performance.now();
  const kit = new Kit();
  FIGURES[name](kit);
  const hash = createHash("sha1")
    .update(
      readFileSync(fileURLToPath(new URL("./sculpt.ts", import.meta.url))),
    )
    .update(JSON.stringify(kit.parts))
    .digest("hex");
  const file = meshFile(name);
  if (existsSync(file) && JSON.parse(readFileSync(file, "utf8")).hash === hash)
    return;
  const mesh = sculpt(kit);
  writeFileSync(file, JSON.stringify({ hash, ...mesh }));
  const seconds = (performance.now() - start) / 1000;
  console.log(
    `${name}: ${mesh.index.length / 3} triangles in ${seconds.toFixed(1)} s`,
  );
}

/** The mesh the game shows: fewer triangles, corners in the order they are used. */
function lighten(name: BuildingName) {
  const mesh: Sculpted = JSON.parse(readFileSync(meshFile(name), "utf8"));
  const corners = mesh.slot.length;
  const slot = mesh.slot.map((at) => SLOTS.indexOf(mesh.slots[at]));
  const look = new Float32Array(corners * WEIGHTS.length);
  for (let corner = 0; corner < corners; corner++)
    look.set(
      [
        ...mesh.normal.slice(corner * 3, corner * 3 + 3),
        mesh.open[corner],
        slot[corner],
      ],
      corner * WEIGHTS.length,
    );
  const large = name in HOTEL_CITIES || name === "hotel" || name === "landmark";
  const [light] = MeshoptSimplifier.simplifyWithAttributes(
    Uint32Array.from(mesh.index),
    Float32Array.from(mesh.position),
    3,
    look,
    WEIGHTS.length,
    WEIGHTS,
    null,
    // As few triangles as that change allows.
    0,
    large ? CHANGE.large : CHANGE.small,
    ["Prune"],
  );
  const index = light.filter((_, use) => {
    const first = use - (use % 3);
    return light
      .subarray(first, first + 3)
      .some((corner) => mesh.normal[corner * 3 + 1] > DOWN);
  });
  const [order, kept] = MeshoptEncoder.reorderMesh(index, true, true);
  const from = new Uint32Array(kept);
  for (const [corner, to] of order.entries()) if (to < kept) from[to] = corner;
  return {
    index,
    corners: kept,
    take: (list: readonly number[], size = 1, axis = 0) =>
      Array.from(from, (corner) => list[corner * size + axis]),
    mesh: { ...mesh, slot },
  };
}

/** Every building in one file, as `readBuildings` reads it. */
function pack() {
  const heading: [BuildingName, number, number][] = [];
  const rows: Buffer[] = [];
  /** Writes the change from each figure to the next, a byte or two wide. */
  const row = (figures: readonly number[], wide = false) => {
    const spare = wide ? 16 : 24;
    const bytes = Buffer.alloc(figures.length * (wide ? 2 : 1));
    let last = 0;
    for (const [place, figure] of figures.entries()) {
      const value = Math.round(figure);
      // A change that leaves the range comes back in from its other end.
      const change = ((value - last) << spare) >> spare;
      const folded = fold(change);
      bytes[place] = folded & 255;
      if (wide) bytes[figures.length + place] = folded >> 8;
      last = value;
    }
    rows.push(bytes);
  };
  let triangles = 0;
  for (const name of BUILDING_NAMES) {
    const { index, corners, take, mesh } = lighten(name);
    heading.push([name, corners, index.length]);
    triangles += index.length / 3;
    for (const axis of [0, 1, 2])
      row(
        take(mesh.position, 3, axis).map((at) => (at / 100) * STEPS),
        true,
      );
    for (const axis of [0, 1, 2])
      row(take(mesh.normal, 3, axis).map((share) => share * SHADES));
    row(take(mesh.open).map((share) => share * SHADES));
    row(take(mesh.slot));
    row([...index], true);
    console.log(
      `${name.padEnd(18)} ${mesh.index.length / 3} -> ${index.length / 3} triangles, ${corners} corners`,
    );
  }
  const title = Buffer.from(JSON.stringify(heading satisfies Heading));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(title.length);
  const whole = Buffer.concat([length, title, ...rows]);
  const file = gzipSync(whole, { level: 9 });
  // The same buildings give the same file on every computer.
  file[9] = 255;
  writeFileSync(TARGET, file);
  console.log(
    `buildings.bin: ${triangles} triangles, ${Math.round(whole.length / 1000)} kB packed into ${Math.round(file.length / 1000)} kB`,
  );
}

const words = process.argv.slice(2);
const unknown = words.filter(
  (word) => word !== "--sculpt" && !isBuilding(word),
);
if (unknown.length) {
  console.error(
    `No building "${unknown[0]}". Buildings: ${BUILDING_NAMES.join(" ")}`,
  );
  process.exit(1);
}
if (words[0] === "--sculpt") sculptOne(words[1] as BuildingName);
else {
  mkdirSync(WORK, { recursive: true });
  const queue = BUILDING_NAMES.filter(
    (name) =>
      !words.length || words.includes(name) || !existsSync(meshFile(name)),
  );
  const work = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const run = [...process.execArgv, process.argv[1], "--sculpt", name];
      const code = await new Promise((done) =>
        spawn(process.execPath, run, { stdio: "inherit" }).on("exit", done),
      );
      if (code !== 0) throw new Error(`${name} could not be sculpted.`);
    }
  };
  const together = Math.max(2, Math.floor(availableParallelism() * 0.6));
  await Promise.all(Array.from({ length: together }, work));
  await MeshoptSimplifier.ready;
  await MeshoptEncoder.ready;
  pack();
}
