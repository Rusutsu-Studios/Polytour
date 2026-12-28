import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { latencyOf, openBufferTrack } from "./buffer-track.js";
import { MUSIC_LENGTHS } from "./catalogue.js";
import type { Decoded } from "./decode.js";
import { FakeContext } from "./web-audio.fixture.js";

const ID = "bossa-antigua";
/** Seconds. */
const LENGTH = MUSIC_LENGTHS[ID] / 1_000;
const FADE = 1_000;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

/** A piece that everybody else started `ago` seconds before, ready to play. */
async function open({
  ago = 42,
  beside = false,
  from = 0,
  context = new FakeContext(),
} = {}) {
  const clock = { startedAt: performance.now() - ago * 1_000 };
  const position = () => performance.now() - clock.startedAt;
  const on = { ready: vi.fn(), failure: vi.fn() };
  const decode = vi.fn(
    async (): Promise<Decoded> => ({
      buffer: { duration: LENGTH + from } as AudioBuffer,
      from,
      file: "MP3",
    }),
  );
  const asked = vi.fn(async (_: string, _signal: AbortSignal) => ({ decode }));
  const track = openBufferTrack(
    ID,
    position,
    on,
    {
      context: context.asContext(),
      output: context.destination as unknown as AudioNode,
      open: asked,
    },
    () => beside,
  );
  await vi.advanceTimersByTimeAsync(0);
  return {
    track,
    context,
    clock,
    on,
    decode,
    asked,
    position,
    /** Milliseconds behind everybody else, by what comes out of the phone. */
    behind: () => {
      const [sound, ...others] = context.heard();
      if (!sound || others.length > 0) return null;
      return position() - (sound.place - from) * 1_000;
    },
  };
}
/** The same, already heard: its player has touched the phone. */
async function play(options?: Parameters<typeof open>[0]) {
  const opened = await open(options);
  opened.context.run();
  opened.track.play();
  opened.track.fade(1, FADE);
  await vi.advanceTimersByTimeAsync(FADE);
  return opened;
}
const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1_000);

