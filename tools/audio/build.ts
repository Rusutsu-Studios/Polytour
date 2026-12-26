// Builds public/assets/audio from the original recordings: trims each one,
// brings them all to the same loudness, encodes them as Opus and writes the
// credits next to them. The originals stay out of the repository; Chromium has
// to be able to read them, so convert an AIFF to WAV first.
//
// Usage: node tools/audio/build.ts [folder of originals] [id ...]
//        (default folder: .local/audio-sources; default ids: all)
//
// It uses the Chromium that Playwright already installs for the e2e tests, so
// there is no audio converter to install.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import {
  type AudioCredit,
  audioUrl,
  LICENSE_LINKS,
  MUSIC,
  type MusicId,
  recordingsOf,
  SOUND_IDS,
  type SoundId,
} from "../../src/client/audio/catalogue.ts";
import { writeWebm } from "./webm.ts";

type Cut = {
  /** Seconds into the original. Silence at both ends is trimmed, background noise is not. */
  start?: number;
  duration?: number;
  fadeIn?: number;
  fadeOut?: number;
  /** Plays a short loop several times, one pass every so many seconds. */
  loop?: { every: number; times: number };
  /**
   * Plays the original named `<id>-opening` first, from its beginning: this one
   * starts over its last ring, `at` seconds in. `level` is how much louder the
   * opening is, in decibels.
   */
  opening?: { at: number; level: number };
};

// One loudness for every file, in LUFS: nothing is louder than the rest by
// accident, and the game alone decides what stands out (src/client/audio/mix.ts).
const LOUDNESS = -20;
const PEAK = -1.5;

const CUTS: Record<MusicId | SoundId, Cut> = {
  "local-forecast-elevator": {},
  "bossa-antigua": {},
  "lobby-time": {},
  // 64 beats at 126 per minute, then a tail that rings over the next pass.
  "bassa-island": { loop: { every: (64 * 60) / 126, times: 4 } },
  "plain-loafer": {},
  "peppy-pepe": {},
  dice: {},
  "step-1": {},
  "step-2": {},
  "step-3": {},
  buy: { duration: 1.6, fadeOut: 0.5 },
  // The first four blows of a hammer on a nail.
  build: { start: 0.74, duration: 1.08, fadeOut: 0.12 },
  sell: { duration: 1.4, fadeOut: 0.25 },
  rent: {},
  salary: { duration: 1.8, fadeOut: 0.5 },
  island: { start: 0.14, duration: 1.06, fadeOut: 0.3 },
  // A cabin chime, then the airliner as it passes right overhead.
  travel: {
    start: 7.6,
    duration: 1.8,
    fadeIn: 0.35,
    fadeOut: 0.68,
    opening: { at: 1.3, level: -1.8 },
  },
  // The first of eight whistles.
  championship: { start: 0.77, duration: 0.6, fadeOut: 0.1 },
  // The first ring, up to just before the second one.
  turn: { start: 0.6, duration: 0.93, fadeOut: 0.4 },
  victory: { start: 0.9, duration: 5, fadeOut: 2 },
};

type Built = {
  chunks: { time: number; data: string }[];
  head: string;
  channels: number;
  frames: number;
  report: Record<"before" | "peakBefore" | "after" | "peakAfter", number>;
};
type Checked = { seconds: number; loudness: number; peak: number };

const [folder = ".local/audio-sources", ...only] = process.argv.slice(2);
const out = "public/assets/audio";
const ids = (Object.keys(CUTS) as (MusicId | SoundId)[]).filter(
  (id) => !only.length || only.includes(id),
);
const isMusic = (id: string): id is MusicId => id in MUSIC;
const originals = new Map(
  readdirSync(folder).map((file) => [basename(file, extname(file)), file]),
);

