import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSettings } from "../settings/store.js";
import { appleSound } from "./apple-sound.js";
import { SOUND_IDS } from "./catalogue.js";
import { FakeContext } from "./web-audio.fixture.js";
import { openWebAudio } from "./web-audio.js";

const page = { hidden: false, documentElement: { dataset: {} } };
const phone = { audioSession: { type: "auto" } };
const answer = vi.fn<(url: string) => Promise<Response>>();
let context: FakeContext;
let engine: ReturnType<typeof openWebAudio>;

beforeEach(() => {
  vi.useFakeTimers();
  page.hidden = false;
  phone.audioSession = { type: "auto" };
  answer.mockReset().mockImplementation(async () => new Response("sound"));
  vi.stubGlobal("document", page);
  vi.stubGlobal("navigator", phone);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("fetch", answer);
  vi.stubGlobal("OfflineAudioContext", FakeContext);
  updateSettings({ muted: false, musicVolume: 0.5, soundVolume: 1 });
  context = new FakeContext();
  appleSound.context = context.asContext();
  appleSound.error = null;
  engine = openWebAudio(() => false);
});
afterEach(() => {
  engine.dispose();
  appleSound.context = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1_000);

describe("the one output of an iPhone", () => {
  it("runs while the game may be heard, and lets the phone go after", async () => {
    engine.want(true);
    await seconds(1);
    expect(context.state).toBe("running");
    expect(phone.audioSession.type).toBe("playback");

    // Another application: the music has faded out before the output sleeps.
    page.hidden = true;
    engine.want(false);
    expect(phone.audioSession.type).toBe("auto");
    await seconds(0.5);
    expect(context.state).toBe("running");
    await seconds(0.5);
    expect(context.state).toBe("suspended");
    await seconds(30);
    expect(context.state).toBe("suspended");

    page.hidden = false;
    engine.want(true);
    await seconds(0.1);
    expect(context.state).toBe("running");
    // Back before it slept: it does not sleep then.
    engine.want(false);
    engine.want(true);
    await seconds(5);
    expect(context.state).toBe("running");
  });

  it("starts anew after a lock that left it no time to sleep", async () => {
    engine.want(true);
    await seconds(1);
    // Not for a mute: there the phone has not touched the output.
    engine.want(false);
    engine.want(true);
    await seconds(0.1);
    expect(context.suspend).not.toHaveBeenCalled();

    page.hidden = true;
    engine.want(false);
    // Nothing of the page runs until it is seen again, and the output is silent
    // then, whatever it says.
    context.resume.mockClear();
    page.hidden = false;
    engine.want(true);
    expect(context.suspend).toHaveBeenCalledOnce();
    expect(context.resume).toHaveBeenCalledOnce();
    expect(context.suspend.mock.invocationCallOrder[0]).toBeLessThan(
      context.resume.mock.invocationCallOrder[0] ?? 0,
    );
    await seconds(0.1);
    expect(context.state).toBe("running");
    // Once for each return.
    window.dispatchEvent(new Event("pageshow"));
    await seconds(5);
    expect(context.suspend).toHaveBeenCalledOnce();
    expect(context.state).toBe("running");
  });

  it("comes back by itself after a call, told or not", async () => {
    engine.want(true);
    await seconds(1);
    context.interrupt();
    context.onResume = () => new Promise(() => {});
    context.resume.mockClear();
    await seconds(30);
    // Asked now and then, never in a rush.
    expect(context.resume.mock.calls.length).toBeGreaterThan(2);
    expect(context.resume.mock.calls.length).toBeLessThan(8);
    context.onResume = async () => context.run();
    await seconds(6);
    expect(context.state).toBe("running");

    // The phone ends it and leaves the page asleep: woken at once.
    context.interrupt();
    await seconds(1);
    await context.suspend();
    await seconds(0.1);
    expect(context.state).toBe("running");
  });

  it("starts by itself after a call that was there first", async () => {
    // Neither yes nor no, and no word when the call ends.
    context.onResume = () => new Promise(() => {});
    engine.want(true);
    await seconds(30);
    expect(context.state).toBe("suspended");
    expect(context.resume.mock.calls.length).toBeLessThan(9);
    context.onResume = async () => context.run();
    await seconds(6);
    expect(context.state).toBe("running");
    // A clock that has only just started is not one that stands still.
    expect(context.suspend).not.toHaveBeenCalled();

    // Muted, it asks for nothing.
    engine.want(false);
    await seconds(1);
    context.resume.mockClear();
    await seconds(30);
    expect(context.resume).not.toHaveBeenCalled();
  });

  it("does not insist against a phone that says no, until something changes", async () => {
    context.onResume = async () => {
      throw new DOMException("Not now", "NotAllowedError");
    };
    engine.want(true);
    context.dispatchEvent(new Event("statechange"));
    await seconds(60);
    const asked = context.resume.mock.calls.length;
    expect(asked).toBeLessThanOrEqual(6);
    await seconds(60);
    expect(context.resume).toHaveBeenCalledTimes(asked);
    expect(appleSound.error).toBe("resume: NotAllowedError, Not now");
    context.onResume = async () => context.run();
    window.dispatchEvent(new Event("pageshow"));
    await seconds(0.1);
    expect(context.state).toBe("running");
  });

  it("starts again an output that says it runs and stands still", async () => {
    engine.want(true);
    await seconds(3);
    context.step = 1_000;
    await seconds(3.5);
    context.step = 0;
    await seconds(1);
    expect(context.suspend).toHaveBeenCalledOnce();
    expect(context.state).toBe("running");
    expect(appleSound.error).toBe("clock: Error, stopped");
    await seconds(60);
    expect(context.suspend).toHaveBeenCalledOnce();
  });

  it("plays the effects, each at its level and pitch, and ends them", async () => {
    const { effects } = engine;
    expect(effects.play("dice", 1, 1)).toBe(0);
    effects.load();
    effects.load();
    await seconds(0.1);
    expect(answer.mock.calls.map(([url]) => url)).toEqual(
      SOUND_IDS.map((id) => `/assets/audio/${id}.mp3`),
    );
    expect(effects.loaded()).toBe(SOUND_IDS.length);
    // Asleep, it would come too late.
    expect(effects.play("dice", 1, 1)).toBe(0);
    engine.want(true);
    await seconds(0.1);

    expect(effects.play("dice", 0.4, 1.25)).toBe(800);
    expect(context.heard()).toMatchObject([{ gain: 0.4 }]);
    expect(context.sources.at(-1)?.playbackRate.value).toBe(1.25);
    effects.stop("dice");
    await seconds(0.02);
    expect(context.heard()[0]?.gain).toBeLessThan(0.4);
    await seconds(0.5);
    expect(context.heard()).toEqual([]);
    effects.stop("dice");

    // What a call cuts does not go on after it.
    effects.play("buy", 1, 1);
    context.interrupt();
    await seconds(0.1);
    context.run();
    expect(context.heard()).toEqual([]);
  });

  it("asks again for an effect that did not come", async () => {
    answer.mockRejectedValueOnce(new TypeError("offline"));
    engine.effects.load();
    await seconds(0.1);
    expect(engine.effects.loaded()).toBe(SOUND_IDS.length - 1);
    expect(appleSound.error).toBe("dice: TypeError, offline");
    engine.effects.load();
    await seconds(0.1);
    expect(engine.effects.loaded()).toBe(SOUND_IDS.length);
    expect(answer).toHaveBeenCalledTimes(SOUND_IDS.length + 1);
  });

  it("tells what it does, and measures its level only for whoever asks", async () => {
    const analyser = vi.spyOn(context, "createAnalyser");
    engine.want(true);
    await seconds(1);
    expect(analyser).not.toHaveBeenCalled();
    expect(engine.report()).toEqual({
      path: "web-audio",
      state: "running",
      rate: 48_000,
      latency: 0,
      file: null,
      level: null,
    });
    await seconds(0.5);
    expect(engine.report().level).toBe(-20);
    // An output that stands still would show its last sound for ever.
    context.interrupt();
    expect(engine.report().level).toBeNull();
    context.run();
    expect(engine.report().level).toBe(-20);
    await seconds(60);
    expect(engine.report().level).toBeNull();
    expect(analyser).toHaveBeenCalledTimes(2);
  });
});
