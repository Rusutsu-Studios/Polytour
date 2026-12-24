// Sculpts the pieces the players choose from and writes what the game needs:
//   src/client/scene/pawns/pieces.bin       every piece as a light mesh, for the board
//   src/client/scene/pawns/reflections.png  the gloss of the lacquer and the gold
//   public/assets/pawns/<piece>-<place>.webp  a portrait in each player's colour
//
// Usage: pnpm exec tsx tools/pawns/build.ts            every piece
//        pnpm exec tsx tools/pawns/build.ts car cat    these; the others as last built
//        pnpm exec tsx tools/pawns/build.ts --look plane rocket
//
// `--look` changes nothing in the game: it draws pieces from the front, the side and
// the back, into .local/pawns/<piece>-<side>.png.
// figures/ also holds pieces the game does not use yet; one joins the others once
// it is in PAWNS (src/shared/board/pawns.ts) with a name in ui/board-display.ts.
//
// Each piece is sculpted in its own process, a few at a time. The pictures come
// from the Chromium that Playwright installs for the e2e tests.

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { chromium } from "@playwright/test";
import { MeshoptSimplifier } from "meshoptimizer";
import { CAMERA_OFFSET } from "../../src/client/scene/board-layout.js";
import {
  BRIGHTEST,
  CURVE,
  REFLECTIONS,
  ROUND,
} from "../../src/client/scene/pawns/lacquer.js";
import {
  hollow,
  METALS,
  metalFor,
  SLOTS,
  slotColor,
} from "../../src/client/scene/pawns/paint.js";
import { type Heading, STEPS } from "../../src/client/scene/pawns/pieces.js";
import { AMBIENT, SUN } from "../../src/client/scene/toon.js";
import { PLAYER_COLORS } from "../../src/client/ui/player-colors.js";
import { PAWNS } from "../../src/shared/board/index.js";
import { base } from "./figures/base.ts";
import { finish, type Mesh, type Piece, surface } from "./mesh.ts";
import { turn, union } from "./sdf.ts";

/** Fineness of the sculpture, in hundredths of a unit of the board. */
const CELL = 0.42;
/** Triangles of a piece on the board, then in its portrait. */
const LIGHT = 2600;
const FINE = 60_000;
/** Pixels of a portrait, and of each picture in reflections.png. */
const PORTRAIT = 384;
const REFLECTION = 128;
/** How much of the studio shows in the pieces on the board. */
const STUDIO = 0.62;

const WORK = ".local/pawns";
const SCENE = "src/client/scene/pawns";
const PORTRAITS = "public/assets/pawns";
const meshFile = (name: string) => `${WORK}/meshes/${name}.json`;
type Sculpted = { light: Mesh[]; fine: Mesh[] };
const sculpted = (name: string): Sculpted =>
  JSON.parse(readFileSync(meshFile(name), "utf8"));

async function sculpt(name: string) {
  const start = performance.now();
  const file = new URL(`./figures/${name}.ts`, import.meta.url);
  if (!existsSync(file)) throw new Error(`No such piece: ${name}`);
  const { default: figure }: { default: { pieces: Piece[]; yaw: number } } =
    await import(file.href);
  const parts = [
    ...figure.pieces.map((part) => ({
      ...part,
      sdf: turn(part.sdf, 0, figure.yaw),
    })),
    ...base,
  ];
  const whole = union(...parts.map(({ sdf }) => sdf));
  const total = parts.reduce((sum, { weight = 1 }) => sum + weight, 0);
  await MeshoptSimplifier.ready;
  const result: Sculpted = { light: [], fine: [] };
  for (const { slot, sdf, weight = 1 } of parts) {
    const { position, index } = surface(sdf, CELL);
    const simplified = (triangles: number) => {
      const corners = Math.round((triangles * weight) / total) * 3;
      const [light] = MeshoptSimplifier.simplify(
        index,
        position,
        3,
        Math.min(index.length, corners),
        1,
        ["LockBorder"],
      );
      return finish(slot, sdf, whole, position, light);
    };
    result.light.push(simplified(LIGHT));
    result.fine.push(simplified(FINE));
  }
  writeFileSync(meshFile(name), JSON.stringify(result));
  const seconds = (performance.now() - start) / 1000;
  console.log(`${name}: sculpted in ${seconds.toFixed(1)} s`);
}

