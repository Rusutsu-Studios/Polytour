import type { GameEvent, Seat } from "../../shared/engine/index.js";
import type { AnimationContext, SceneAnimator } from "../director/director.js";
import type { SoundId } from "./catalogue.js";
import { type Cue, cuesFor } from "./cues.js";
import { AUDIO_TIMING, MIX } from "./mix.js";

/** What the sounds need from the browser; tests pass their own. */
export type SoundOutput = {
  /** Starts a file at once and returns its length in milliseconds. */
  play: (sound: SoundId, gain: number, rate: number) => number;
  /** Fades the main sound out and stops it. */
  stop: (sound: SoundId) => void;
  now: () => number;
  /** Calls back later; the returned function cancels it. */
  after: (delay: number, callback: () => void) => () => void;
  random: () => number;
};

const STEPS = ["step-1", "step-2", "step-3"] as const;
const victory = (sound: SoundId) => sound === "victory";

/**
 * Plays the Director's events with one main sound at a time. A new sound takes
 * over from the one playing, which keeps a minimum time to be heard; a single
 * sound can wait for that, the latest one. The Director never waits for audio.
 */
export class GameSounds implements SceneAnimator {
  private current: { sound: SoundId; start: number; end: number } | null = null;
  private waiting: { cue: Cue; cancel: () => void } | null = null;
  private lastStart = new Map<SoundId, number>();
  private timers = new Set<() => void>();
  private output: SoundOutput;
  private localSeats: () => readonly Seat[];

  constructor(output: SoundOutput, localSeats: () => readonly Seat[]) {
    this.output = output;
    this.localSeats = localSeats;
  }

  animate = (event: GameEvent, context: AnimationContext) => {
    const { main, steps } = cuesFor(event, context, this.localSeats());
    // First, so the knock that falls at the same moment gives way.
    if (main) this.schedule(main.at, () => this.request(main));
    steps.forEach((at, index) => {
      this.schedule(at, () => this.step(index));
    });
    return Promise.resolve();
  };

  snap = () => {};

  /** The view jumped to another state: whatever was coming no longer applies. */
  cancel = () => {
    for (const cancel of this.timers) cancel();
    this.timers.clear();
    this.waiting?.cancel();
    this.waiting = null;
    if (this.current && this.current.end > this.output.now())
      this.output.stop(this.current.sound);
    this.current = null;
  };

  private schedule(delay: number, callback: () => void) {
    if (delay <= 0) {
      callback();
      return;
    }
    const cancel = this.output.after(delay, () => {
      this.timers.delete(cancel);
      callback();
    });
    this.timers.add(cancel);
  }

  private playing() {
    return this.current && this.current.end > this.output.now()
      ? this.current
      : null;
  }

  private step(index: number) {
    if (this.playing() || this.waiting) return;
    const sound = STEPS[index % STEPS.length] ?? STEPS[0];
    // The knocks climb a little, like the original wooden tick of the walk.
    this.output.play(sound, MIX.step, 1 + Math.min(index, 11) * 0.03);
  }

  private request(cue: Cue) {
    const now = this.output.now();
    const last = this.lastStart.get(cue.sound);
    if (last !== undefined && now - last < AUDIO_TIMING.repeatGap) return;
    const playing = this.playing();
    if (!playing) {
      this.start(cue);
      return;
    }
    // Nothing talks over the applause that closes the game.
    if (victory(playing.sound)) return;
    if (this.waiting) {
      if (victory(this.waiting.cue.sound)) return;
      this.waiting.cancel();
      this.waiting = null;
    }
    const wait = playing.start + AUDIO_TIMING.minimumHeard - now;
    if (wait <= 0) {
      this.start(cue);
      return;
    }
    const cancel = this.output.after(wait, () => {
      this.waiting = null;
      this.start(cue);
    });
    this.waiting = { cue, cancel };
  }

  private start(cue: Cue) {
    const playing = this.playing();
    if (playing) this.output.stop(playing.sound);
    const start = this.output.now();
    const length = this.output.play(
      cue.sound,
      MIX.effect * (cue.own ? 1 : MIX.others),
      // A few percent up or down, so a repeated sound is never a machine.
      0.97 + this.output.random() * 0.06,
    );
    this.lastStart.set(cue.sound, start);
    this.current = { sound: cue.sound, start, end: start + length };
  }
}
