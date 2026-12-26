import type { MusicId } from "./catalogue.js";

/** How this browser plays: see docs/ANIMATION.md, Sound. */
export type SoundPath = "web-audio" | "player" | "television";

/** What the sound does right now, for the debug tab of the settings. */
export type SoundReport = {
  path: SoundPath;
  /** Of the output: its state, its rate in hertz, its delay in milliseconds. */
  state: string | null;
  rate: number | null;
  latency: number | null;
  /** Files of effects that can be heard. */
  effects: number;
  music: MusicReport;
  /** An iPhone only: the file it decoded, and the silence left out of it. */
  file: { type: string; silence: number } | null;
  /** Decibels sent to the loudspeaker, music and effects together. */
  level: number | null;
};
export type MusicReport = {
  piece: MusicId | null;
  /** Its file is there. */
  ready: boolean;
  /** Milliseconds from the place it should have, or null while not heard. */
  late: number | null;
  /** How far that is behind the shared clock, with the television in front. */
  behind: number;
  /** Too many failures: silence until the scene changes or sound returns. */
  lost: boolean;
};

let source: (() => SoundReport) | null = null;

/** Whoever makes the sound says how to ask, and null once it stops. */
export const reportSound = (read: (() => SoundReport) | null) => {
  source = read;
};
/** Null until the game may make sound: after a first touch, and not muted. */
export const readSound = (): SoundReport | null => source?.() ?? null;