/** Every piece in one file, as `readPieces` reads it. */
function pack() {
  const heading: [(typeof PAWNS)[number], number, number][] = [];
  const bodies: Buffer[] = [];
  for (const pawn of PAWNS) {
    const position: number[] = [];
    const normal: number[] = [];
    const open: number[] = [];
    const slot: number[] = [];
    const index: number[] = [];
    for (const mesh of sculpted(pawn).light) {
      const first = open.length;
      index.push(...mesh.index.map((corner) => corner + first));
      position.push(...mesh.position.map((at) => (at / 100) * STEPS));
      normal.push(...mesh.normal.map((part) => part * 127));
      open.push(...mesh.open.map((share) => share * 255));
      slot.push(...mesh.open.map(() => SLOTS.indexOf(mesh.slot)));
    }
    heading.push([pawn, open.length, index.length]);
    for (const list of [
      Int16Array.from(position, Math.round),
      Uint16Array.from(index),
      Int8Array.from(normal, Math.round),
      Uint8Array.from(open, Math.round),
      Uint8Array.from(slot),
    ])
      bodies.push(Buffer.from(list.buffer));
  }
  const title = Buffer.from(JSON.stringify(heading satisfies Heading));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(title.length);
  const file = Buffer.concat([length, title, ...bodies]);
  writeFileSync(`${SCENE}/pieces.bin`, file);
  console.log(`pieces.bin: ${(file.length / 1000).toFixed(0)} kB`);
}

/** A page with three.js and studio.js, served from here without a server. */
async function openStudio() {
  const browser = await chromium.launch({
    channel: "chromium",
    args: ["--enable-gpu", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage();
  page.on("pageerror", (error) => console.error(error));
  const three = new URL("../../node_modules/three/build/", import.meta.url);
  const imports = { three: "/three/three.module.js" };
  await page.route("http://studio.test/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/")
      return route.fulfill({
        contentType: "text/html",
        body: `<script type="importmap">${JSON.stringify({ imports })}</script>
<script type="module" src="/studio.js"></script>`,
      });
    const file = pathname.startsWith("/three/")
      ? new URL(pathname.slice("/three/".length), three)
      : new URL(`.${pathname}`, import.meta.url);
    return route.fulfill({
      contentType: "text/javascript",
      body: readFileSync(file, "utf8"),
    });
  });
  await page.goto("http://studio.test/");
  await page.waitForFunction("window.reflections");
  /** Calls a function of studio.js; pictures come back as data addresses. */
  const call = (name: string, ...options: unknown[]) =>
    page.evaluate(
      ([name, options]) =>
        (
          globalThis as unknown as Record<
            string,
            (...options: unknown[]) => string
          >
        )[name](...options),
      [name, options] as const,
    );
  const picture = async (name: string, ...options: unknown[]) =>
    Buffer.from((await call(name, ...options)).split(",")[1], "base64");
  const addPiece = (name: string) =>
    call(
      "addPiece",
      name,
      sculpted(name).fine.map((mesh) => ({
        ...mesh,
        light: mesh.open.map(hollow),
      })),
    );
  return { close: () => browser.close(), picture, addPiece };
}

const looks = (name: string, owner: string) => ({
  name,
  paints: Object.fromEntries(
    SLOTS.map((slot) => [slot, `#${slotColor(slot, owner).getHexString()}`]),
  ),
  trims: METALS[metalFor(owner)],
  size: 600,
  span: 98,
});

const words = process.argv.slice(2);
if (words[0] === "--sculpt") await sculpt(words[1]);
else {
  const looking = words[0] === "--look";
  const named = looking ? words.slice(1) : words;
  mkdirSync(`${WORK}/meshes`, { recursive: true });
  mkdirSync(PORTRAITS, { recursive: true });
  const queue = [
    ...new Set([
      ...(named.length ? named : PAWNS),
      ...(looking ? [] : PAWNS.filter((pawn) => !existsSync(meshFile(pawn)))),
    ]),
  ];
  const wanted = [...queue];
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

  const studio = await openStudio();
  if (looking)
    for (const name of wanted) {
      await studio.addPiece(name);
      for (const [side, yaw] of [
        ["front", 0],
        ["side", 90],
        ["back", 180],
      ] as const)
        writeFileSync(
          `${WORK}/${name}-${side}.png`,
          await studio.picture("look", {
            ...looks(name, PLAYER_COLORS[0]),
            yaw,
          }),
        );
    }
  else {
    pack();
    writeFileSync(
      `${SCENE}/reflections.png`,
      await studio.picture("reflections", {
        view: CAMERA_OFFSET,
        ambient: AMBIENT,
        sun: SUN,
        strength: STUDIO,
        metals: REFLECTIONS.slice(2).map(
          (metal) => METALS[metal as keyof typeof METALS],
        ),
        side: REFLECTION,
        round: ROUND,
        brightest: BRIGHTEST,
        curve: CURVE,
      }),
    );
    for (const name of wanted) {
      await studio.addPiece(name);
      for (const [place, owner] of PLAYER_COLORS.entries())
        writeFileSync(
          `${PORTRAITS}/${name}-${place}.webp`,
          await studio.picture("portrait", looks(name, owner), PORTRAIT),
        );
    }
  }
  await studio.close();
}
