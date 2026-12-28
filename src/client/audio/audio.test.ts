import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameEvent } from "../../shared/engine/index.js";
import type { AnimationContext, SceneAnimator } from "../director/director.js";
import { MIX, volumeGain } from "./mix.js";

/** Every effect started or stopped, by file name. */
const heard = vi.hoisted(() => ({
  started: [] as string[],
  stopped: [] as string[],
  /** The level and the pitch each effect had as it started. */
  levels: [] as (readonly [volume: number, rate: number])[],
  loaded: true,
}));
vi.mock("howler", () => ({
  Howler: { unload: () => {} },
  Howl: class {
    private name: string;
    private level = 1;
    private pitch = 1;
    constructor({ src }: { src: string[] }) {
      this.name = src[0]?.match(/([^/]+)\.webm$/)?.[1] ?? "";
    }
    state = () => (heard.loaded ? "loaded" : "loading");
    duration = () => 5;
    play = () => {
      heard.levels.push([this.level, this.pitch]);
      return heard.started.push(this.name);
    };
    rate = (rate: number) => {
      this.pitch = rate;
    };
    volume = (level: number) => {
      // Called with the id of a sound, it only reads or fades that one.
      if (level <= 1) this.level = level;
      return this.level;
    };
    once = (_: string, callback: () => void) => callback();
    fade = () => {};
    stop = () => heard.stopped.push(this.name);
    pause = () => {};
    playing = () => false;
    seek = () => 0;
    unload = () => {};
  },
}));

class SilentAudio extends EventTarget {
  volume = 0;
  paused = true;
  readyState = 4;
  duration = 180;
  currentTime = 0;
  play = async () => {
    this.paused = false;
  };
  pause = () => {
    this.paused = true;
  };
  load = () => {};
  removeAttribute = () => {};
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

async function setup() {
  vi.resetModules();
  const page = Object.assign(new EventTarget(), {
    documentElement: { dataset: {} as Record<string, string>, lang: "" },
    querySelector: () => null,
    title: "",
    hidden: false,
  });
  vi.stubGlobal("document", page);
  vi.stubGlobal(
    "window",
    Object.assign(new FakeWindow(), {
      localStorage: { getItem: () => null, setItem: () => {} },
      matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    }),
  );
  vi.stubGlobal("Audio", SilentAudio);
  const { director } = await import("../director/director.js");
  const { getSettings, updateSettings } = await import("../settings/store.js");
  const { startAudio } = await import("./audio.js");
  const { inStep } = await import("../net/in-step.js");
  let sounds: SceneAnimator | undefined;
  vi.spyOn(director, "registerPresenter").mockImplementation((presenter) => {
    sounds = presenter;
    return () => {};
  });
  const stop = startAudio(() => [0]);
  const play = (event: GameEvent, upcoming: readonly GameEvent[] = []) =>
    sounds?.animate(event, {
      seq: 1,
      previous: null,
      next: { players: [] },
      upcoming,
      salary: false,
      playbackRate: 1,
      reducedMotion: false,
    } as unknown as AnimationContext);
  return {
    play,
    stop,
    inStep,
    gain: () => volumeGain(getSettings().soundVolume),
    mute: (muted: boolean) => updateSettings({ muted }),
    hide: (hidden: boolean) => {
      page.hidden = hidden;
      page.dispatchEvent(new Event("visibilitychange"));
    },
  };
}

const walk: GameEvent = {
  type: "PlayerMoved",
  seat: 0,
  from: 1,
  position: 9,
  steps: 8,
} as GameEvent;
const end = { type: "GameOver" } as GameEvent;

beforeEach(() => {
  vi.useFakeTimers();
  heard.started.length = 0;
  heard.stopped.length = 0;
  heard.levels.length = 0;
  heard.loaded = true;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("starts every knock of a walk at its own level, never at full volume", async () => {
  const game = await setup();
  game.play(walk);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(heard.levels).toHaveLength(8);
  expect(new Set(heard.levels.map(([level]) => level))).toEqual(
    new Set([MIX.step * game.gain()]),
  );
  expect(heard.levels.map(([, rate]) => rate)).toEqual(
    heard.levels.map((_, index) => 1 + index * 0.03),
  );
  game.stop();
});

describe.each(["mute", "hide"] as const)("to %s the game", (silence) => {
  it("stops the sound that is playing", async () => {
    const game = await setup();
    game.play(end);
    expect(heard.started).toEqual(["victory"]);
    await vi.advanceTimersByTimeAsync(1_000);
    game[silence](true);
    expect(heard.stopped).toEqual(["victory"]);
    game.stop();
  });

  it("drops the knocks of a pawn on its way, even once sound is back", async () => {
    const game = await setup();
    game.play(walk);
    await vi.advanceTimersByTimeAsync(700);
    const knocks = heard.started.length;
    expect(knocks).toBeGreaterThan(0);
    game[silence](true);
    await vi.advanceTimersByTimeAsync(100);
    game[silence](false);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(heard.started).toHaveLength(knocks);
    game.stop();
  });

  it("plays nothing new meanwhile", async () => {
    const game = await setup();
    game[silence](true);
    game.play(end);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(heard.started).toEqual([]);
    game.stop();
  });
});

it.each([
  ["a phone passes with its television", true],
  ["a second television plays to its end", false],
])("cuts the knocks of a walk that %s: %s", async (_, phone) => {
  const game = await setup();
  game.inStep.connect(() => {}, phone);
  game.play(walk);
  await vi.advanceTimersByTimeAsync(700);
  const knocks = heard.started.length;
  expect(knocks).toBeGreaterThan(0);
  game.inStep.hear({ type: "shown", seq: 3 });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(heard.started.length > knocks).toBe(!phone);
  game.stop();
});

it("waits for the plane of one's own flight when its file is still loading", async () => {
  heard.loaded = false;
  const game = await setup();
  const leave: GameEvent = {
    type: "TravelOptionChanged",
    seat: 0,
    available: false,
  };
  game.play(leave, [walk]);
  await vi.advanceTimersByTimeAsync(250);
  expect(heard.started).toEqual([]);
  heard.loaded = true;
  await vi.advanceTimersByTimeAsync(100);
  expect(heard.started).toEqual(["travel"]);
  game.stop();
});
