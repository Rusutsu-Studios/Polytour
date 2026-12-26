import { MUSIC_LENGTHS, type MusicId } from "./catalogue.js";
import type { Decoded, SoundFile } from "./decode.js";
import type { MusicTrack } from "./music.js";

/** Milliseconds before a piece starts at which it is decoded, and not earlier. */
const DECODE_AHEAD = 8_000;

/** Seconds from here on: this is the clock of the sound. */
/** A start is asked for this much ahead, or its first moments would be lost. */
const START_IN = 0.05;
/** Two screens this close in one room make no echo. */
const TOGETHER = 0.02;
/** Further than this, they do: a phone beside a television starts again then. */
const ECHO = 0.05;
/** Alone, only further than this. */
const LOST = 0.25;
/** A sixth of a semitone at most, for a few seconds: nobody hears it. */
const LARGEST_NUDGE = 0.01;
/** The old place leaves while the new one comes: a short dip, never a hole. */
const LEAVE = 0.15;
const RETURN = 0.3;
/** How many such dips in a row, and how long a quiet time forgives them. */
const DIPS = 2;
const QUIET = 10;
const RAMP_STEPS = 16;

/** Milliseconds. The place is read soon after a start, then now and then. */
const FINDING_STEP = 40;
const KEEPING_STEP = 250;
/** The clock moves on in steps, so it is never early: the least late is right. */
const READINGS = 4;

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** Seconds from the clock of the sound to the loudspeaker, where it is told. */
export const latencyOf = ({
  outputLatency,
  baseLatency,
}: Pick<AudioContext, "outputLatency" | "baseLatency">): number =>
  [outputLatency, baseLatency].find((value) => value > 0 && value < 0.5) ?? 0;

/** A piece that sounds, from one start to the next. */
type Voice = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** It is at this place of the piece at this time. */
  at: number;
  place: number;
  /** For a while it plays faster or slower by this much. */
  nudge: { at: number; until: number; by: number };
};

/**
 * Plays a piece where everybody else is in it, on an iPhone: see track.ts for all
 * the others. There a media element may only start inside a gesture, one element
 * and one gesture at a time, and always plays at full volume. A piece decoded into
 * memory needs neither: once the output is open it starts by itself, exactly at
 * its place, and its level is ours.
 *
 * What it costs is memory, tens of megabytes: a piece is decoded just before its
 * start and let go as soon as it stops.
 */
