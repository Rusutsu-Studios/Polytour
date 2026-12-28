// Makes the MP3 of each finished file of public/assets/audio, for iPhones and
// iPads: see docs/ANIMATION.md, Sound. It needs only the .webm files, not the
// originals, and an ffmpeg with libmp3lame. Run it after tools/audio/build.ts;
// tools/ci/music-lengths.test.ts fails when a file and its MP3 differ in length.
//
// Usage: node tools/audio/mp3.ts [id ...]   (default: all)

import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import { join } from "node:path";
import {
  audioUrl,
  MUSIC,
  type MusicId,
  SOUND_IDS,
  type SoundId,
} from "../../src/client/audio/catalogue.ts";
import { MUSIC_RATE, mp3Url } from "../../src/client/audio/mp3.ts";

const only = process.argv.slice(2);
const pieces = Object.keys(MUSIC) as MusicId[];
const fileOf = (url: string) => join("public", url);

/** At 96 kbps nothing is left above 16 kHz: a lower rate serves the rest better. */
const MUSIC_FORMAT = ["-ar", String(MUSIC_RATE), "-b:a", "96k"];
const EFFECT_BITRATES: Record<number, string> = { 1: "96k", 2: "128k" };

const channelsOf = (file: string) =>
  Number(
    execFileSync(
      "ffprobe",
      `-v error -show_entries stream=channels -of csv=p=0 ${file}`.split(" "),
    ),
  );

for (const id of [...pieces, ...SOUND_IDS] as (MusicId | SoundId)[]) {
  if (only.length && !only.includes(id)) continue;
  const from = fileOf(audioUrl(id));
  const to = fileOf(mp3Url(audioUrl(id)));
  execFileSync("ffmpeg", [
    ..."-v error -y -i".split(" "),
    from,
    // The first frame says how much silence the encoder adds: players remove it.
    ..."-map_metadata -1 -fflags +bitexact -id3v2_version 0 -write_xing 1".split(
      " ",
    ),
    ..."-c:a libmp3lame -compression_level 0".split(" "),
    ...(id in MUSIC
      ? MUSIC_FORMAT
      : ["-b:a", EFFECT_BITRATES[channelsOf(from)] ?? "128k"]),
    to,
  ]);
  console.log(`${to}: ${statSync(to).size} bytes`);
}
