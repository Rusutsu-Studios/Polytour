import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  audioUrl,
  MUSIC_LENGTHS,
  type MusicId,
} from "../../src/client/audio/catalogue.ts";

/** The Duration element that tools/audio/webm.ts writes: milliseconds. */
function lengthOf(id: MusicId) {
  const file = readFileSync(
    new URL(`../../public${audioUrl(id)}`, import.meta.url),
  );
  const element = Buffer.from("44890100000000000008", "hex");
  const at = file.indexOf(element);
  assert.notEqual(at, -1, `${id} has no length`);
  return file.readDoubleBE(at + element.length);
}

test("the schedule of the music knows how long every piece is", () => {
  for (const [id, length] of Object.entries(MUSIC_LENGTHS))
    assert.ok(Math.abs(lengthOf(id as MusicId) - length) <= 1, id);
});
