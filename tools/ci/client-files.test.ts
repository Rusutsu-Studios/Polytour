import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { sep } from "node:path";
import { test } from "node:test";
import { cacheControl, cacheProblems } from "./client-files.ts";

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
