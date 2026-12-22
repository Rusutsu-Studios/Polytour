import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";
import { MusicPlayer, type MusicTrack, PLAYLISTS } from "./music.js";

const LENGTH = 60_000;

function setup() {
  const opened: {
    id: MusicId;
    gain: number;
    playing: boolean;
    unloaded: boolean;
    fades: number[];
    fail: () => void;
  }[] = [];
  let seed = 1;
  const player = new MusicPlayer({
    open: (id, onFailure): MusicTrack => {
      let position = 0;
      let since = 0;
      const track = {
        id,
        gain: 0,
        playing: false,
        unloaded: false,
        fades: [] as number[],
        fail: onFailure,
      };
      opened.push(track);
      return {
        play: () => {
          track.playing = true;
          since = Date.now();
        },
        pause: () => {
          position += Date.now() - since;
          track.playing = false;
        },
        fade: (gain, duration) => {
          track.gain = gain;
          track.fades.push(duration);
        },
        remaining: () =>
          track.playing ? LENGTH - position - (Date.now() - since) : null,
        unload: () => {
          track.unloaded = true;
          track.playing = false;
        },
      };
    },
    after: (delay, callback) => {
      const timer = setTimeout(callback, delay);
      return () => clearTimeout(timer);
    },
    random: () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return seed / 2_147_483_647;
    },
  });
  player.setGain(0.2);
  return {
    player,
    opened,
    audible: () => opened.filter(({ playing, gain }) => playing && gain > 0),
  };
}

describe("background music", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("plays the elevator piece in the lobby and crossfades into the match", () => {
    const { player, opened, audible } = setup();
    player.setScene("lobby");
    expect(opened).toEqual([]);
    player.setActive(true);
    expect(opened.map(({ id }) => id)).toEqual(["local-forecast-elevator"]);
    player.setScene("game");
    expect(opened).toHaveLength(2);
    expect(PLAYLISTS.game).toContain(opened[1]?.id);
    // Both still sound while one leaves and the other comes in.
    expect(opened[0]).toMatchObject({ playing: true, gain: 0 });
    expect(opened[0]?.fades.at(-1)).toBe(AUDIO_TIMING.sceneFade);
    vi.advanceTimersByTime(AUDIO_TIMING.sceneFade);
    expect(opened[0]?.unloaded).toBe(true);
    expect(audible()).toHaveLength(1);
    player.setScene("lobby");
    expect(opened[2]?.id).toBe("local-forecast-elevator");
  });

  it("goes through every piece before a repeat, never the same twice running", () => {
    const { player, opened, audible } = setup();
    player.setScene("game");
    player.setActive(true);
    for (let index = 0; index < 60; index++) {
      vi.advanceTimersByTime(LENGTH / 4);
      expect(audible()).toHaveLength(1);
    }
    const ids = opened.map(({ id }) => id);
    expect(ids.length).toBeGreaterThan(12);
    expect(new Set(ids.slice(0, 5)).size).toBe(5);
    expect(new Set(ids.slice(5, 10)).size).toBe(5);
    for (let index = 1; index < ids.length; index++)
      expect(ids[index]).not.toBe(ids[index - 1]);
    expect(opened.filter(({ unloaded }) => !unloaded).length).toBeLessThan(3);
  });

  it("starts the next piece as the current one ends", () => {
    const { player, opened } = setup();
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(LENGTH - AUDIO_TIMING.crossfade - 1_000);
    expect(opened).toHaveLength(1);
    vi.advanceTimersByTime(1_500);
    expect(opened).toHaveLength(2);
    expect(opened[0]).toMatchObject({ gain: 0, playing: true });
  });

  it("pauses when muted and resumes the same piece", () => {
    const { player, opened, audible } = setup();
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(10_000);
    player.setActive(false);
    vi.advanceTimersByTime(120_000);
    expect(audible()).toEqual([]);
    expect(opened).toHaveLength(1);
    player.setActive(true);
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ playing: true, gain: 0.2 });
  });

  it("starts the right piece when the scene changed while muted", () => {
    const { player, opened, audible } = setup();
    player.setScene("game");
    player.setActive(true);
    player.setActive(false);
    player.setScene("lobby");
    vi.advanceTimersByTime(5_000);
    expect(audible()).toEqual([]);
    player.setActive(true);
    expect(audible().map(({ id }) => id)).toEqual(["local-forecast-elevator"]);
    expect(opened).toHaveLength(2);
  });

  it("steps back behind the applause and returns", () => {
    const { player, opened } = setup();
    player.setScene("game");
    player.setActive(true);
    player.duck(0.5, 5_000);
    expect(opened[0]?.gain).toBeCloseTo(0.1);
    vi.advanceTimersByTime(5_000);
    expect(opened[0]?.gain).toBeCloseTo(0.2);
  });

  it("gives up after a few failed downloads and tries again on a new scene", () => {
    const { player, opened } = setup();
    player.setScene("game");
    player.setActive(true);
    for (let index = 0; index < 10; index++) {
      // Each one fails as soon as it opens, five seconds after the last.
      opened.at(-1)?.fail();
      vi.advanceTimersByTime(5_000);
    }
    expect(opened).toHaveLength(3);
    player.setScene("lobby");
    expect(opened).toHaveLength(4);
  });
});
