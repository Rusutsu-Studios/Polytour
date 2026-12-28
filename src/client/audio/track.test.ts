import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { audioUrl } from "./catalogue.js";
import { openTrack } from "./track.js";

const LENGTH = 180;
const FILE = "blob:music";

/** Moves on with the clock of the test once it plays, like a real player. */
class FakeAudio extends EventTarget {
  static last: FakeAudio;
  /** What the browser answers to each play(), in order; then it accepts. */
  static answers: (() => Promise<void>)[] = [];
  /** Seconds lost between a jump and its sound. */
  static latency: number | (() => number) = 0;
  src: string | null = null;
  volume = 1;
  seeking = false;
  readyState = 4;
  duration = LENGTH;
  jumps: number[] = [];
  /** How loud it was at each jump. */
  jumpVolumes: number[] = [];
  rates: number[] = [];
  private stopped = true;
  private rate = 1;
  private place = 0;
  private since = 0;

  constructor() {
    super();
    FakeAudio.last = this;
  }
  private wait() {
    const { latency } = FakeAudio;
    const seconds = typeof latency === "number" ? latency : latency();
    this.since = performance.now() + seconds * 1_000;
  }
  private settle() {
    const now = performance.now();
    if (!this.stopped && now > this.since)
      this.place += ((now - this.since) / 1_000) * this.rate;
    this.since = Math.max(now, this.since);
  }
  get paused() {
    return this.stopped;
  }
  get currentTime() {
    this.settle();
    return this.place;
  }
  set currentTime(place: number) {
    this.jumps.push(place);
    this.jumpVolumes.push(this.volume);
    this.place = place;
    this.wait();
  }
  get playbackRate() {
    return this.rate;
  }
  set playbackRate(rate: number) {
    this.settle();
    this.rate = rate;
    this.rates.push(rate);
  }
  /** The computer loses this much time: it slept, or stopped the sound. */
  lose(seconds: number) {
    this.settle();
    this.place -= seconds;
  }
  play = vi.fn(async () => {
    await FakeAudio.answers.shift()?.();
    this.stopped = false;
    this.wait();
  });
  pause = vi.fn(() => {
    this.settle();
    this.stopped = true;
  });
  load = vi.fn();
  removeAttribute() {
    this.src = null;
  }
}

/** The Workers runtime that runs the tests has no capture phase. */
class FakeWindow extends EventTarget {
  override addEventListener(type: string, listener: EventListener) {
    super.addEventListener(type, listener);
  }
  override removeEventListener(type: string, listener: EventListener) {
    super.removeEventListener(type, listener);
  }
}

const refuse = (name: string) => () =>
  Promise.reject(new DOMException("No sound", name));

const answer = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const createObjectURL = vi.fn(() => FILE);
const revokeObjectURL = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudio.answers = [];
  FakeAudio.latency = 0;
  answer.mockReset().mockImplementation(async () => new Response("music"));
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("window", new FakeWindow());
  vi.stubGlobal("fetch", answer);
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A piece that everybody else started `ago` seconds before. */
function open(ago = 42, beside = false) {
  const clock = { startedAt: performance.now() - ago * 1_000 };
  const on = {
    ready: vi.fn(),
    failure: vi.fn(),
    steady: vi.fn(),
    stopped: vi.fn(),
  };
  const track = openTrack(
    "bossa-antigua",
    () => performance.now() - clock.startedAt,
    on,
    undefined,
    () => beside,
  );
  const media = FakeAudio.last;
  return {
    track,
    media,
    clock,
    on,
    /** Seconds behind everybody else. */
    late: () =>
      (performance.now() - clock.startedAt) / 1_000 - media.currentTime,
  };
}
const pass = (delay: number) => vi.advanceTimersByTimeAsync(delay);
/** What Chromium says of its place is 35 ms ahead for a fifth of a second. */
function learnLate(media: FakeAudio) {
  const own = Object.getOwnPropertyDescriptor(
    FakeAudio.prototype,
    "currentTime",
  );
  let jumped = 0;
  Object.defineProperty(media, "currentTime", {
    get: () =>
      own?.get?.call(media) + (performance.now() - jumped < 200 ? 0.035 : 0),
    set: (place: number) => {
      jumped = performance.now();
      own?.set?.call(media, place);
    },
  });
}

