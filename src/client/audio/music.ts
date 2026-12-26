import type { MusicPlace } from "../net/in-step.js";
import type { MusicId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";
import type { MusicReport } from "./sound-report.js";
import { type Airing, airingAt, type MusicScene } from "./timeline.js";

/** One piece, which keeps itself where the timeline says. */
export type MusicTrack = {
  /** Plays, from the place everybody has reached. */
  play: () => void;
  pause: () => void;
  /** Pauses it, but a press may still start it where the browser asked for one. */
  rest: () => void;
  /** Moves the volume to this gain, from wherever it is. */
  fade: (gain: number, duration: number) => void;
  /** Milliseconds behind that place, or null while it is not heard. */
  late: () => number | null;
  /** That place has just moved: goes there at once, in one short dip. */
  correct: () => void;
  /** Stops it and frees its download. */
  unload: () => void;
};
export type MusicOutput = {
  open: (
    id: MusicId,
    /** Milliseconds into the piece at which everybody is now. */
    position: () => number,
    on: {
      ready: () => void;
      failure: () => void;
      /** On a television: it has played well for a while. */
      steady: () => void;
      /** On a television: it no longer plays, and nobody asked for that. */
      stopped: () => void;
    },
  ) => MusicTrack;
  after: (delay: number, callback: () => void) => () => void;
  /** The time every player shares: the server's. */
  now: () => number;
  /** A television: a second piece would stop the first one. */
  oneAtATime: boolean;
};
type Loaded = Airing & {
  handle: MusicTrack;
  /** Milliseconds: as late as the television that this phone stands beside. */
  behind: number;
  ready: boolean;
  started: boolean;
};

const CHECK_EVERY = 500;
/** The next piece downloads this long before its start, so that it is on time. */
const LOAD_AHEAD = 30_000;
const RETRY_AFTER = 5_000;
/** Offline or blocked: stay silent until the scene changes or sound returns. */
const MAX_FAILURES = 3;
/** Nobody touches a television to get its music back, so it goes on asking. */
const TELEVISION_RETRY = 15_000;
/**
 * A piece that a television stopped comes back almost at once: this leaves it the
 * time to be done with the last start. When that happens again and again it waits
 * longer and longer: silence is better than a second of music now and then. After
 * the last of these, the next piece gets its chance.
 */
const RESTART_AFTER = [500, 1_000, 2_000, 4_000, 8_000, 16_000];

const same = (a: Airing | null, b: Airing) =>
  a?.id === b.id && a.startsAt === b.startsAt;

/**
 * The background music. The timeline says which piece plays; this follows it,
 * crossfading from one piece to the next and from one scene to the other. On a
 * television, which plays one media at a time, one leaves before the next comes.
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
  /** The last thing a television told of its own music. */
  private beside: MusicPlace | null = null;
  private active = false;
  private failures = 0;
  private stops = 0;
  private cancelRestart: (() => void) | null = null;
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
      if (same(track, airingAt(this.scene, this.now()).current))
        this.play(track, AUDIO_TIMING.pauseFade);
      else this.drop();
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

  /** Where the piece being heard is, for the phones in front of a television. */
  place(): MusicPlace | null {
    const late = this.active ? this.track?.handle.late() : null;
    return this.track && typeof late === "number"
      ? { startsAt: this.track.startsAt, late: Math.round(late) }
      : null;
  }

  /** What this plays or waits for, for the debug tab of the settings. */
  report(): MusicReport {
    const piece = this.track ?? this.coming;
    return {
      piece: piece?.id ?? null,
      ready: piece?.ready ?? false,
      late: this.track?.handle.late() ?? null,
      behind: this.track?.behind ?? 0,
      lost: !piece && this.failures >= MAX_FAILURES,
    };
  }

  /**
   * Plays along with a television, which starts late and stays so. Its word is
   * about one piece: the next one is on time until it says otherwise.
   */
  playBeside(place: MusicPlace) {
    this.beside = place;
    for (const loaded of [this.track, this.coming]) {
      if (loaded?.startsAt !== place.startsAt || loaded.behind === place.late)
        continue;
      loaded.behind = place.late;
      loaded.handle.correct();
    }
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
    this.cancelRestart?.();
    this.cancelRestart = null;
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
    this.stops = 0;
  }

  /** A television turns early, so that the next piece starts on its time. */
  private now() {
    return this.output.now() + (this.output.oneAtATime ? AUDIO_TIMING.turn : 0);
  }

  /** Brings the music to what the timeline says, now and at each change. */
  private follow() {
    this.cancelCheck?.();
    this.cancelCheck = null;
    if (!this.scene || !this.active) return;
    const now = this.now();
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
      started: false,
      behind: this.beside?.startsAt === airing.startsAt ? this.beside.late : 0,
      handle: this.output.open(
        airing.id,
        () => this.output.now() - airing.startsAt - loaded.behind,
        {
          ready: () => {
            loaded.ready = true;
            if (this.coming === loaded) this.follow();
          },
          failure: () => this.failed(loaded),
          steady: () => {
            // It owes nothing any more for the stops before.
            if (loaded === this.track) this.stops = 0;
          },
          stopped: () => this.stopped(loaded),
        },
      ),
    };
    this.coming = loaded;
  }

  private enter(loaded: Loaded, now: number) {
    // On time, it starts over the end of the piece before.
    const fade = this.output.oneAtATime
      ? AUDIO_TIMING.turn
      : now - loaded.startsAt < AUDIO_TIMING.crossfade
        ? AUDIO_TIMING.crossfade
        : AUDIO_TIMING.sceneFade;
    const previous = this.track?.handle;
    if (previous) {
      previous.fade(0, fade);
      this.leaving.set(
        previous,
        this.output.after(fade, () => {
          this.leaving.delete(previous);
          // Before it goes, or the silent clip would take the player between them.
          this.begin(fade);
          previous.unload();
        }),
      );
    }
    this.coming = null;
    this.track = loaded;
    this.failures = 0;
    this.cancelRestart?.();
    this.cancelRestart = null;
    this.begin(fade);
  }

  /** Starts the piece that came in, if nothing has to leave before it. */
  private begin(fade: number) {
    if (!this.track || this.track.started) return;
    if (this.output.oneAtATime && this.leaving.size > 0) return;
    this.play(this.track, fade);
  }

  private play(loaded: Loaded, fade: number) {
    loaded.started = true;
    loaded.handle.play();
    loaded.handle.fade(this.gain * this.level, fade);
  }

  private stopped(loaded: Loaded) {
    if (loaded !== this.track || !this.active) return;
    const delay = RESTART_AFTER[this.stops];
    if (delay === undefined) return loaded.handle.rest();
    this.stops += 1;
    this.cancelRestart?.();
    this.cancelRestart = this.output.after(delay, () => {
      this.cancelRestart = null;
      this.play(loaded, AUDIO_TIMING.pauseFade);
    });
  }

  private failed(loaded: Loaded) {
    if (loaded === this.track) this.track = null;
    else if (loaded === this.coming) this.coming = null;
    else return;
    loaded.handle.unload();
    this.failures += 1;
    this.cancelRetry?.();
    const later = this.output.oneAtATime && this.failures >= MAX_FAILURES;
    this.cancelRetry = this.output.after(
      later ? TELEVISION_RETRY : RETRY_AFTER,
      () => {
        this.cancelRetry = null;
        if (later) this.failures = 0;
        this.follow();
      },
    );
  }
}
