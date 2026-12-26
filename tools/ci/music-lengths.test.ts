import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  audioUrl,
  MUSIC_LENGTHS,
  type MusicId,
  SOUND_IDS,
  type SoundId,
} from "../../src/client/audio/catalogue.ts";
import { mp3Length, mp3Url } from "../../src/client/audio/mp3.ts";

const read = (url: string) =>
  readFileSync(new URL(`../../public${url}`, import.meta.url));

/** The Duration element that tools/audio/webm.ts writes: milliseconds. */
function lengthOf(id: MusicId | SoundId) {
  const file = read(audioUrl(id));
  const element = Buffer.from("44890100000000000008", "hex");
  const at = file.indexOf(element);
  assert.notEqual(at, -1, `${id} has no length`);
  return file.readDoubleBE(at + element.length);
}

test("the schedule of the music knows how long every piece is", () => {
  for (const [id, length] of Object.entries(MUSIC_LENGTHS))
    assert.ok(Math.abs(lengthOf(id as MusicId) - length) <= 1, id);
});

test("an iPhone plays the same sounds as the others", () => {
  for (const id of [
    ...(Object.keys(MUSIC_LENGTHS) as MusicId[]),
    ...SOUND_IDS,
  ]) {
    const length = mp3Length(
      Uint8Array.from(read(mp3Url(audioUrl(id)))).buffer,
    );
    assert.ok(length, `${id}: run node tools/audio/mp3.ts ${id}`);
    // Longer by the silence that fills the last packet of the .webm, 20 ms.
    const longer = length.sound * 1_000 - lengthOf(id);
    assert.ok(
      longer > -1 && longer < 21,
      `${id}: its MP3 is of another cut, run node tools/audio/mp3.ts ${id}`,
    );
  }
});
