import { describe, expect, it } from "vitest";
import { MUSIC_LENGTHS, type MusicId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";
import { airingAt, PLAYLISTS } from "./timeline.js";

const NOW = Date.UTC(2026, 11, 25, 12);

/** The pieces that follow each other from this time on. */
function programme(count: number, from = NOW) {
  const airings = [airingAt("game", from).current];
  while (airings.length < count) {
    const { startsAt } = airings.at(-1) ?? { startsAt: from };
    airings.push(airingAt("game", startsAt).next);
  }
  return airings;
}

describe("the schedule of the music", () => {
  it("follows on: each piece starts over the end of the one before", () => {
    const airings = programme(200);
    for (const [index, { id, startsAt }] of airings.entries()) {
      const next = airings[index + 1];
      if (!next) break;
      expect(next.startsAt).toBe(
        startsAt + MUSIC_LENGTHS[id] - AUDIO_TIMING.crossfade,
      );
      expect(airingAt("game", startsAt).current).toEqual({ id, startsAt });
      expect(airingAt("game", next.startsAt - 1).current).toEqual({
        id,
        startsAt,
      });
      expect(airingAt("game", next.startsAt).current).toEqual(next);
    }
  });

  it("goes through every piece before a repeat, never the same twice running", () => {
    const ids = programme(1_000).map(({ id }) => id);
    for (let index = 1; index < ids.length; index++)
      expect(ids[index]).not.toBe(ids[index - 1]);
    const rounds = new Set<string>();
    const size = PLAYLISTS.game.length;
    // The first round heard from its beginning.
    const first = ids.findIndex(
      (_, index) => new Set(ids.slice(index, index + size)).size === size,
    );
    for (const id of PLAYLISTS.game)
      expect(ids.filter((other) => other === id).length).toBeGreaterThan(195);
    for (let index = first; index + size <= ids.length; index += size)
      rounds.add(ids.slice(index, index + size).join());
    expect(rounds.size).toBeGreaterThan(20);
  });

  it("repeats the only piece of the lobby", () => {
    const id: MusicId = "local-forecast-elevator";
    const { current, next } = airingAt("lobby", NOW);
    expect(current.id).toBe(id);
    expect(next).toEqual({
      id,
      startsAt: current.startsAt + MUSIC_LENGTHS[id] - AUDIO_TIMING.crossfade,
    });
  });
});
