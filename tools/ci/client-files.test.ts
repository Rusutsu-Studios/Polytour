import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { sep } from "node:path";
import { test } from "node:test";
import {
  cacheControl,
  cacheProblems,
  fontProblems,
  toasterProblems,
} from "./client-files.ts";

const HEADERS = readFileSync("public/_headers", "utf8");
const YEAR = "public, max-age=31536000, immutable";
const ASK = "public, max-age=0, must-revalidate";

test("keeps the files with a hash for a year, and nothing else", () => {
  assert.equal(cacheControl(HEADERS, "/assets/index-D3oioeY7.js"), YEAR);
  assert.equal(cacheControl(HEADERS, "/assets/pawns/car-0.webp"), ASK);
  assert.equal(cacheControl(HEADERS, "/assets/audio/dice.webm"), ASK);
  // No rule: Cloudflare's own value, which is the one of the pawns.
  for (const address of ["/", "/favicon.svg", "/connection-probe.txt"])
    assert.equal(cacheControl(HEADERS, address), "");
});

test("finds the values that Cloudflare would join", () => {
  const joined = HEADERS.replaceAll("  ! Cache-Control\n", "");
  assert.equal(cacheControl(joined, "/assets/pawns/a.webp"), `${YEAR}, ${ASK}`);
});

test("every file of public/ is asked for again", () => {
  const files = readdirSync("public", { recursive: true, encoding: "utf8" })
    .filter((name) => name.includes("."))
    .map((name) => name.replaceAll(sep, "/"));
  assert.ok(files.includes("assets/audio/music-local-forecast-elevator.webm"));
  assert.deepEqual(cacheProblems(files, new Set(files), HEADERS), []);
});

test("refuses a name that does not change with its content", () => {
  // The last word has eight letters, like a hash.
  const music = "assets/music-local-forecast-elevator.webm";
  assert.equal(cacheProblems([music], new Set([music]), HEADERS).length, 1);
  assert.equal(cacheProblems(["assets/app.js"], new Set(), HEADERS).length, 1);
  assert.deepEqual(
    cacheProblems(
      ["index.html", "assets/a-D3oio_-7.js", "assets/pawns/car-0.webp"],
      new Set(["assets/pawns/car-0.webp"]),
      HEADERS,
    ),
    [],
  );
});

test("a build whose files are no longer kept is refused", () => {
  const file = "assets/index-D3oioeY7.js";
  assert.equal(cacheProblems([file], new Set(), "").length, 1);
});

const SCRIPTS = new Map([
  [
    "index-1.js",
    'import{a}from"./page-1.js";import("./BoardScene-1.js"),import(`./LotImage-1.js`)',
  ],
  ["page-1.js", ""],
  ["BoardScene-1.js", 'import"./scene-1.js";'],
  ["LotImage-1.js", 'import"./core-1.js";'],
  ["core-1.js", 'warn("WebGLRenderer")'],
  ["scene-1.js", 'import"./core-1.js";"THREE.WebGLRenderer: R3F: GSAP target"'],
]);

test("Toaster fetches no code of the 3D scene", () => {
  assert.deepEqual(toasterProblems(SCRIPTS, "index-1.js"), []);
});

test("follows what the pictures of the lots bring along", () => {
  const merged = new Map(SCRIPTS).set("core-1.js", 'import"./scene-1.js";');
  const problems = toasterProblems(merged, "index-1.js");
  assert.equal(problems.length, 3);
  assert.match(
    problems[0] ?? "",
    /index-1\.js > LotImage-1\.js > core-1\.js > scene-1\.js$/,
  );
});

test("says when it can no longer recognise a library", () => {
  const renamed = new Map(SCRIPTS).set("scene-1.js", "R3F: GSAP target");
  assert.match(
    toasterProblems(renamed, "index-1.js")[0] ?? "",
    /No file holds/,
  );
});

test("does not pass without a first script to follow", () => {
  for (const entry of ["", "main-1.js"])
    assert.equal(toasterProblems(SCRIPTS, entry).length, 1);
});

const CSS =
  "src:url(/assets/n-latin-ext-wght-1.woff2)src:url(/assets/n-latin-wght-2.woff2)src:url(/assets/l-latin-400-3.woff2)";
const link = (name: string, more = " crossorigin") =>
  `<link rel="preload" as="font"${more} href="/assets/${name}.woff2">`;

test("asks ahead for the Latin fonts of the styles only", () => {
  const both = link("n-latin-wght-2") + link("l-latin-400-3");
  assert.deepEqual(fontProblems(both, CSS), []);
  for (const html of [
    "",
    link("n-latin-wght-2"),
    both + link("n-latin-ext-wght-1"),
    both + link("n-latin-wght-2"),
    link("n-latin-wght-old") + link("l-latin-400-3"),
    link("n-latin-wght-2", "") + link("l-latin-400-3"),
  ])
    assert.equal(fontProblems(html, CSS).length, 1, html);
  assert.equal(fontProblems("", "").length, 1);
});

test("asks for the fonts without holding the first paint", () => {
  const both = link("n-latin-wght-2") + link("l-latin-400-3");
  assert.deepEqual(fontProblems(`<head></head><body>${both}</body>`, CSS), []);
  assert.equal(
    fontProblems(`<head>${both}</head><body></body>`, CSS).length,
    1,
  );
});