describe("a piece decoded into memory", () => {
  it("starts exactly where everybody is, by what the loudspeaker plays", async () => {
    const context = new FakeContext();
    context.outputLatency = 0.03;
    const { track, on, behind } = await play({ context, from: 0.035 });
    expect(on.ready).toHaveBeenCalledOnce();
    expect(behind()).toBeCloseTo(0, 1);
    expect(track.late()).toBeCloseTo(0, 1);
    // And stays there: one start for the whole piece, at its own speed.
    await seconds(150);
    expect(behind()).toBeCloseTo(0, 1);
    expect(context.sources).toHaveLength(1);
    expect(context.sources[0]?.playbackRate.asked).toEqual([]);
  });

  it("is decoded shortly before its start, and starts by itself on time", async () => {
    const { track, on, decode, asked, context, behind } = await open({
      ago: -30,
    });
    context.run();
    expect(asked).toHaveBeenCalledOnce();
    await seconds(21);
    expect(decode).not.toHaveBeenCalled();
    await seconds(1.1);
    expect(decode).toHaveBeenCalledOnce();
    expect(on.ready).toHaveBeenCalledOnce();
    track.play();
    track.fade(1, 100);
    await seconds(7.8);
    expect(context.heard()).toEqual([]);
    expect(track.late()).toBeNull();
    await seconds(1);
    expect(behind()).toBeCloseTo(0, 1);
    expect(context.sources).toHaveLength(1);
  });

  it("takes over from the piece before it without a hole", async () => {
    const first = await play({ ago: 60 });
    const second = await open({ ago: 0, context: first.context });
    second.track.play();
    await vi.advanceTimersByTimeAsync(400);
    first.track.fade(0, 3_000);
    second.track.fade(1, 3_000);
    for (let step = 0; step < 30; step += 1) {
      await vi.advanceTimersByTimeAsync(100);
      const power = first.context
        .heard()
        .reduce((sum, { gain }) => sum + gain * gain, 0);
      expect(power).toBeGreaterThan(0.97);
      expect(power).toBeLessThan(1.03);
    }
    first.track.pause();
    expect(first.context.heard()).toHaveLength(1);
    expect(second.behind()).toBeCloseTo(0, 1);
  });

  it("waits for the output, and comes back at the right place after a call", async () => {
    const { track, context, behind } = await open();
    // Nobody has touched the phone yet: the timeline goes on without it.
    track.play();
    track.fade(1, 100);
    await seconds(20);
    expect(context.sources).toEqual([]);
    expect(track.late()).toBeNull();
    context.run();
    await seconds(1);
    expect(behind()).toBeCloseTo(0, 1);

    context.interrupt();
    expect(context.held()).toBe(0);
    expect(track.late()).toBeNull();
    await seconds(30);
    expect(context.heard()).toEqual([]);
    context.run();
    // Not one moment at the place where the call came.
    for (let step = 0; step < 20; step += 1) {
      await vi.advanceTimersByTimeAsync(20);
      if (context.heard().length > 0) expect(behind()).toBeCloseTo(0, 1);
    }
    expect(behind()).toBeCloseTo(0, 1);
  });

  it("catches up a little faster, unheard, and only jumps when far", async () => {
    const { track, context, clock, behind } = await play();
    clock.startedAt -= 40;
    track.correct();
    expect(behind()).toBeCloseTo(40, 1);
    await seconds(2);
    expect(behind()).toBeCloseTo(20, 0);
    await seconds(8);
    expect(behind()).toBeCloseTo(0, 0);
    expect(context.sources).toHaveLength(1);
    // Early, it waits a little.
    clock.startedAt += 30;
    track.correct();
    await seconds(5);
    expect(behind()).toBeCloseTo(0, 0);
    expect(context.sources).toHaveLength(1);
    const [source] = context.sources;
    expect(source?.playbackRate.asked).toEqual([1.01, 1, 0.99, 1]);

    clock.startedAt -= 300;
    track.correct();
    await vi.advanceTimersByTimeAsync(400);
    expect(behind()).toBeCloseTo(0, 1);
    expect(context.sources).toHaveLength(2);
    expect(context.held()).toBe(1);
  });

  it("dips once when it jumps, and is never silent", async () => {
    const { track, context, clock } = await play();
    clock.startedAt -= 500;
    track.correct();
    const levels: number[] = [];
    for (let step = 0; step < 50; step += 1) {
      await vi.advanceTimersByTimeAsync(10);
      levels.push(context.heard().reduce((sum, { gain }) => sum + gain, 0));
    }
    expect(Math.min(...levels)).toBeGreaterThan(0.2);
    expect(levels.at(-1)).toBeCloseTo(1);
  });

  it("goes with the television beside it, further than it would alone", async () => {
    for (const [beside, starts] of [
      [false, 1],
      [true, 2],
    ] as const) {
      const { context, behind, clock } = await play({ beside });
      await seconds(5);
      // A phone that lost a tenth of a second, which nobody told it.
      clock.startedAt -= 100;
      await seconds(3);
      expect(context.sources).toHaveLength(starts);
      await seconds(9);
      expect(behind()).toBeCloseTo(0, 0);
    }
  });

  it("does not chase a clock that is told in steps, nor one that is mad", async () => {
    const context = new FakeContext();
    context.step = 0.012;
    const { behind } = await play({ context });
    await seconds(60);
    expect(context.sources).toHaveLength(1);
    expect(Math.abs(behind() ?? 99)).toBeLessThan(20);

    const other = await play({ beside: true });
    const jumps = setInterval(() => {
      other.clock.startedAt -= 200;
    }, 1_000);
    await seconds(8);
    clearInterval(jumps);
    // The first start, and two that try to follow.
    expect(other.context.sources.length).toBeLessThanOrEqual(3);
  });

  it("does not stay seconds away after it has lost its place a few times", async () => {
    const { context, clock, behind } = await play({ beside: true });
    // A sound card that stood still while a match opened, three times running.
    for (const lost of [400, 400, 3_000]) {
      await seconds(3);
      clock.startedAt -= lost;
    }
    await seconds(12);
    expect(behind()).toBeCloseTo(0, 0);
    expect(context.sources).toHaveLength(4);
  });

  it("holds one decoded piece while it plays, and none afterwards", async () => {
    const { track, context, decode, asked, on, behind } = await play();
    expect(context.held()).toBe(1);
    track.pause();
    expect(context.held()).toBe(0);
    await seconds(20);
    // The file is kept: only its sound is made again.
    track.play();
    await seconds(1);
    expect(asked).toHaveBeenCalledOnce();
    expect(decode).toHaveBeenCalledTimes(2);
    expect(on.ready).toHaveBeenCalledOnce();
    expect(behind()).toBeCloseTo(0, 1);

    track.unload();
    expect(context.held()).toBe(0);
    expect(asked.mock.calls[0]?.[1].aborted).toBe(true);
    context.interrupt();
    context.run();
    await seconds(10);
    expect(context.held()).toBe(0);
    expect(on.failure).not.toHaveBeenCalled();
  });

  it("lets go of what was decoded too late", async () => {
    const { track, decode, context } = await play();
    track.pause();
    let done = (_: Decoded) => {};
    decode.mockReturnValueOnce(
      new Promise((resolve) => {
        done = resolve;
      }),
    );
    track.play();
    track.pause();
    done({ buffer: {} as AudioBuffer, from: 0, file: "MP3" });
    await seconds(1);
    expect(context.held()).toBe(0);
    // Not kept either: it has to be made again.
    track.play();
    expect(decode).toHaveBeenCalledTimes(3);
  });

  it("says when it cannot play", async () => {
    const context = new FakeContext();
    const on = { ready: vi.fn(), failure: vi.fn() };
    openBufferTrack(ID, () => 0, on, {
      context: context.asContext(),
      output: context.destination as unknown as AudioNode,
      open: async () => {
        throw new Error("No sound: 404");
      },
    });
    await seconds(0);
    expect(on.failure).toHaveBeenCalledOnce();
    expect(on.ready).not.toHaveBeenCalled();
  });

  it("ends with the piece and does not start it again", async () => {
    const { context, track } = await play({ ago: LENGTH - 5 });
    await seconds(20);
    expect(context.heard()).toEqual([]);
    expect(track.late()).toBeNull();
    expect(context.sources).toHaveLength(1);
  });
});

it("believes a delay of the output only when it can be true", () => {
  expect(latencyOf({ outputLatency: 0.08, baseLatency: 0.003 })).toBe(0.08);
  expect(latencyOf({ outputLatency: 0, baseLatency: 0.003 })).toBe(0.003);
  expect(latencyOf({ outputLatency: 7, baseLatency: 0.003 })).toBe(0.003);
  expect(
    latencyOf({} as Pick<AudioContext, "outputLatency" | "baseLatency">),
  ).toBe(0);
});
