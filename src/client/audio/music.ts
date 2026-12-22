import type { MusicId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";

/** Where the player is: the home screen and waiting room, or a match. */
export type MusicScene = "lobby" | "game";

export const PLAYLISTS: Record<MusicScene, readonly MusicId[]> = {
  lobby: ["local-forecast-elevator"],
  game: [
    "bossa-antigua",
    "lobby-time",
    "bassa-island",
    "plain-loafer",
    "peppy-pepe",
  ],
};

/** One piece being streamed. */
export type MusicTrack = {
  play: () => void;
  pause: () => void;
  /** Moves the volume to this gain, from wherever it is. */
  fade: (gain: number, duration: number) => void;
  /** Milliseconds left, or null while the length is unknown. */
  remaining: () => number | null;
  /** Stops it and frees its download. */
  unload: () => void;
};
export type MusicOutput = {
  open: (id: MusicId, onFailure: () => void) => MusicTrack;
  after: (delay: number, callback: () => void) => () => void;
  random: () => number;
};

const CHECK_EVERY = 500;
const RETRY_AFTER = 5_000;
/** Offline or blocked: stay silent until the scene changes or sound returns. */
const MAX_FAILURES = 3;

/**
 * The background music: one piece per scene, crossfaded at its end into the
 * next one of a shuffled playlist, and into the other scene's when it changes.
 */
export class MusicPlayer {
  private output: MusicOutput;
  private scene: MusicScene | null = null;
  private track: { id: MusicId; handle: MusicTrack } | null = null;
  private bag: MusicId[] = [];
  private lastId: MusicId | null = null;
  private gain = 0;
  private level = 1;
  private active = false;
  private failures = 0;
  private cancelCheck: (() => void) | null = null;
  private cancelPause: (() => void) | null = null;
  private cancelDuck: (() => void) | null = null;
  private leaving = new Map<MusicTrack, () => void>();

  constructor(output: MusicOutput) {
    this.output = output;
  }

  setScene(scene: MusicScene) {
    if (scene === this.scene) return;
    this.scene = scene;
    this.bag = [];
    this.failures = 0;
    if (this.active) this.next(AUDIO_TIMING.sceneFade);
    else this.drop();
  }

  setGain(gain: number) {
    if (gain === this.gain) return;
    this.gain = gain;
    if (this.active) this.track?.handle.fade(this.gain * this.level, 60);
  }

  /** Muted or hidden, the music pauses and later resumes where it was. */
  setActive(active: boolean) {
    if (active === this.active) return;
    this.active = active;
    this.cancelPause?.();
    this.cancelPause = null;
    const handle = this.track?.handle;
    if (!active) {
      this.cancelCheck?.();
      this.cancelCheck = null;
      for (const [track, cancel] of this.leaving) {
        cancel();
        track.unload();
      }
      this.leaving.clear();
      if (!handle) return;
      handle.fade(0, AUDIO_TIMING.pauseFade);
      this.cancelPause = this.output.after(AUDIO_TIMING.pauseFade, () => {
        this.cancelPause = null;
        handle.pause();
      });
      return;
    }
    this.failures = 0;
    if (!handle) {
      this.next(AUDIO_TIMING.sceneFade);
      return;
    }
    handle.play();
    handle.fade(this.gain * this.level, AUDIO_TIMING.pauseFade);
    this.watch();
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
    this.cancelCheck?.();
    this.cancelPause?.();
    this.cancelDuck?.();
    for (const [track, cancel] of this.leaving) {
      cancel();
      track.unload();
    }
    this.leaving.clear();
    this.drop();
    this.active = false;
  }

  private drop() {
    this.cancelPause?.();
    this.cancelPause = null;
    this.track?.handle.unload();
    this.track = null;
  }

  /** Every piece once in a random order, never the same one twice in a row. */
  private draw(scene: MusicScene): MusicId {
    if (!this.bag.length) {
      this.bag = [...PLAYLISTS[scene]];
      for (let index = this.bag.length - 1; index > 0; index--) {
        const other = Math.floor(this.output.random() * (index + 1));
        const swapped = this.bag[index] as MusicId;
        this.bag[index] = this.bag[other] as MusicId;
        this.bag[other] = swapped;
      }
      if (this.bag.length > 1 && this.bag.at(-1) === this.lastId)
        this.bag.reverse();
    }
    const id = this.bag.pop() as MusicId;
    this.lastId = id;
    return id;
  }

  private next(fade: number) {
    const { scene } = this;
    if (!scene || !this.active) return;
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
    const id = this.draw(scene);
    const handle = this.output.open(id, () => this.failed(handle));
    this.track = { id, handle };
    handle.play();
    handle.fade(this.gain * this.level, fade);
    this.watch();
  }

  private failed(handle: MusicTrack) {
    if (this.track?.handle !== handle) return;
    this.drop();
    this.cancelCheck?.();
    this.cancelCheck = null;
    this.failures += 1;
    if (this.active && this.failures < MAX_FAILURES)
      this.cancelCheck = this.output.after(RETRY_AFTER, () =>
        this.next(AUDIO_TIMING.sceneFade),
      );
  }

  private watch() {
    this.cancelCheck?.();
    this.cancelCheck = this.output.after(CHECK_EVERY, () => {
      this.cancelCheck = null;
      const left = this.track?.handle.remaining() ?? null;
      if (left !== null) this.failures = 0;
      if (left !== null && left <= AUDIO_TIMING.crossfade)
        this.next(AUDIO_TIMING.crossfade);
      else this.watch();
    });
  }
}