// A made-up https origin: the audio encoder needs a secure page.
const origin = "https://audio.test";
const browser = await chromium.launch();
async function openPage() {
  const page = await browser.newPage();
  await page.route(`${origin}/**`, (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    if (path === "/")
      return route.fulfill({ contentType: "text/html", body: "" });
    const [, from, file] = path.split("/");
    return route.fulfill({
      body: readFileSync(join(from === "built" ? out : folder, file)),
    });
  });
  await page.goto(origin);
  await page.addScriptTag({ path: "tools/audio/browser.js", type: "module" });
  await page.waitForFunction("window.checkAudio");
  return page;
}

const missing: string[] = [];
async function build(page: Page, id: MusicId | SoundId) {
  const original = originals.get(id);
  const opening = originals.get(`${id}-opening`);
  if (!original) missing.push(id);
  if (CUTS[id].opening && !opening) missing.push(`${id}-opening`);
  if (!original || (CUTS[id].opening && !opening)) return;
  const urlOf = (file: string) => `/original/${encodeURIComponent(file)}`;
  const kind = isMusic(id) ? "music" : "effect";
  const options = {
    ...CUTS[id],
    openingUrl: opening && urlOf(opening),
    kind,
    loudness: LOUDNESS,
    peak: PEAK,
    bitrate: kind === "music" ? 80_000 : 96_000,
  };
  const built = (await page.evaluate(
    `buildAudio(${JSON.stringify(urlOf(original))}, ${JSON.stringify(options)})`,
  )) as Built;
  const file = basename(audioUrl(id));
  writeFileSync(
    join(out, file),
    writeWebm({
      head: Buffer.from(built.head, "base64"),
      channels: built.channels,
      frames: built.frames,
      chunks: built.chunks.map(({ time, data }) => ({
        time,
        data: Buffer.from(data, "base64"),
      })),
    }),
  );
  const checked = (await page.evaluate(
    `checkAudio("/built/${file}", "${kind}")`,
  )) as Checked;
  const { before, peakBefore } = built.report;
  console.log(
    `${file.padEnd(36)} ${before.toFixed(1)} LUFS, peak ${peakBefore.toFixed(1)} dB -> ${checked.loudness.toFixed(1)} LUFS, peak ${checked.peak.toFixed(1)} dB, ${checked.seconds.toFixed(3)} s`,
  );
}
// Three at a time: a long piece takes a few hundred megabytes once decoded.
await Promise.all(
  Array.from({ length: Math.min(3, ids.length) }, async () => {
    const page = await openPage();
    for (let id = ids.shift(); id; id = ids.shift()) await build(page, id);
  }),
);
await browser.close();

const row = ([id, credit]: readonly [string, AudioCredit]) =>
  `| \`${basename(audioUrl(id as MusicId | SoundId))}\` | [${credit.title}](${credit.source}) | ${credit.author} | [${credit.license}](${LICENSE_LINKS[credit.license]}) |`;
const table = (entries: (readonly [string, AudioCredit])[]) =>
  [
    "| File | Original | Author | Licence |",
    "| --- | --- | --- | --- |",
    ...entries.map(row),
  ].join("\n");
writeFileSync(
  join(out, "CREDITS.md"),
  `# Audio credits

Generated by \`tools/audio/build.ts\` from \`src/client/audio/catalogue.ts\`; edit
those, not this file. The game shows the same credits in Settings, Audio.

Every file was modified: trimmed, brought to the same loudness and re-encoded
as Opus. Beside each \`.webm\` is the same sound as an MP3, made from it by
\`tools/audio/mp3.ts\` for iPhones and iPads; its credit is the same.

## Music

Music by Kevin MacLeod (incompetech.com), licensed under Creative Commons: By
Attribution 4.0, <https://creativecommons.org/licenses/by/4.0/>. This credit has
to stay visible in the game. "Bassa Island Game Loop" is repeated four times.

${table(Object.entries(MUSIC))}

## Sound effects

Public domain dedication (CC0): no credit is required, these are given anyway.

${table(SOUND_IDS.flatMap((id) => recordingsOf(id).map((credit) => [id, credit] as const)))}
`,
);
console.log("\nRun node tools/audio/mp3.ts for the files of iPhones.");
if (missing.length)
  console.log(`\nNo original in ${folder} for: ${missing.join(", ")}`);