export function openBufferTrack(
  id: MusicId,
  position: () => number,
  on: { ready: () => void; failure: () => void },
  {
    context,
    output,
    open,
  }: {
    context: AudioContext;
    output: AudioNode;
    open: (id: MusicId, signal: AbortSignal) => Promise<SoundFile>;
  },
  /** This is a phone in front of a television, which plays the same piece. */
  beside: () => boolean = () => false,
): MusicTrack {
  const length = MUSIC_LENGTHS[id] / 1_000;
  const level = context.createGain();
  level.gain.value = 0;
  level.connect(output);
  const download = new AbortController();
  let file: SoundFile | null = null;
  let piece: Decoded | null = null;
  let decoding = false;
  let ready = false;
  let wanted = false;
  let voice: Voice | null = null;
  let ramp = { from: 0, to: 0, at: 0, lasts: 0 };
  let watch: ReturnType<typeof setTimeout> | undefined;
  let readings: number[] = [];
  /** The first look after a start: the sound card may have taken its time. */
  let fresh = true;
  let dips = DIPS;
  let dipped = 0;

  const fail = () => {
    if (!download.signal.aborted) on.failure();
  };
  const prepare = () => {
    if (!file || piece || decoding) return;
    decoding = true;
    file.decode().then((decoded) => {
      decoding = false;
      // Paused in the meantime: it is decoded again when it is wanted.
      if (download.signal.aborted || (ready && !wanted)) return;
      piece = decoded;
      if (ready) return look();
      ready = true;
      on.ready();
    }, fail);
  };
  const prepareInTime = () => {
    const early = -position() - DECODE_AHEAD;
    if (early <= 0) prepare();
    // The shared clock may be corrected meanwhile.
    else watch = setTimeout(prepareInTime, Math.min(early, 1_000));
  };
  open(id, download.signal).then((opened) => {
    if (download.signal.aborted) return;
    file = opened;
    prepareInTime();
  }, fail);

  /** Two overlapping pieces keep a constant power, as on the other devices. */
  const levelAt = (time: number) => {
    const { from, to, at, lasts } = ramp;
    const progress = lasts > 0 ? clamp((time - at) / lasts, 0, 1) : 1;
    const angle = (progress * Math.PI) / 2;
    return to > from
      ? from + (to - from) * Math.sin(angle)
      : to + (from - to) * Math.cos(angle);
  };
  const gained = ({ nudge }: Voice, time: number) =>
    nudge.by * clamp(time - nudge.at, 0, nudge.until - nudge.at);
  /** Seconds behind everybody else, by what comes out of the phone now. */
  const lateness = (heard: Voice) => {
    const now = context.currentTime;
    const place =
      heard.place + now - heard.at + gained(heard, now) - latencyOf(context);
    return position() / 1_000 - place;
  };

  /** Stops it at once. Without its buffer, a sound that waits is let go too. */
  const hush = () => {
    readings = [];
    if (!voice) return;
    const { source, gain } = voice;
    voice = null;
    gain.gain.cancelScheduledValues(0);
    gain.gain.setValueAtTime(0, context.currentTime);
    source.stop();
    source.buffer = null;
    source.disconnect();
    gain.disconnect();
  };
  /** Starts at the place of the others, and lets the sound before it leave. */
  const begin = () => {
    readings = [];
    const now = context.currentTime;
    if (voice) {
      const { source, gain, at } = voice;
      gain.gain.cancelScheduledValues(0);
      gain.gain.setValueAtTime(clamp((now - at) / RETURN, 0, 1), now);
      gain.gain.linearRampToValueAtTime(0, now + LEAVE);
      source.stop(now + LEAVE);
      source.onended = () => {
        source.buffer = null;
        source.disconnect();
        gain.disconnect();
      };
      voice = null;
    }
    const place = position() / 1_000 + START_IN + latencyOf(context);
    if (!piece || place >= length) return;
    // Beside a television that is late, a piece may have to wait.
    const at = now + START_IN + Math.max(0, -place);
    const from = Math.max(0, place);
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = piece.buffer;
    source.connect(gain).connect(level);
    gain.gain.setValueAtTime(0, now);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + RETURN);
    source.start(at, piece.from + from);
    voice = {
      source,
      gain,
      at,
      place: from,
      nudge: { at: 0, until: 0, by: 0 },
    };
    fresh = true;
  };

  /** Goes to the place of the others, by the gentlest way that is quick enough. */
  const settle = (heard: Voice, late: number, told: boolean) => {
    const now = context.currentTime;
    const { nudge } = heard;
    const lost = Math.abs(late) > LOST;
    // What a nudge under way makes up for, unless that takes half a minute.
    const coming = lost
      ? 0
      : nudge.by * clamp(nudge.until - now, 0, nudge.until);
    const near = told || fresh || beside() ? ECHO : LOST;
    fresh = false;
    if ((lost || Math.abs(late) <= ECHO) && now - dipped > QUIET) dips = DIPS;
    if (Math.abs(late - coming) <= TOGETHER) return;
    if (Math.abs(late - coming) > near && (told || dips > 0)) {
      dips = Math.max(0, dips - 1);
      dipped = now;
      return begin();
    }
    const by = Math.sign(late) * LARGEST_NUDGE;
    const until = now + Math.abs(late) / LARGEST_NUDGE;
    heard.place += gained(heard, now);
    heard.nudge = { at: now, until, by };
    const rate = heard.source.playbackRate;
    rate.cancelScheduledValues(0);
    rate.setValueAtTime(1 + by, now);
    rate.setValueAtTime(1, until);
  };
  /** An output that a call has taken away stops its clock: nothing goes on. */
  const look = () => {
    if (!wanted || context.state !== "running") return hush();
    if (!voice) return begin();
    if (context.currentTime < voice.at || position() / 1_000 >= length) return;
    readings.push(lateness(voice));
    if (readings.length < READINGS) return;
    const late = Math.min(...readings);
    readings = [];
    settle(voice, late, false);
  };
  const keepPlace = () => {
    clearTimeout(watch);
    watch = setTimeout(
      () => {
        look();
        keepPlace();
      },
      fresh ? FINDING_STEP : KEEPING_STEP,
    );
  };
  context.addEventListener("statechange", look);

  const rest = () => {
    clearTimeout(watch);
    hush();
  };
  return {
    play: () => {
      wanted = true;
      if (piece) look();
      else prepare();
      keepPlace();
    },
    pause: () => {
      wanted = false;
      rest();
      piece = null;
    },
    rest,
    fade: (gain, duration) => {
      // While the output sleeps its clock does too, and the fade waits for it.
      const now = context.currentTime;
      const lasts = duration / 1_000;
      ramp = { from: levelAt(now), to: gain, at: now, lasts };
      level.gain.cancelScheduledValues(0);
      level.gain.setValueAtTime(ramp.from, now);
      for (let step = 1; step <= RAMP_STEPS; step += 1) {
        const time = now + (lasts * step) / RAMP_STEPS;
        level.gain.linearRampToValueAtTime(levelAt(time), time);
      }
    },
    late: () =>
      voice &&
      context.state === "running" &&
      context.currentTime >= voice.at &&
      position() / 1_000 < length
        ? lateness(voice) * 1_000
        : null,
    correct: () => {
      if (!voice) return;
      readings = [];
      settle(voice, lateness(voice), true);
    },
    unload: () => {
      wanted = false;
      download.abort();
      context.removeEventListener("statechange", look);
      rest();
      piece = null;
      file = null;
      level.disconnect();
    },
  };
}
