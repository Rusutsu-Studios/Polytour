import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInStep, type MusicPlace } from "../net/in-step.js";
import type { MusicPlayer } from "./music.js";
import { type Loss, type Manners, television } from "./television.fixture.js";
import { tellPlace } from "./tell-place.js";
import { airingAt } from "./timeline.js";

const pass = (delay: number) => vi.advanceTimersByTimeAsync(delay);
/** The longest silence between two pieces, or after an interruption. */
const HOLE = 2_000;

/** An evening of music in front of a television, early in the longest piece. */
async function evening(given: Partial<Manners> = {}) {
  const tv = television(given);
  // Fresh ones, with nothing learned from another television.
  const [{ MusicPlayer }, { openTrack }, { openMusicVideo, playScreenVideo }] =
    await Promise.all([
      import("./music.js"),
      import("./track.js"),
      import("../screen-video.js"),
    ]);
  let { current: first, next } = airingAt("game", Date.UTC(2026, 11, 25));
  while (first.id !== "bossa-antigua")
    ({ current: first, next } = airingAt("game", next.startsAt));
  vi.setSystemTime(first.startsAt + 20_000);
  const clock = { skew: 0 };
  const letSleep = playScreenVideo();
  const music = new MusicPlayer({
    open: (id, position, on) => openTrack(id, position, on, openMusicVideo),
    after: (delay, callback) => {
      const timer = setTimeout(callback, delay);
      return () => clearTimeout(timer);
    },
    now: () => Date.now() + clock.skew,
    oneAtATime: true,
  });
  music.setGain(0.2);
  music.setScene("game");
  music.setActive(true);
  return {
    tv,
    music,
    clock,
    airing: () => airingAt("game", Date.now()),
    stop: () => {
      music.dispose();
      letSleep();
    },
  };
}
type Evening = Awaited<ReturnType<typeof evening>>;

/** What was heard during this time, one entry for each stretch without a hole. */
async function listen({ tv }: Evening, length: number) {
  const stretches: { piece: string; length: number; hole: number }[] = [];
  let silence = 0;
  for (let time = 0; time < length; time += 50) {
    await pass(50);
    const piece = tv.heard();
    const last = stretches.at(-1);
    if (piece === null) silence += 50;
    else if (last?.piece === piece && silence === 0) last.length += 50;
    else {
      stretches.push({ piece, length: 50, hole: silence });
      silence = 0;
    }
  }
  return { stretches, silence };
}
/** Until this piece is about to change, or that long after it did. */
const untilChange = ({ airing }: Evening, after = 0) =>
  airing().next.startsAt - Date.now() + after;
const mute = (music: MusicPlayer, muted: boolean) => music.setActive(!muted);

