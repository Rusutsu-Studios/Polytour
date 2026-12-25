import type { MusicId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";
import { type Airing, airingAt, type MusicScene } from "./timeline.js";

/** One piece, which keeps itself where the timeline says. */
export type MusicTrack = {
  /** Plays, from the place everybody has reached. */
  play: () => void;
  pause: () => void;
  /** Moves the volume to this gain, from wherever it is. */
  fade: (gain: number, duration: number) => void;
  /** Stops it and frees its download. */
  unload: () => void;
};
export type MusicOutput = {
  open: (
    id: MusicId,
    /** Milliseconds into the piece at which everybody is now. */
    position: () => number,
    on: { ready: () => void; failure: () => void },
  ) => MusicTrack;
  after: (delay: number, callback: () => void) => () => void;
  /** The time every player shares: the server's. */
  now: () => number;
};
type Loaded = Airing & { handle: MusicTrack; ready: boolean };

const CHECK_EVERY = 500;
/** The next piece downloads this long before its start, so that it is on time. */
const LOAD_AHEAD = 30_000;
const RETRY_AFTER = 5_000;
/** Offline or blocked: stay silent until the scene changes or sound returns. */
const MAX_FAILURES = 3;

const same = (a: Airing | null, b: Airing) =>
  a?.id === b.id && a.startsAt === b.startsAt;

/**
 * The background music. The timeline says which piece plays; this follows it,
 * crossfading from one piece to the next and from one scene to the other.
 */
export class MusicPlayer {
  private output: MusicOutput;
  private scene: MusicScene | null = null;
  /** The piece being heard, or paused while the sound is off. */
  private track: Loaded | null = null;
  /** The piece that takes over once it is downloaded and its time has come. */
  private coming: Loaded | null = null;
  private gain = 0;
  private level = 1;
  private active = false;
  private failures = 0;
  private cancelCheck: (() => void) | null = null;
  private cancelRetry: (() => void) | null = null;
  private cancelPause: (() => void) | null = null;
  private cancelDuck: (() => void) | null = null;
  private leaving = new Map<MusicTrack, () => void>();

  constructor(output: MusicOutput) {
    this.output = output;
  }

  setScene(scene: MusicScene) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.forgive();
    this.follow();
  }

  setGain(gain: number) {
    if (gain === this.gain) return;
    this.gain = gain;
    if (this.active) this.track?.handle.fade(this.gain * this.level, 60);
  }

  /** Muted or hidden, the music pauses. It comes back where the others are. */
  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    this.cancelPause?.();
    this.cancelPause = null;
    const { track } = this;
    if (!active) {
      this.quiet();
      if (!track) return;
      track.handle.fade(0, AUDIO_TIMING.pauseFade);
      this.cancelPause = this.output.after(AUDIO_TIMING.pauseFade, () => {
        this.cancelPause = null;
        track.handle.pause();
      });
      return;
    }
    this.forgive();
    if (track && this.scene) {
      if (same(track, airingAt(this.scene, this.output.now()).current)) {
        track.handle.play();
        track.handle.fade(this.gain * this.level, AUDIO_TIMING.pauseFade);
      } else this.drop();
    }
    this.follow();
  }

  /** Steps back for a while, behind a sound that carries the moment. */
  duck(level: number, duration: number) {
    this.cancelDuck?.();
    this.level = level;
    if (this.active) this.track?.handle.fade(this.gain * level, 400);
    this.cancelDuck = this.output.after(duration, () => {
      this.cancelDuck = null;
      this.level = 1;
      if (this.active) this.track?.handle.fade(this.gain, 1_500);
    });
  }

  dispose() {
    this.active = false;
    this.cancelDuck?.();
    this.quiet();
    this.drop();
  }

  /** Leaves the current piece alone: no other one is heard, awaited or loaded. */
  private quiet() {
    this.cancelCheck?.();
    this.cancelCheck = null;
    this.forgive();
    this.coming?.handle.unload();
    this.coming = null;
    for (const [track, cancel] of this.leaving) {
      cancel();
      track.unload();
    }
    this.leaving.clear();
  }

  private drop() {
    this.cancelPause?.();
    this.cancelPause = null;
    this.track?.handle.unload();
    this.track = null;
  }

  private forgive() {
    this.failures = 0;
    this.cancelRetry?.();
    this.cancelRetry = null;
  }

  /** Brings the music to what the timeline says, now and at each change. */
  private follow() {
    this.cancelCheck?.();
    this.cancelCheck = null;
    if (!this.scene || !this.active) return;
    const now = this.output.now();
    const { current, next } = airingAt(this.scene, now);
    // The piece before goes on until this one can be heard.
    if (!same(this.track, current)) {
      this.load(current);
      if (this.coming?.ready) this.enter(this.coming, now);
    } else if (next.startsAt - now <= LOAD_AHEAD) this.load(next);
    else this.load(null);
    this.cancelCheck = this.output.after(
      Math.max(1, Math.min(CHECK_EVERY, next.startsAt - now)),
      () => this.follow(),
    );
  }

  private load(airing: Airing | null) {
    if (airing ? same(this.coming, airing) : !this.coming) return;
    this.coming?.handle.unload();
    this.coming = null;
    if (!airing || this.cancelRetry || this.failures >= MAX_FAILURES) return;
    const loaded: Loaded = {
      ...airing,
      ready: false,
      handle: this.output.open(
        airing.id,
        () => this.output.now() - airing.startsAt,
        {
          ready: () => {
            loaded.ready = true;
            if (this.coming === loaded) this.follow();
          },
          failure: () => this.failed(loaded),
        },
      ),
    };
    this.coming = loaded;
  }

  private enter(loaded: Loaded, now: number) {
    // On time, it starts over the end of the piece before.
    const fade =
      now - loaded.startsAt < AUDIO_TIMING.crossfade
        ? AUDIO_TIMING.crossfade
        : AUDIO_TIMING.sceneFade;
    const previous = this.track?.handle;
    if (previous) {
      previous.fade(0, fade);
      this.leaving.set(
        previous,
        this.output.after(fade, () => {
          this.leaving.delete(previous);
          previous.unload();
        }),
      );
    }
    this.coming = null;
    this.track = loaded;
    this.failures = 0;
    loaded.handle.play();
    loaded.handle.fade(this.gain * this.level, fade);
  }

  private failed(loaded: Loaded) {
    if (loaded === this.track) this.track = null;
    else if (loaded === this.coming) this.coming = null;
    else return;
    loaded.handle.unload();
    this.failures += 1;
    this.cancelRetry?.();
    this.cancelRetry = this.output.after(RETRY_AFTER, () => {
      this.cancelRetry = null;
      this.follow();
    });
  }
}