describe("a piece of music", () => {
  it("is downloaded whole before it is ready", async () => {
    const { track, media, on } = open();
    expect(answer).toHaveBeenCalledWith(
      audioUrl("bossa-antigua"),
      expect.anything(),
    );
    expect(media.src).toBeNull();
    expect(on.ready).not.toHaveBeenCalled();
    await pass(10);
    expect(on.ready).toHaveBeenCalledTimes(1);
    expect(media.src).toBe(FILE);
    expect(media.volume).toBe(0);
    track.unload();
    expect(revokeObjectURL).toHaveBeenCalledWith(FILE);
    expect(media.src).toBeNull();
    expect(media.load).toHaveBeenCalled();
  });

  it("starts silent where the others are, then fades in", async () => {
    const { track, media, late } = open();
    await pass(10);
    track.play();
    track.fade(0.4, 1_000);
    expect(media.jumps[0]).toBeCloseTo(42, 1);
    await pass(700);
    expect(media.volume).toBeGreaterThan(0.2);
    expect(media.volume).toBeLessThan(0.4);
    await pass(600);
    expect(media.volume).toBe(0.4);
    expect(Math.abs(late())).toBeLessThan(0.02);
    expect(media.jumps).toHaveLength(1);
  });

  it("makes up for a browser that is slow to start, before it is heard", async () => {
    FakeAudio.latency = 0.18;
    const { track, media, late } = open();
    await pass(10);
    track.play();
    track.fade(0.4, 300);
    await vi.waitUntil(() => media.volume > 0, { interval: 10 });
    expect(media.jumps.length).toBeGreaterThan(1);
    expect(Math.abs(late())).toBeLessThan(0.02);
  });

  it("plays on, and catches up slowly, when no start is ever on time", async () => {
    let jumps = 0;
    FakeAudio.latency = () => (++jumps % 2 ? 0.9 : 0.1);
    const { track, media, late } = open();
    await pass(10);
    track.play();
    track.fade(0.4, 300);
    await pass(10_000);
    expect(media.volume).toBe(0.4);
    const before = media.jumps.length;
    expect(before).toBeLessThanOrEqual(5);
    await pass(120_000);
    expect(media.jumps).toHaveLength(before);
    expect(Math.abs(late())).toBeLessThan(0.021);
  });

  it("catches up on a small delay without a jump", async () => {
    const { track, media, late } = open();
    await pass(10);
    track.play();
    track.fade(0.4, 300);
    await pass(2_000);
    media.lose(0.08);
    await pass(30_000);
    expect(Math.abs(late())).toBeLessThan(0.021);
    expect(media.jumps).toHaveLength(1);
    expect(Math.max(...media.rates)).toBeGreaterThan(1);
    expect(Math.max(...media.rates)).toBeLessThanOrEqual(1.01);
    expect(media.playbackRate).toBe(1);
    expect(media.volume).toBe(0.4);
  });

  it("jumps, faded out, when the shared time was corrected", async () => {
    const { track, media, clock, late } = open();
    await pass(10);
    track.play();
    track.fade(0.4, 300);
    await pass(2_000);
    clock.startedAt -= 9_000;
    await pass(3_000);
    expect(media.jumpVolumes).toEqual([0, 0]);
    expect(Math.abs(late())).toBeLessThan(0.02);
    expect(media.volume).toBe(0.4);
  });

  it("takes its time where no television is near", async () => {
    const { track, media, clock } = open();
    learnLate(media);
    await pass(10);
    track.play();
    track.fade(0.4, 300);
    // Found after a third of a second, then left alone for a whole one.
    await pass(1_250);
    expect(media.jumps).toHaveLength(2);
    expect(media.rates.filter((rate) => rate !== 1)).toEqual([]);
    await pass(150);
    expect(media.rates.at(-1)).toBeCloseTo(1.0035, 4);
    // It starts again as far on as its first look had asked for.
    track.pause();
    track.play();
    expect(media.jumps.at(-1)).toBeCloseTo(
      (performance.now() - clock.startedAt) / 1_000 - 0.035,
      3,
    );
  });

  describe("beside a television", () => {
    /** A piece that plays well, then what the television tells of its own. */
    async function told(seconds: number, latency = 0) {
      FakeAudio.latency = latency;
      const piece = open(42, true);
      await pass(10);
      piece.track.play();
      piece.track.fade(0.4, 300);
      await pass(3_000);
      expect(piece.media.volume).toBe(0.4);
      const jumps = piece.media.jumps.length;
      const { rates } = piece.media;
      rates.length = 0;
      piece.clock.startedAt += seconds * 1_000;
      piece.track.correct();
      return { ...piece, jumps, rates };
    }

    it.each([0.3, 0.8, 1.5, -0.4])(
      "goes to its place in one short dip when it is %f s late",
      async (seconds) => {
        const { media, jumps, rates, late } = await told(seconds, 0.12);
        let quiet = 0;
        for (let time = 0; time < 5_000; time += 10) {
          await pass(10);
          if (media.volume < 0.2) quiet += 10;
        }
        expect(Math.abs(late())).toBeLessThan(0.02);
        expect(media.volume).toBe(0.4);
        // What the first start learned of this phone makes one jump enough.
        expect(media.jumps).toHaveLength(jumps + 1);
        expect(media.jumpVolumes.at(-1)).toBe(0);
        expect(quiet).toBeLessThan(800);
        // Nothing left to catch up on for half a minute.
        expect(rates.filter((rate) => rate !== 1)).toEqual([]);
      },
    );

    it("lands right on a browser that learns late where its sound is", async () => {
      const { track, media, clock, late } = open(42, true);
      learnLate(media);
      await pass(10);
      track.play();
      track.fade(0.4, 300);
      await pass(1_500);
      const jumps = media.jumps.length;
      media.rates.length = 0;
      clock.startedAt += 800;
      track.correct();
      await pass(2_000);
      expect(Math.abs(late())).toBeLessThan(0.02);
      expect(media.rates.filter((rate) => rate !== 1)).toEqual([]);
      expect(media.jumps).toHaveLength(jumps + 1);
    });

    it("learns that before it follows news that comes at once", async () => {
      const { track, media, clock, late } = open(42, true);
      learnLate(media);
      await pass(10);
      track.play();
      track.fade(0.4, 300);
      // Its place was just found for the first time.
      await pass(400);
      const jumps = media.jumps.length;
      media.rates.length = 0;
      clock.startedAt += 800;
      track.correct();
      await pass(3_000);
      expect(Math.abs(late())).toBeLessThan(0.02);
      expect(media.rates.filter((rate) => rate !== 1)).toEqual([]);
      expect(media.jumps).toHaveLength(jumps + 1);
    });

    it("goes there although somebody moves the volume meanwhile", async () => {
      const { track, media, late } = await told(0.2);
      // It fades out by now.
      await pass(200);
      expect(media.volume).toBeLessThan(0.4);
      track.fade(0.3, 60);
      await pass(2_500);
      expect(Math.abs(late())).toBeLessThan(0.02);
      expect(media.volume).toBe(0.3);
    });

    it("tries once more when its sound stalled as it came back", async () => {
      const { media, jumps, late } = await told(0.8);
      await vi.waitUntil(() => media.jumps.length > jumps, { interval: 10 });
      await pass(250);
      media.lose(0.15);
      await pass(2_000);
      expect(media.jumps).toHaveLength(jumps + 2);
      expect(Math.abs(late())).toBeLessThan(0.05);
      expect(media.volume).toBe(0.4);
    });

    it("plays on when it never lands well", async () => {
      const { media, track, jumps } = await told(0.8);
      let starts = 0;
      FakeAudio.latency = () => (++starts % 2 ? 0.5 : 0.1);
      await pass(10_000);
      expect(media.jumps.length - jumps).toBeLessThanOrEqual(10);
      const before = media.jumps.length;
      await pass(60_000);
      expect(media.jumps).toHaveLength(before);
      expect(media.volume).toBe(0.4);
      track.unload();
    });

    it("does not nudge away the echo of a clock that was a little wrong", async () => {
      const { media, clock, late } = await told(0);
      await pass(15_000);
      const jumps = media.jumps.length;
      clock.startedAt += 150;
      await pass(3_000);
      expect(Math.abs(late())).toBeLessThan(0.02);
      expect(media.jumps).toHaveLength(jumps + 1);
      expect(media.jumpVolumes.at(-1)).toBe(0);
      expect(media.volume).toBe(0.4);
    });

    it("does not cut the music for what nobody hears", async () => {
      const { media, jumps, rates, late } = await told(0.04);
      await pass(100);
      expect(media.volume).toBe(0.4);
      await pass(8_000);
      expect(media.jumps).toHaveLength(jumps);
      expect(Math.min(...rates)).toBeLessThan(1);
      expect(Math.abs(late())).toBeLessThan(0.021);
      expect(media.volume).toBe(0.4);
    });

    it("dips once when the news changes meanwhile", async () => {
      const { track, media, clock, jumps, late } = await told(0.8);
      await pass(200);
      clock.startedAt += 300;
      track.correct();
      await pass(3_000);
      expect(media.jumps.length).toBeLessThanOrEqual(jumps + 2);
      expect(media.jumpVolumes.slice(jumps).every((gain) => gain === 0)).toBe(
        true,
      );
      expect(Math.abs(late())).toBeLessThan(0.02);
      expect(media.volume).toBe(0.4);
    });

    it("starts there when it hears of it before its first sound", async () => {
      const { track, media, clock, late } = open(42, true);
      await pass(10);
      track.play();
      track.fade(0.4, 300);
      await pass(50);
      clock.startedAt += 800;
      track.correct();
      await pass(1_000);
      expect(Math.abs(late())).toBeLessThan(0.02);
      expect(media.jumpVolumes).toEqual([0, 0]);
      expect(media.volume).toBe(0.4);
    });

    it("stays paused, and comes back there", async () => {
      const { track, media, clock, late } = open(42, true);
      await pass(10);
      track.play();
      track.fade(0.4, 300);
      await pass(1_000);
      track.pause();
      const jumps = media.jumps.length;
      clock.startedAt += 800;
      track.correct();
      await pass(5_000);
      expect(media.paused).toBe(true);
      expect(media.jumps).toHaveLength(jumps);
      track.play();
      await pass(500);
      expect(Math.abs(late())).toBeLessThan(0.02);
    });

    it("finds it on a phone that lets no page touch its volume", async () => {
      const { track, media, clock, late } = open(42, true);
      Object.defineProperty(media, "volume", { get: () => 1, set: () => {} });
      await pass(10);
      track.play();
      track.fade(0.4, 300);
      await pass(2_000);
      clock.startedAt += 800;
      track.correct();
      await pass(2_000);
      expect(media.jumps).toHaveLength(2);
      expect(Math.abs(late())).toBeLessThan(0.02);
      track.pause();
      expect(media.paused).toBe(true);
    });
  });

  it("comes back from a mute where the others are", async () => {
    const { track, media, late } = open();
    await pass(10);
    track.play();
    track.fade(0.4, 300);
    await pass(1_000);
    track.pause();
    await pass(20_000);
    expect(media.paused).toBe(true);
    track.play();
    await pass(500);
    expect(media.paused).toBe(false);
    expect(Math.abs(late())).toBeLessThan(0.02);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  it("reaches its volume when it starts later than the fade lasts", async () => {
    const { track, media } = open();
    await pass(10);
    FakeAudio.answers = [() => new Promise((done) => setTimeout(done, 2_000))];
    track.play();
    track.fade(0.4, 300);
    await pass(1_900);
    expect(media.volume).toBe(0);
    await pass(1_500);
    expect(media.volume).toBe(0.4);
  });

  it("waits for its first sound before fading in", async () => {
    const { track, media } = open();
    await pass(10);
    media.readyState = 0;
    track.play();
    track.fade(0.4, 300);
    await pass(5_000);
    expect(media.volume).toBe(0);
    media.readyState = 4;
    await pass(1_500);
    expect(media.volume).toBe(0.4);
  });

  it("stays in range when the clock is set back during a fade", async () => {
    const { track, media } = open();
    const volumes: number[] = [];
    let volume = media.volume;
    Object.defineProperty(media, "volume", {
      get: () => volume,
      set: (value: number) => {
        volume = value;
        volumes.push(value);
      },
    });
    let setBack = 0;
    const now = performance.now.bind(performance);
    vi.spyOn(performance, "now").mockImplementation(() => now() - setBack);
    await pass(10);
    track.play();
    track.fade(0.4, 1_000);
    await pass(700);
    setBack = 1_000;
    await pass(4_000);
    expect(Math.min(...volumes)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...volumes)).toBeLessThanOrEqual(0.4);
    expect(media.volume).toBe(0.4);
  });

  it("starts at the next gesture when the browser asks for one", async () => {
    const { track, media, late } = open();
    await pass(10);
    FakeAudio.answers = [refuse("NotAllowedError")];
    track.play();
    await pass(8_000);
    expect(media.paused).toBe(true);
    window.dispatchEvent(new Event("pointerup"));
    await pass(500);
    expect(media.paused).toBe(false);
    expect(Math.abs(late())).toBeLessThan(0.02);
    window.dispatchEvent(new Event("click"));
    expect(media.play).toHaveBeenCalledTimes(2);
  });

  it("forgets that gesture once it is paused", async () => {
    const { track, media } = open();
    await pass(10);
    FakeAudio.answers = [refuse("NotAllowedError")];
    track.play();
    await pass(0);
    track.pause();
    window.dispatchEvent(new Event("click"));
    expect(media.play).toHaveBeenCalledTimes(1);
  });

  /** The rest of it is in television.test.ts, with a whole television. */
  describe("on the player of a television", () => {
    /** Has its file only while it plays: see screen-video.ts. */
    function openOnTelevision() {
      const order: string[] = [];
      const on = {
        ready: vi.fn(),
        failure: vi.fn(),
        steady: vi.fn(),
        stopped: vi.fn(),
      };
      const startedAt = performance.now() - 42_000;
      const track = openTrack(
        "bossa-antigua",
        () => performance.now() - startedAt,
        on,
        () => {
          const media = new FakeAudio();
          return {
            media: media as unknown as HTMLMediaElement,
            load: async () => {},
            begin: () => order.push(`begin after ${media.jumps.length} jumps`),
            end: () => order.push("end"),
            unload: () => order.push("unload"),
            television: {
              steady: () => order.push("steady"),
              stopped: (broken) => order.push(broken ? "broken" : "stopped"),
            },
          };
        },
      );
      return { track, media: FakeAudio.last, on, order, startedAt };
    }

    it("has its file before it looks for its place", async () => {
      const { track, media, order } = openOnTelevision();
      await pass(10);
      expect(order).toEqual([]);
      track.play();
      expect(order).toEqual(["begin after 0 jumps"]);
      expect(media.jumps[0]).toBeCloseTo(42, 1);
    });

    it("jumps once and never changes its speed, however late it starts", async () => {
      FakeAudio.latency = 0.9;
      const { track, media, on } = openOnTelevision();
      await pass(10);
      track.play();
      track.fade(0.4, 300);
      await pass(2_000);
      expect(media.volume).toBe(0.4);
      media.lose(1);
      await pass(60_000);
      expect(media.jumps).toHaveLength(1);
      expect(media.rates).toEqual([]);
      expect(on.stopped).not.toHaveBeenCalled();
    });

    it("tells how late it is, once it is heard, and does not move for it", async () => {
      FakeAudio.latency = 0.9;
      const { track, media, startedAt } = openOnTelevision();
      await pass(10);
      expect(track.late()).toBeNull();
      track.play();
      track.fade(0.4, 300);
      expect(track.late()).toBeNull();
      await pass(3_000);
      const volume = vi.fn();
      Object.defineProperty(media, "volume", { get: () => 0.4, set: volume });
      const late = track.late() ?? 0;
      expect(late).toBeCloseTo(
        performance.now() - startedAt - media.currentTime * 1_000,
        0,
      );
      track.correct();
      await pass(10_000);
      expect(track.late()).toBeCloseTo(late, 0);
      expect(media.jumps).toHaveLength(1);
      expect(media.rates).toEqual([]);
      expect(volume).not.toHaveBeenCalled();
      track.rest();
      expect(track.late()).toBeNull();
    });

    it("waits for a gesture, and says that it does not play", async () => {
      const { track, media, on, order } = openOnTelevision();
      await pass(10);
      FakeAudio.answers = [refuse("NotAllowedError")];
      track.play();
      await pass(1_000);
      expect(on.stopped).toHaveBeenCalledTimes(1);
      // Left to rest, it gives the screen back but still knows the gesture.
      track.rest();
      expect(order).toEqual(["begin after 0 jumps", "stopped", "end"]);
      window.dispatchEvent(new Event("click"));
      expect(order.at(-1)).toMatch(/^begin/);
      await pass(500);
      expect(media.paused).toBe(false);
    });

    it("blames the player for a failure, unless it had played well", async () => {
      const { track, media, on, order } = openOnTelevision();
      await pass(10);
      track.play();
      await pass(1_000);
      media.dispatchEvent(new Event("error"));
      media.dispatchEvent(new Event("error"));
      expect(on.stopped).toHaveBeenCalledTimes(1);
      expect(on.failure).not.toHaveBeenCalled();
      expect(order).toEqual(["begin after 0 jumps", "broken"]);
      expect(on.steady).not.toHaveBeenCalled();
      track.play();
      await pass(22_000);
      expect(on.steady).toHaveBeenCalledTimes(1);
      media.dispatchEvent(new Event("error"));
      expect(on.stopped).toHaveBeenCalledTimes(2);
      expect(order.slice(2)).toEqual([
        "begin after 1 jumps",
        "steady",
        "stopped",
      ]);
      track.unload();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it("reports a missing or broken file, but not its own unloading", async () => {
    answer.mockResolvedValueOnce(new Response(null, { status: 404 }));
    const missing = open();
    await pass(10);
    expect(missing.on.failure).toHaveBeenCalledTimes(1);
    expect(missing.on.ready).not.toHaveBeenCalled();

    const broken = open();
    await pass(10);
    broken.media.dispatchEvent(new Event("error"));
    expect(broken.on.failure).toHaveBeenCalledTimes(1);
    broken.track.unload();
    broken.media.dispatchEvent(new Event("error"));
    expect(broken.on.failure).toHaveBeenCalledTimes(1);

    const left = open();
    const signal = answer.mock.lastCall?.[1].signal;
    left.track.unload();
    await pass(10);
    expect(signal?.aborted).toBe(true);
    expect(left.on.ready).not.toHaveBeenCalled();
    expect(left.on.failure).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
