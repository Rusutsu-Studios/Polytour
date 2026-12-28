import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MusicId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";
import { MusicPlayer, type MusicTrack } from "./music.js";
import { type Airing, airingAt } from "./timeline.js";

const DOWNLOAD = 400;

type Opened = {
  id: MusicId;
  gain: number;
  playing: boolean;
  unloaded: boolean;
  fades: number[];
  position: () => number;
  fail: () => void;
  /** How often it was told that its place moved. */
  corrected: number;
};

/** One player's screen. `skew` is how wrong the clock it goes by is. */
function setup({ skew = 0, download = DOWNLOAD, offline = false } = {}) {
  const opened: Opened[] = [];
  const clock = { skew };
  const now = () => Date.now() + clock.skew;
  const player = new MusicPlayer({
    open: (id, position, on): MusicTrack => {
      const track: Opened = {
        id,
        gain: 0,
        playing: false,
        unloaded: false,
        fades: [],
        position,
        fail: on.failure,
        corrected: 0,
      };
      opened.push(track);
      setTimeout(() => {
        if (track.unloaded) return;
        if (offline) on.failure();
        else on.ready();
      }, download);
      return {
        play: () => {
          track.playing = true;
        },
        pause: () => {
          track.playing = false;
        },
        rest: () => {
          track.playing = false;
        },
        fade: (gain, duration) => {
          track.gain = gain;
          track.fades.push(duration);
        },
        late: () => (track.playing ? 512.4 : null),
        correct: () => {
          track.corrected += 1;
        },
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
    now,
    // A television has its own tests: see television.test.ts.
    oneAtATime: false,
  });
  player.setGain(0.2);
  return {
    player,
    opened,
    clock,
    airing: () => airingAt("game", now()),
    audible: () => opened.filter(({ playing, gain }) => playing && gain > 0),
  };
}
const heard = ({ audible }: ReturnType<typeof setup>) =>
  audible().map(({ id, position }) => ({ id, position: position() }));
const until = ({ startsAt }: Airing) => startsAt - Date.now();

describe("background music", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // The middle of a piece, far from any change.
    vi.setSystemTime(airingAt("game", Date.UTC(2026, 11, 25)).next.startsAt);
    vi.advanceTimersByTime(20_000);
  });
  afterEach(() => vi.useRealTimers());

  it("plays the elevator piece in the lobby and crossfades into the match", () => {
    const { player, opened, audible, airing } = setup();
    player.setScene("lobby");
    expect(opened).toEqual([]);
    player.setActive(true);
    vi.advanceTimersByTime(DOWNLOAD);
    expect(audible().map(({ id }) => id)).toEqual(["local-forecast-elevator"]);
    player.setScene("game");
    // The lobby goes on until the music of the match is there.
    expect(opened[1]?.id).toBe(airing().current.id);
    expect(audible()).toEqual([opened[0]]);
    vi.advanceTimersByTime(DOWNLOAD);
    expect(audible()).toEqual([opened[1]]);
    expect(opened[0]).toMatchObject({ playing: true, gain: 0 });
    expect(opened[0]?.fades.at(-1)).toBe(AUDIO_TIMING.sceneFade);
    vi.advanceTimersByTime(AUDIO_TIMING.sceneFade);
    expect(opened[0]?.unloaded).toBe(true);
    player.setScene("lobby");
    vi.advanceTimersByTime(DOWNLOAD);
    expect(audible().map(({ id }) => id)).toEqual(["local-forecast-elevator"]);
  });

  it("plays the same thing at the same time in every match", () => {
    const first = setup();
    first.player.setScene("game");
    first.player.setActive(true);
    vi.advanceTimersByTime(47_000);
    const second = setup({ download: 3_000 });
    second.player.setScene("game");
    second.player.setActive(true);
    for (let index = 0; index < 60; index++) {
      vi.advanceTimersByTime(31_000);
      expect(heard(first)).toHaveLength(1);
      expect(heard(second)).toEqual(heard(first));
    }
    const ids = first.opened.map(({ id }) => id);
    expect(ids.length).toBeGreaterThan(8);
    for (const { opened } of [first, second])
      expect(opened.filter(({ unloaded }) => !unloaded).length).toBeLessThan(3);
  });

  it("downloads the next piece ahead and starts it on time", () => {
    const { player, opened, audible, airing } = setup();
    player.setScene("game");
    player.setActive(true);
    const { next } = airing();
    vi.advanceTimersByTime(until(next) - 31_000);
    expect(opened).toHaveLength(1);
    vi.advanceTimersByTime(2_000);
    expect(opened.map(({ id }) => id)).toEqual([opened[0]?.id, next.id]);
    vi.advanceTimersByTime(until(next) - 1);
    expect(audible()).toEqual([opened[0]]);
    vi.advanceTimersByTime(2);
    expect(audible()).toEqual([opened[1]]);
    expect(opened[0]).toMatchObject({ gain: 0, playing: true });
    expect(opened[1]?.fades).toEqual([AUDIO_TIMING.crossfade]);
    expect(opened[1]?.position()).toBeLessThan(5);
  });

  it("resumes the same piece after a short mute, without a new download", () => {
    const { player, opened, audible } = setup();
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(5_000);
    player.setActive(false);
    vi.advanceTimersByTime(10_000);
    expect(audible()).toEqual([]);
    expect(opened[0]).toMatchObject({ playing: false, unloaded: false });
    player.setActive(true);
    vi.advanceTimersByTime(1_000);
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ playing: true, gain: 0.2 });
  });

  it("comes back to what the others hear after a long mute", () => {
    const { player, opened, audible, airing } = setup();
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(5_000);
    player.setActive(false);
    const { next } = airing();
    vi.advanceTimersByTime(until(next) + 10_000);
    // Muted, nothing is downloaded.
    expect(opened).toHaveLength(1);
    player.setActive(true);
    vi.advanceTimersByTime(DOWNLOAD);
    expect(audible().map(({ id }) => id)).toEqual([next.id]);
    expect(opened[0]?.unloaded).toBe(true);
  });

  it("starts the right piece when the scene changed while muted", () => {
    const { player, opened, audible } = setup();
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(DOWNLOAD);
    player.setActive(false);
    player.setScene("lobby");
    vi.advanceTimersByTime(5_000);
    expect(audible()).toEqual([]);
    player.setActive(true);
    vi.advanceTimersByTime(DOWNLOAD);
    expect(audible().map(({ id }) => id)).toEqual(["local-forecast-elevator"]);
    expect(opened).toHaveLength(2);
    expect(opened[0]?.unloaded).toBe(true);
  });

  describe("on a phone beside a television", () => {
    /** Milliseconds behind everybody else. */
    const late = (track: Opened | undefined, { startsAt }: Airing) =>
      Date.now() - startsAt - (track?.position() ?? 0);

    it("is as late as the television, for the piece it speaks of", () => {
      const { player, opened, audible, airing } = setup();
      player.setScene("game");
      player.setActive(true);
      vi.advanceTimersByTime(5_000);
      const { current, next } = airing();
      player.playBeside({ startsAt: current.startsAt, late: 812 });
      expect(opened[0]?.corrected).toBe(1);
      expect(late(opened[0], current)).toBe(812);
      // The same thing again, as after a reconnection, is no news.
      player.playBeside({ startsAt: current.startsAt, late: 812 });
      expect(opened[0]?.corrected).toBe(1);
      // The next piece is on time, until the television says otherwise.
      vi.advanceTimersByTime(until(next) + 2_000);
      expect(audible()).toEqual([opened[1]]);
      expect(late(opened[1], next)).toBe(0);
      expect(opened[1]?.corrected).toBe(0);
      player.playBeside({ startsAt: next.startsAt, late: 640 });
      expect(late(opened[1], next)).toBe(640);
      expect(opened[1]?.corrected).toBe(1);
    });

    it("starts there when it was told before it had a piece", () => {
      const { player, opened, airing } = setup();
      const { current } = airing();
      player.playBeside({ startsAt: current.startsAt, late: 700 });
      player.setScene("game");
      player.setActive(true);
      vi.advanceTimersByTime(DOWNLOAD);
      expect(late(opened[0], current)).toBe(700);
      expect(opened[0]?.corrected).toBe(0);
    });

    it("stays there through a mute, and ignores news of another piece", () => {
      const { player, opened, airing } = setup();
      player.setScene("game");
      player.setActive(true);
      vi.advanceTimersByTime(5_000);
      const { current } = airing();
      player.playBeside({ startsAt: current.startsAt, late: 700 });
      player.setActive(false);
      vi.advanceTimersByTime(5_000);
      player.playBeside({ startsAt: current.startsAt - 170_000, late: 90 });
      player.setActive(true);
      vi.advanceTimersByTime(5_000);
      expect(late(opened[0], current)).toBe(700);
      expect(opened[0]?.corrected).toBe(1);
      expect(opened).toHaveLength(1);
    });
  });

  it("says where its piece is, only while it is heard", () => {
    const { player, airing } = setup();
    player.setScene("game");
    expect(player.place()).toBeNull();
    player.setActive(true);
    expect(player.place()).toBeNull();
    vi.advanceTimersByTime(DOWNLOAD);
    const { startsAt } = airing().current;
    expect(player.place()).toEqual({ startsAt, late: 512 });
    player.setActive(false);
    // The volume still goes down, but nobody should follow that.
    expect(player.place()).toBeNull();
  });

  it("changes piece when the server says that its clock was wrong", () => {
    const { player, audible, clock, airing } = setup({ skew: 600_000 });
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(5_000);
    clock.skew = 0;
    vi.advanceTimersByTime(1_000);
    const { id, startsAt } = airing().current;
    expect(audible()).toHaveLength(1);
    expect(audible()[0]?.id).toBe(id);
    expect(audible()[0]?.position()).toBe(Date.now() - startsAt);
  });

  it("steps back behind the applause and returns", () => {
    const { player, opened } = setup();
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(DOWNLOAD);
    player.duck(0.5, 5_000);
    expect(opened[0]?.gain).toBeCloseTo(0.1);
    vi.advanceTimersByTime(5_000);
    expect(opened[0]?.gain).toBeCloseTo(0.2);
  });

  it("opens a piece that breaks while it plays again", () => {
    const { player, opened, audible } = setup();
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(5_000);
    opened[0]?.fail();
    expect(opened[0]?.unloaded).toBe(true);
    vi.advanceTimersByTime(5_000 + DOWNLOAD);
    expect(audible()).toEqual([opened[1]]);
  });

  it("gives up after a few failed downloads and tries again on a new scene", () => {
    const { player, opened } = setup({ offline: true });
    player.setScene("game");
    player.setActive(true);
    vi.advanceTimersByTime(60_000);
    expect(opened).toHaveLength(3);
    player.setScene("lobby");
    expect(opened).toHaveLength(4);
  });

  it("downloads and plays nothing more once it is over", () => {
    const { player, opened, audible } = setup();
    player.setScene("game");
    player.setActive(true);
    player.dispose();
    vi.advanceTimersByTime(600_000);
    expect(audible()).toEqual([]);
    expect(opened.map(({ unloaded }) => unloaded)).toEqual([true]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
