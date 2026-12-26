/**
 * What stands out in the mix. Every file has the same loudness (see
 * tools/audio/build.ts), so these gains are the only place that sets levels.
 */
export const MIX = {
  music: 0.8,
  effect: 1,
  /** A pawn's knocks: about 13 dB under the dice, heard but never in the way. */
  step: 0.26,
  /** Someone else's action, next to one's own. */
  others: 0.6,
  /** Music level while the end-of-game applause plays. */
  duck: 0.3,
} as const;

/** Milliseconds. */
export const AUDIO_TIMING = {
  /** The end of one piece and the start of the next overlap this long. */
  crossfade: 3_000,
  /** On a television, a piece leaves this fast before the next one comes. */
  turn: 1_000,
  /** Entering or leaving a match. */
  sceneFade: 2_000,
  /** Muting, hiding the tab and coming back. */
  pauseFade: 300,
  /** A sound cut short by the next one fades this fast, so it never clicks. */
  cut: 120,
  /** Every action is heard at least this long before the next one takes over. */
  minimumHeard: 600,
  /** A sound that would come later than this after its action is dropped. */
  longestWait: 1_200,
  /** The salary may wait longer: the plane of a flight past Start plays first. */
  salaryWait: 2_500,
  /** How often a sound worth waiting for checks that its file has arrived. */
  retry: 100,
  /** The same action repeated sooner than this makes no second sound. */
  repeatGap: 1_500,
  /**
   * Knocks held up by a busy page or sound card would fall together, louder. A
   * pawn in a hurry hops faster than this: there, half of its rhythm is enough.
   */
  lateStepGap: 140,
} as const;

/** Hearing is logarithmic: the square gives the slider an even feel. */
export const volumeGain = (volume: number) => volume * volume;
