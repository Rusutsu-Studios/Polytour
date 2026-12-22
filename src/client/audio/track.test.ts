import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { audioUrl } from "./catalogue.js";
import { openTrack } from "./track.js";

const LENGTH = 180;

class FakeAudio extends EventTarget {
  static last: FakeAudio;
  /** What the browser answers to each play(), in order; then it accepts. */
  static answers: (() => Promise<void>)[] = [];
  src: string | null;
  volume = 1;
  paused = true;
  ended = false;
  readyState = 4;
  duration = LENGTH;
  seeks = 0;
  private position = 0;

  constructor(src: string) {
    super();
    this.src = src;
    FakeAudio.last = this;
  }
  get currentTime() {
    return this.position;
  }
  set currentTime(_: number) {
    this.seeks += 1;
    this.position = 0;
  }
  advance(seconds: number) {
    this.position += seconds;
  }
  play = vi.fn(async () => {
    await FakeAudio.answers.shift()?.();
    this.paused = false;
  });
  pause = vi.fn(() => {
    this.paused = true;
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

beforeEach(() => {
  vi.useFakeTimers();
  FakeAudio.answers = [];
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("window", new FakeWindow());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function open(onFailure = () => {}) {
  const track = openTrack("bossa-antigua", onFailure);
  return { track, media: FakeAudio.last };
}

describe("a streamed piece", () => {
  it("starts silent and fades in", async () => {
    const { track, media } = open();
    expect(media.src).toBe(audioUrl("bossa-antigua"));
    expect(media.volume).toBe(0);
    track.play();
    track.fade(0.4, 1_000);
    await vi.advanceTimersByTimeAsync(500);
    expect(media.volume).toBeGreaterThan(0.2);
    expect(media.volume).toBeLessThan(0.4);
    await vi.advanceTimersByTimeAsync(600);
    expect(media.volume).toBe(0.4);
  });

  it("resumes without ever seeking", async () => {
    const { track, media } = open();
    track.play();
    await vi.advanceTimersByTimeAsync(0);
    media.advance(42);
    track.pause();
    track.play();
    await vi.advanceTimersByTimeAsync(0);
    expect(media.paused).toBe(false);
    expect(media.seeks).toBe(0);
    expect(track.remaining()).toBe((LENGTH - 42) * 1_000);
  });

  it("reaches its volume when it starts later than the fade lasts", async () => {
    const { track, media } = open();
    FakeAudio.answers = [() => new Promise((done) => setTimeout(done, 2_000))];
    track.play();
    track.fade(0.4, 300);
    await vi.advanceTimersByTimeAsync(1_900);
    expect(media.volume).toBe(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(media.volume).toBe(0.4);
  });

  it("waits for its first sound before fading in", async () => {
    const { track, media } = open();
    media.readyState = 0;
    track.play();
    track.fade(0.4, 300);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(media.volume).toBe(0);
    media.readyState = 4;
    await vi.advanceTimersByTimeAsync(400);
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
    track.play();
    track.fade(0.4, 1_000);
    await vi.advanceTimersByTimeAsync(500);
    setBack = 1_000;
    await vi.advanceTimersByTimeAsync(1_200);
    expect(Math.min(...volumes)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...volumes)).toBeLessThanOrEqual(0.4);
    expect(media.volume).toBe(0.4);
  });

  it("starts at the next gesture when the browser asks for one", async () => {
    const { track, media } = open();
    FakeAudio.answers = [refuse("NotAllowedError")];
    track.play();
    await vi.advanceTimersByTimeAsync(0);
    expect(media.paused).toBe(true);
    window.dispatchEvent(new Event("pointerup"));
    await vi.advanceTimersByTimeAsync(0);
    expect(media.paused).toBe(false);
    window.dispatchEvent(new Event("click"));
    expect(media.play).toHaveBeenCalledTimes(2);
  });

  it("forgets that gesture once it is paused", async () => {
    const { track, media } = open();
    FakeAudio.answers = [refuse("NotAllowedError")];
    track.play();
    await vi.advanceTimersByTimeAsync(0);
    track.pause();
    window.dispatchEvent(new Event("click"));
    expect(media.play).toHaveBeenCalledTimes(1);
  });

  it("knows what is left, and that nothing is left at the end", async () => {
    const { track, media } = open();
    expect(track.remaining()).toBeNull();
    track.play();
    await vi.advanceTimersByTimeAsync(0);
    media.duration = Number.NaN;
    expect(track.remaining()).toBeNull();
    media.paused = true;
    media.ended = true;
    expect(track.remaining()).toBe(0);
  });

  it("reports a broken file, but not its own unloading", () => {
    const failed = vi.fn();
    const { track, media } = open(failed);
    media.dispatchEvent(new Event("error"));
    expect(failed).toHaveBeenCalledTimes(1);
    track.unload();
    media.dispatchEvent(new Event("error"));
    expect(failed).toHaveBeenCalledTimes(1);
    expect(media.src).toBeNull();
    expect(media.load).toHaveBeenCalled();
  });
});