describe("the music of a television", () => {
  let night: Evening;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
  });
  afterEach(() => {
    night.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("plays each piece in one go, and changes with a short silence", async () => {
    night = await evening();
    await pass(5_000);
    const names = [night.airing().current.id];
    const heard = [];
    for (let change = 0; change < 12; change++) {
      heard.push(await listen(night, untilChange(night, 30_000)));
      names.push(night.airing().current.id);
    }
    for (const [index, { stretches }] of heard.entries()) {
      expect(stretches.map(({ piece }) => piece)).toEqual(
        names.slice(index, index + 2),
      );
      expect(stretches[1]?.hole).toBeLessThanOrEqual(HOLE);
    }
    // One jump for each piece, to where the others are, and never a speed.
    expect(night.tv.asked).toMatchObject({ jumps: names.length, speeds: 0 });
    expect(night.tv.most()).toBe(1);
    // The silent clip only came before the first piece.
    expect(night.tv.asked.clips).toBe(1);
  });

  it("is where the others are, from the second piece on", async () => {
    night = await evening({ uneven: 0 });
    const late = () =>
      (Date.now() - night.airing().current.startsAt) / 1_000 - night.tv.place();
    await pass(10_000);
    expect(late()).toBeGreaterThan(0.5);
    expect(late()).toBeLessThan(2);
    await pass(untilChange(night, 10_000));
    expect(Math.abs(late())).toBeLessThan(0.1);
  });

  it.each([
    ["pause", 0],
    ["error", 0],
    ["freeze", 0],
    ["pause", 5_000],
    ["error", 5_000],
  ] satisfies [Loss, number][])(
    "comes back by itself after a %s, refused for %i ms",
    async (loss, refuses) => {
      night = await evening({ refuses });
      await pass(20_000);
      const { id } = night.airing().current;
      const { clips } = night.tv.asked;
      night.tv.interrupt(loss);
      const { stretches } = await listen(night, 60_000);
      expect(stretches).toHaveLength(1);
      expect(stretches[0]?.piece).toBe(id);
      // Frozen, it takes two seconds to be sure.
      expect(stretches[0]?.hole).toBeLessThanOrEqual(
        refuses * 2 + (loss === "freeze" ? 2_250 : 0) + HOLE,
      );
      // Meanwhile nothing else asked for the only player.
      expect(night.tv.asked.clips).toBe(clips);
      expect(night.tv.most()).toBe(1);
    },
  );

  it("prefers silence to a second of music now and then", async () => {
    night = await evening();
    await pass(5_000);
    const stretches: string[] = [];
    // Whatever starts is stopped again a second later, picture or not.
    for (let time = 0, since = 0; time < 100_000; time += 100) {
      await pass(100);
      since = night.tv.heard() ? since + 100 : 0;
      if (since < 1_000) continue;
      stretches.push(night.tv.heard() ?? "");
      night.tv.interrupt("pause");
    }
    expect(stretches).toHaveLength(7);
    // The silent clip keeps the screen on instead, and the next piece plays.
    expect(night.tv.playing()).toEqual(["clip"]);
    await pass(untilChange(night, 5_000));
    expect(night.tv.heard()).toBe(night.airing().current.id);
    expect(night.tv.most()).toBe(1);
  });

  it("starts at the next press when the browser asks for one", async () => {
    night = await evening({ asks: true });
    await pass(60_000);
    expect(night.tv.heard()).toBeNull();
    // The screen stays on in the meantime.
    expect(night.tv.playing()).toEqual(["clip"]);
    night.tv.press();
    await pass(HOLE);
    expect(night.tv.heard()).toBe(night.airing().current.id);
    expect(night.tv.most()).toBe(1);
  });

  it("gives the player back while it is muted or behind another page", async () => {
    night = await evening();
    const { tv, music } = night;
    for (const [leave, comeBack, meanwhile] of [
      [() => mute(music, true), () => mute(music, false), ["clip"]],
      [
        () => {
          tv.setHidden(true);
          mute(music, true);
        },
        () => {
          tv.setHidden(false);
          mute(music, false);
        },
        [],
      ],
    ] as const) {
      await pass(10_000);
      expect(tv.heard()).not.toBeNull();
      leave();
      await pass(3_000);
      expect(tv.heard()).toBeNull();
      expect(tv.playing()).toEqual(meanwhile);
      comeBack();
      const { stretches } = await listen(night, 10_000);
      expect(stretches).toHaveLength(1);
      expect(stretches[0]?.hole).toBeLessThanOrEqual(HOLE);
    }
    expect(tv.most()).toBe(1);
  });

  it("does not start again for a mute taken back at once", async () => {
    night = await evening();
    await pass(10_000);
    mute(night.music, true);
    await pass(100);
    mute(night.music, false);
    await pass(5_000);
    expect(night.tv.asked.jumps).toBe(1);
    expect(night.tv.heard()).not.toBeNull();
  });

  it("changes music with the match, and back", async () => {
    night = await evening();
    await pass(10_000);
    night.music.setScene("lobby");
    const lobby = await listen(night, 20_000);
    night.music.setScene("game");
    const game = await listen(night, 20_000);
    for (const { stretches } of [lobby, game]) {
      expect(stretches).toHaveLength(2);
      expect(stretches[1]?.hole).toBeLessThanOrEqual(HOLE);
    }
    expect(lobby.stretches[1]?.piece).toBe("local-forecast-elevator");
    expect(game.stretches[1]?.piece).toBe(night.airing().current.id);
    // Two changes in a row leave one piece at the end of them.
    night.music.setScene("lobby");
    await pass(1_100);
    night.music.setScene("game");
    await pass(1_100);
    night.music.setScene("lobby");
    await pass(6_000);
    expect(night.tv.playing()).toEqual(["local-forecast-elevator"]);
    expect(night.tv.most()).toBe(1);
  });

  it("follows the volume without a new start", async () => {
    night = await evening();
    await pass(10_000);
    for (const gain of [0.4, 0.05, 0.2]) {
      night.music.setGain(gain);
      const { stretches } = await listen(night, 2_000);
      expect(stretches).toEqual([
        { piece: night.airing().current.id, length: 2_000, hole: 0 },
      ]);
    }
    night.music.duck(0.3, 4_000);
    expect((await listen(night, 8_000)).stretches).toHaveLength(1);
    expect(night.tv.asked.jumps).toBe(1);
  });

  it("finds its place again once when the shared time was corrected", async () => {
    night = await evening();
    night.clock.skew = -12_000;
    await pass(10_000);
    expect(night.tv.heard()).not.toBeNull();
    night.clock.skew = 0;
    const { stretches } = await listen(night, untilChange(night, 5_000));
    // Twice this piece, then the next one, on time.
    expect(stretches).toHaveLength(3);
    for (const { hole } of stretches) expect(hole).toBeLessThanOrEqual(HOLE);
  });

  it("finds its place even when the time is corrected while it starts", async () => {
    night = await evening();
    night.clock.skew = -12_000;
    await pass(700);
    expect(night.tv.asked.jumps).toBe(1);
    night.clock.skew = 0;
    await pass(10_000);
    const late = Date.now() - night.airing().current.startsAt;
    expect(Math.abs(late / 1_000 - night.tv.place())).toBeLessThan(3);
    expect(night.tv.asked.jumps).toBe(2);
  });

  it("goes on without a download, and asks again until it comes", async () => {
    night = await evening();
    await pass(5_000);
    night.tv.setOffline(true);
    await pass(untilChange(night, 40_000));
    // The piece before went on to its own end.
    expect(night.tv.playing()).toEqual(["clip"]);
    expect(night.tv.asked.downloads.length).toBeLessThan(15);
    night.tv.setOffline(false);
    await pass(20_000);
    expect(night.tv.heard()).toBe(night.airing().current.id);
  });

  it.each(["error", "pause", "freeze"] satisfies Loss[])(
    "plays without the picture when the two together end in a %s",
    async (parts) => {
      night = await evening({ parts });
      await pass(20_000);
      expect(night.tv.heard()).toBe(night.airing().current.id);
      const { jumps } = night.tv.asked;
      await pass(untilChange(night, 10_000));
      expect(night.tv.heard()).toBe(night.airing().current.id);
      expect(night.tv.asked.jumps).toBe(jumps + 1);
    },
  );

  it("starts once and stays late on a television that is slow to start", async () => {
    night = await evening({ jump: 4_000 });
    await pass(20_000);
    expect(night.tv.heard()).not.toBeNull();
    for (let change = 0; change < 3; change++) {
      const { stretches } = await listen(night, untilChange(night, 30_000));
      expect(stretches).toHaveLength(2);
    }
    expect(night.tv.asked.jumps).toBe(4);
  });

  it("starts again when its player is slow to be free", async () => {
    night = await evening({ releases: 300 });
    await pass(20_000);
    const { clips } = night.tv.asked;
    for (let change = 0; change < 8; change++) {
      const { stretches } = await listen(night, untilChange(night, 30_000));
      expect(stretches).toHaveLength(2);
      expect(stretches[1]?.hole).toBeLessThanOrEqual(HOLE + 1_000);
    }
    expect(night.tv.asked.clips).toBe(clips);
  });

  it("starts again even if the match opens and closes meanwhile", async () => {
    night = await evening();
    await pass(20_000);
    night.tv.interrupt("pause");
    await pass(100);
    night.music.setScene("lobby");
    night.music.setScene("game");
    await pass(3_000);
    expect(night.tv.heard()).toBe(night.airing().current.id);
  });

  it("gets every new start again once a press got it going", async () => {
    night = await evening({ asks: true });
    await pass(60_000);
    night.tv.press();
    await pass(25_000);
    night.tv.interrupt("pause");
    await pass(3_000);
    expect(night.tv.heard()).toBe(night.airing().current.id);
  });

  it("holds through a long evening, and keeps nothing of it", async () => {
    night = await evening();
    const { tv, music } = night;
    const losses: Loss[] = ["pause", "error", "freeze"];
    let silent = 0;
    let longest = 0;
    let hole = 0;
    const steps = (2 * 3_600_000) / 250;
    for (let step = 0; step < steps; step++) {
      if (step % 2_311 === 2_000) tv.interrupt(losses[step % 3] as Loss);
      if (step % 5_003 === 3_000) mute(music, true);
      if (step % 5_003 === 3_040) mute(music, false);
      if (step % 7_919 === 5_000) music.setScene("lobby");
      if (step % 7_919 === 6_000) music.setScene("game");
      await pass(250);
      if (step % 5_003 >= 3_000 && step % 5_003 < 3_060) continue;
      hole = tv.heard() ? 0 : hole + 250;
      longest = Math.max(longest, hole);
      if (hole) silent += 250;
    }
    expect(longest).toBeLessThan(6_000);
    expect(silent / (steps * 250)).toBeLessThan(0.03);
    expect(tv.most()).toBe(1);
    expect(tv.asked.speeds).toBe(0);
    expect(tv.files.size).toBeLessThanOrEqual(1);
    night.stop();
    await pass(100);
    expect(tv.playing()).toEqual([]);
    expect(tv.files.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  }, 30_000);
});

describe("what a television tells the phones of its music", () => {
  let night: Evening;
  let stop = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
  });
  afterEach(() => {
    stop();
    night.stop();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** An evening with phones, unless they come later. */
  async function withPhones(given: Partial<Manners> = {}, here = true) {
    night = await evening(given);
    const step = createInStep();
    const told: MusicPlace[] = [];
    const phones = (there: boolean) =>
      step.connect(
        there
          ? (news) => {
              if (news.type === "music")
                told.push({ startsAt: news.startsAt, late: news.late });
            }
          : null,
      );
    phones(here);
    stop = tellPlace({
      place: () => night.music.place(),
      step,
      after: (delay, callback) => {
        const timer = setTimeout(callback, delay);
        return () => clearTimeout(timer);
      },
    });
    const late = () =>
      Date.now() - night.airing().current.startsAt - night.tv.place() * 1_000;
    /** How far a phone that believes it is from what is heard here. */
    const apart = () => {
      const word = told.at(-1);
      const believed =
        word?.startsAt === night.airing().current.startsAt ? word.late : 0;
      return Math.abs(late() - believed);
    };
    return { told, phones, late, apart };
  }

  it("is at most one word for each piece, soon after it starts", async () => {
    const { told, apart } = await withPhones();
    await pass(10_000);
    expect(told).toHaveLength(1);
    expect(apart()).toBeLessThan(31);
    for (let change = 0; change < 20; change++) {
      await pass(untilChange(night, 5_000));
      expect(apart()).toBeLessThan(31);
    }
    expect(told.length).toBeGreaterThan(5);
    expect(told.length).toBeLessThanOrEqual(21);
    expect(new Set(told.map(({ startsAt }) => startsAt)).size).toBe(
      told.length,
    );
    // Its own music was only read: one jump a piece, no speed.
    expect(night.tv.asked).toMatchObject({ jumps: 21, speeds: 0 });
  });

  it("is nothing for a piece that starts on time", async () => {
    const { told, late } = await withPhones({ uneven: 0 });
    await pass(untilChange(night, 10_000));
    const words = told.length;
    for (let change = 0; change < 5; change++) {
      await pass(untilChange(night, 10_000));
      expect(Math.abs(late())).toBeLessThan(30);
    }
    // The first change taught it how long it takes to start.
    expect(told).toHaveLength(words);
  });

  it("is nothing while no phone is there, then its place at once", async () => {
    const { told, phones, late } = await withPhones({}, false);
    await pass(60_000);
    expect(told).toEqual([]);
    phones(true);
    await pass(1_000);
    expect(told).toHaveLength(1);
    expect(Math.abs((told[0]?.late ?? 0) - late())).toBeLessThan(10);
    phones(false);
    await pass(untilChange(night, 20_000));
    expect(told).toHaveLength(1);
    // Even on time: they may still believe what it said before.
    phones(true);
    await pass(1_000);
    expect(told).toHaveLength(2);
  });

  it("follows a piece that started again, and a mute", async () => {
    const { told, apart } = await withPhones({ uneven: 1_500 });
    await pass(20_000);
    for (const interruption of [
      () => night.tv.interrupt("pause"),
      () => night.tv.interrupt("freeze"),
      () => {
        mute(night.music, true);
        setTimeout(() => mute(night.music, false), 5_000);
      },
    ]) {
      const words = told.length;
      interruption();
      await pass(12_000);
      expect(apart()).toBeLessThan(31);
      expect(told.length - words).toBeLessThanOrEqual(1);
    }
    const words = told.length;
    mute(night.music, true);
    await pass(30_000);
    expect(told).toHaveLength(words);
  });

  it("is not a place that is still moving, or nowhere near", async () => {
    let late = 0;
    const step = createInStep();
    const told: number[] = [];
    step.connect((news) => {
      if (news.type === "music") told.push(news.late);
    });
    night = await evening();
    stop = tellPlace({
      place: () => ({ startsAt: 1_000, late }),
      step,
      after: (delay, callback) => {
        const timer = setTimeout(callback, delay);
        return () => clearTimeout(timer);
      },
    });
    for (let time = 0; time < 4_000; time += 40) {
      await pass(40);
      late += 40;
    }
    expect(told).toEqual([]);
    late = 20_000;
    await pass(20_000);
    expect(told).toEqual([]);
    late = 700;
    await pass(5_000);
    expect(told).toEqual([700]);
    // Two sounds this close are one.
    late = 725;
    await pass(20_000);
    expect(told).toEqual([700]);
    late = 745;
    await pass(8_000);
    expect(told).toEqual([700, 745]);
  });

  it("does not go on and on where the place cannot be read exactly", async () => {
    let late = 900;
    const step = createInStep();
    const told: number[] = [];
    step.connect((news) => {
      if (news.type === "music") told.push(news.late);
    });
    night = await evening();
    stop = tellPlace({
      place: () => ({ startsAt: 1_000, late }),
      step,
      after: (delay, callback) => {
        const timer = setTimeout(callback, delay);
        return () => clearTimeout(timer);
      },
    });
    for (let time = 0; time < 180_000; time += 5_000) {
      await pass(5_000);
      late = late === 900 ? 935 : 900;
    }
    expect(told).toEqual([900, 935]);
    // It still says when that changed for good.
    late = 1_400;
    await pass(8_000);
    expect(told).toEqual([900, 935, 1_400]);
  });

  it("is right on a television that updates its place in steps", async () => {
    let since = Date.now();
    const step = createInStep();
    const told: number[] = [];
    step.connect((news) => {
      if (news.type === "music") told.push(news.late);
    });
    night = await evening();
    since = Date.now() - 900;
    stop = tellPlace({
      place: () => {
        const played = Date.now() - since;
        // 250 ms at a time, as every browser says that something changed.
        const read = Math.floor(played / 250) * 250;
        return { startsAt: 1_000, late: 900 + played - read };
      },
      step,
      after: (delay, callback) => {
        const timer = setTimeout(callback, delay);
        return () => clearTimeout(timer);
      },
    });
    await pass(60_000);
    expect(told).toHaveLength(1);
    expect(Math.abs((told[0] ?? 0) - 900)).toBeLessThanOrEqual(30);
  });
});
