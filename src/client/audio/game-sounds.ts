import type { GameEvent, Seat } from "../../shared/engine/index.js";
import type { AnimationContext, SceneAnimator } from "../director/director.js";
import type { SoundId } from "./catalogue.js";
import { type Cue, cuesFor } from "./cues.js";
import { AUDIO_TIMING, MIX } from "./mix.js";

/** What the sounds need from the browser; tests pass their own. */
export type SoundOutput = {
  /** Starts a file at once; its length in milliseconds, 0 if it cannot yet. */
  play: (sound: SoundId, gain: number, rate: number) => number;
  /** Fades the main sound out and stops it. */
  stop: (sound: SoundId) => void;
  now: () => number;
  /** The clock of the sound itself: it stops whenever nothing can be heard. */
  heard: () => number;
  /** Calls back later; the returned function cancels it. */
  after: (delay: number, callback: () => void) => () => void;
  random: () => number;
};

const STEPS = ["step-1", "step-2", "step-3"] as const;
const victory = (sound: SoundId) => sound === "victory";

/**
 * Plays the Director's events with one main sound at a time. A new sound takes
 * over from the one playing, which keeps a minimum time to be heard, or all of
 * its time for a `whole` one; a single sound can wait for that, the latest one,
 * and not for long. The Director never waits for audio.
 */
export class GameSounds implements SceneAnimator {
  private current: { cue: Cue; start: number; end: number } | null = null;
  private waiting: { cue: Cue; cancel: () => void } | null = null;
  private lastStart = new Map<SoundId, number>();
  private lastStep = Number.NEGATIVE_INFINITY;
  private timers = new Set<() => void>();
  /** The event that plays, and on a phone the last one its television has shown. */
  private seq = 0;
  private shown: number | null = null;
  /** Lets dice that are still in the air be heard now. */
  private land = () => {};
  private output: SoundOutput;
  private localSeats: () => readonly Seat[];

  constructor(output: SoundOutput, localSeats: () => readonly Seat[]) {
    this.output = output;
    this.localSeats = localSeats;
  }

  animate = (event: GameEvent, context: AnimationContext) => {
    this.seq = context.seq;
    this.land = () => {};
    if (this.shown !== null) {
      if (context.seq < this.shown) return Promise.resolve();
      // The graphics of a phone say nothing of the board in front of it.
      context = { ...context, reducedMotion: false };
    }
    const { main, steps } = cuesFor(event, context, this.localSeats());
    // First, so the knock that falls at the same moment gives way.
    if (main) {
      let heard = false;
      const play = () => {
        if (!heard) this.request(main);
        heard = true;
      };
      this.schedule(main.at, play);
      if (event.type === "DiceRolled") this.land = play;
      if (context.seq === this.shown) this.land();
    }
    const [first = 0, second = Number.POSITIVE_INFINITY] = steps;
    const apart = Math.min(AUDIO_TIMING.lateStepGap, (second - first) / 2);
    steps.forEach((at, index) => {
      this.schedule(at, () => this.step(index, apart));
    });
    return Promise.resolve();
  };

  snap = () => {};

  /**
   * The television in front of this phone has shown this event, and is past all
   * those before it: the phone leaves them at once, and so do their sounds. In
   * still pictures the dice lie there at once. Null without a television.
   */
  pass = (seq: number | null) => {
    this.shown = seq;
    if (seq === null) return;
    if (this.seq < seq) this.forget();
    else if (this.seq === seq) this.land();
  };

  /** The view jumped to another state: whatever was coming no longer applies. */
  cancel = () => {
    this.forget();
    if (this.current && this.current.end > this.output.now())
      this.output.stop(this.current.cue.sound);
    this.current = null;
  };

  private forget() {
    for (const cancel of this.timers) cancel();
    this.timers.clear();
    this.land = () => {};
    this.waiting?.cancel();
    this.waiting = null;
  }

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

  private step(index: number, apart: number) {
    if (this.playing() || this.waiting) return;
    const now = this.output.heard();
    if (Math.abs(now - this.lastStep) < apart) return;
    this.lastStep = now;
    const sound = STEPS[index % STEPS.length] ?? STEPS[0];
    // The knocks climb a little, like the original wooden tick of the walk.
    this.output.play(sound, MIX.step, 1 + Math.min(index, 11) * 0.03);
  }

  /** `due` is the moment of the animation the sound belongs to. */
  private request(cue: Cue, due = this.output.now()) {
    const now = this.output.now();
    const last = this.lastStart.get(cue.sound);
    if (last !== undefined && now - last < AUDIO_TIMING.repeatGap) return;
    const playing = this.playing();
    if (!playing) {
      this.start(cue, due);
      return;
    }
    // Nothing talks over the applause that closes the game.
    if (victory(playing.cue.sound)) return;
    const free = playing.cue.whole
      ? playing.end
      : playing.start + AUDIO_TIMING.minimumHeard;
    if (!victory(cue.sound)) {
      const patience =
        cue.sound === "salary"
          ? AUDIO_TIMING.salaryWait
          : AUDIO_TIMING.longestWait;
      if (free - due > patience) return;
      const first = this.waiting?.cue;
      if (first && (first.whole || victory(first.sound))) return;
    }
    this.waiting?.cancel();
    this.waiting = null;
    if (free <= now) {
      this.start(cue, due);
      return;
    }
    const cancel = this.output.after(free - now, () => {
      this.waiting = null;
      this.start(cue, due);
    });
    this.waiting = { cue, cancel };
  }

  private start(cue: Cue, due: number) {
    const playing = this.playing();
    if (playing) this.output.stop(playing.cue.sound);
    const start = this.output.now();
    const length = this.output.play(
      cue.sound,
      MIX.effect * (cue.own ? 1 : MIX.others),
      // A few percent up or down, so a repeated sound is never a machine.
      0.97 + this.output.random() * 0.06,
    );
    if (length === 0) {
      // The file is still on its way, as just after a reload. A long sound is
      // worth starting a little late; a short one has missed its moment.
      if (
        cue.whole &&
        start + AUDIO_TIMING.retry - due <= AUDIO_TIMING.longestWait
      )
        this.schedule(AUDIO_TIMING.retry, () => this.request(cue, due));
      return;
    }
    this.lastStart.set(cue.sound, start);
    this.current = { cue, start, end: start + length };
  }
}
