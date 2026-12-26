import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { updateSettings } from "../settings/store.js";
import { AppleSound, isAppleTouch, sessionFor } from "./apple-sound.js";
import { FakeContext } from "./web-audio.fixture.js";

describe("which devices play the iPhone way", () => {
  it.each([
    [
      "an iPhone, whatever its browser is called",
      "Apple Computer, Inc.",
      5,
      true,
    ],
    ["an iPad that calls itself a Mac", "Apple Computer, Inc.", 5, true],
    ["a Mac with Safari", "Apple Computer, Inc.", 0, false],
    ["Chrome on Android, a television or a touch PC", "Google Inc.", 10, false],
    ["Firefox", "", 5, false],
  ])("%s", (_, vendor, maxTouchPoints, expected) => {
    expect(isAppleTouch({ vendor, maxTouchPoints })).toBe(expected);
  });
  it("is none that says nothing", () => {
    expect(isAppleTouch({})).toBe(false);
  });
});

it("asks for silent mode to be passed over for music only", () => {
  const sound = { muted: false, musicVolume: 0.5, soundVolume: 1 };
  expect(sessionFor(sound, false)).toBe("playback");
  expect(sessionFor({ ...sound, soundVolume: 0 }, false)).toBe("playback");
  expect(sessionFor({ ...sound, musicVolume: 0 }, false)).toBe("ambient");
  expect(
    sessionFor({ muted: false, musicVolume: 0, soundVolume: 0 }, false),
  ).toBe("auto");
  expect(sessionFor({ ...sound, muted: true }, false)).toBe("auto");
  expect(sessionFor(sound, true)).toBe("auto");
});

const settled = () => new Promise((done) => setTimeout(done));

describe("a touch", () => {
  const phone = { audioSession: { type: "auto" } };
  let made: FakeContext[] = [];
  beforeEach(() => {
    made = [];
    phone.audioSession = { type: "auto" };
    vi.stubGlobal("navigator", phone);
    vi.stubGlobal("document", {
      hidden: false,
      documentElement: { dataset: {} },
    });
    vi.stubGlobal(
      "AudioContext",
      class extends FakeContext {
        constructor() {
          super();
          made.push(this);
        }
      },
    );
    updateSettings({ muted: false, musicVolume: 0.5, soundVolume: 1 });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("opens one output, and wakes it each time", async () => {
    const sound = new AppleSound();
    sound.touch();
    const [context] = made;
    // Asked in both ways that a phone accepts, inside the gesture.
    expect(context?.resume).toHaveBeenCalledOnce();
    expect(context?.sources[0]?.started).toBeTruthy();
    expect(phone.audioSession.type).toBe("playback");
    await settled();
    expect(context?.state).toBe("running");
    sound.touch();
    expect(context?.sources).toHaveLength(1);
    context?.interrupt();
    sound.touch();
    await settled();
    expect(context?.state).toBe("running");
    expect(context?.sources).toHaveLength(2);
    expect(made).toHaveLength(1);
    expect(sound.error).toBeNull();
  });

  it("goes on without what a phone does not have, and tells what failed", async () => {
    const sound = new AppleSound();
    vi.stubGlobal("navigator", {});
    sound.touch();
    expect(made).toHaveLength(1);
    expect(sound.sessionType()).toBeNull();

    vi.stubGlobal("navigator", {
      audioSession: {
        get type() {
          return "auto";
        },
        set type(_: string) {
          throw new TypeError("read only");
        },
      },
    });
    const [context] = made;
    context?.interrupt();
    sound.touch();
    await settled();
    expect(context?.state).toBe("running");
    expect(sound.error).toBe("audioSession: TypeError, read only");

    if (context)
      context.onResume = async () => {
        throw new DOMException("Not now", "NotAllowedError");
      };
    context?.interrupt();
    sound.touch();
    await settled();
    expect(sound.error).toBe("resume: NotAllowedError, Not now");

    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          throw new DOMException("No device", "NotSupportedError");
        }
      },
    );
    const mute = new AppleSound();
    mute.touch();
    expect(mute.context).toBeNull();
    expect(mute.error).toBe("AudioContext: NotSupportedError, No device");
  });
});
