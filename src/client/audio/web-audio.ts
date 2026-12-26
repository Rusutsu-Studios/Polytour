import { appleSound } from "./apple-sound.js";
import type { Effects, SoundEngine } from "./audio.js";
import { latencyOf, openBufferTrack } from "./buffer-track.js";
import { type MusicId, SOUND_IDS, type SoundId } from "./catalogue.js";
import { type Decoded, openSoundFile } from "./decode.js";
import { AUDIO_TIMING } from "./mix.js";
import { MUSIC_RATE } from "./mp3.js";
import type { SoundReport } from "./sound-report.js";

/** Milliseconds: the last fades are over by then. */
const SLEEP_AFTER = 600;
/** Asked for again this long after a refusal, a few times, then at each touch. */
const RETRY_AFTER = 1_000;
const TRIES = 4;
/** A minute of sound makes up for the tries before. */
const FORGIVEN = 60_000;
/** How often to see whether the clock of an output that runs moves at all. */
const PULSE = 1_000;
/** And how many of these until a call that goes on is asked about again. */
const ASK_AGAIN = 5;
/** The level is measured this long after the last question. */
const METER_LASTS = 3_000;

/**
 * All the sound of an iPhone or an iPad, through the one output that a gesture
 * opened (apple-sound.ts). A call, another tab or the lock button can take it away
 * at any time: it is asked for again when that ends, when the page is seen and at
 * every touch.
 */
export function openWebAudio(beside: () => boolean): SoundEngine {
  const { context, note } = appleSound;
  if (!context) throw new Error("No output");
  const output = context.createGain();
  output.connect(context.destination);

  let wanted = false;
  let tries = 0;
  /** The phone said no, instead of leaving the question open. */
  let refused = false;
  let lastTry = Number.NEGATIVE_INFINITY;
  let sleep: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const ask = (again?: () => void) => {
    refused = false;
    context.resume().catch((error) => {
      refused = true;
      note("resume", error);
      again?.();
    });
  };
  const wake = () => {
    clearTimeout(retry);
    if (!wanted || document.hidden || context.state === "running") return;
    // During a call it would only wait. The phone says when that is over.
    if (context.state === "interrupted") return;
    const now = performance.now();
    if (now - lastTry > FORGIVEN) tries = 0;
    if (tries >= TRIES) return;
    tries += 1;
    lastTry = now;
    ask(() => {
      retry = setTimeout(wake, RETRY_AFTER * tries);
    });
  };
  /** The page was hidden, and the output has not started since. */
  let away = false;
  /** The page is back, or the sound: whatever the state, it is worth asking. */
  const insist = () => {
    tries = 0;
    if (!wanted || document.hidden) return;
    // A phone locked before the output slept can come back with one that says it
    // runs, moves its clock, and is silent. Only a new start brings the sound
    // back: https://bugs.webkit.org/show_bug.cgi?id=276687
    if (away && context.state === "running")
      context.suspend().catch((error) => note("suspend", error));
    away = false;
    ask();
  };
  let heartbeat = -1;
  let before = context.state;
  let still = 0;
  const pulse = setInterval(() => {
    const { currentTime, state } = context;
    const stands = wanted && currentTime === heartbeat && state === before;
    heartbeat = currentTime;
    before = state;
    still = stands ? still + 1 : 0;
    // The end of a call can be missed. A game opened during one is not told of it
    // at all: its first question stays without an answer.
    const waits =
      state === "interrupted" || (state === "suspended" && !refused);
    if (waits && still % ASK_AGAIN === 1) insist();
    // An output can say that it runs and stand still: it starts again then.
    if (state !== "running" || still !== 2) return;
    note("clock", new Error("stopped"));
    context.suspend().catch((error) => note("suspend", error));
  }, PULSE);

  const effects = openEffects(context, output);
  const followState = () => {
    refused = false;
    if (context.state !== "running") effects.cut();
    wake();
  };
  context.addEventListener("statechange", followState);
  window.addEventListener("pageshow", insist);

  const decoder = new OfflineAudioContext(2, 1, MUSIC_RATE);
  /** The last piece it decoded, without the sound: only its track holds that. */
  let latest: SoundReport["file"] = null;
  const openPiece = async (piece: MusicId, signal: AbortSignal) => {
    const file = await openSoundFile(piece, decoder, note, signal);
    return {
      decode: async () => {
        const decoded = await file.decode();
        const silence = Math.round(decoded.from * 1_000);
        latest = { type: decoded.file, silence };
        return decoded;
      },
    };
  };

  let meter: AnalyserNode | null = null;
  let meterEnds: ReturnType<typeof setTimeout> | undefined;
  /** Nothing is measured, and nothing costs, while nobody asks. */
  const level = () => {
    // It would tell for ever what it heard last.
    if (context.state !== "running" || still > 0) return null;
    clearTimeout(meterEnds);
    meterEnds = setTimeout(() => {
      if (meter) output.disconnect(meter);
      meter = null;
    }, METER_LASTS);
    if (!meter) {
      meter = context.createAnalyser();
      output.connect(meter);
      return null;
    }
    const samples = new Float32Array(meter.fftSize);
    meter.getFloatTimeDomainData(samples);
    const power =
      samples.reduce((sum, sample) => sum + sample * sample, 0) /
      samples.length;
    return power > 0 ? Math.round(10 * Math.log10(power)) : -100;
  };

  return {
    effects,
    openTrack: (id, position, on) =>
      openBufferTrack(
        id,
        position,
        on,
        { context, output, open: openPiece },
        beside,
      ),
    want: (now) => {
      appleSound.claim();
      wanted = now;
      away ||= document.hidden;
      clearTimeout(sleep);
      if (now) insist();
      // Asleep, it leaves the phone to the player's own music.
      else
        sleep = setTimeout(() => {
          context.suspend().catch((error) => note("suspend", error));
        }, SLEEP_AFTER);
    },
    report: () => ({
      path: "web-audio",
      state: context.state,
      rate: context.sampleRate,
      latency: Math.round(latencyOf(context) * 1_000),
      file: latest,
      level: level(),
    }),
    dispose: () => {
      wanted = false;
      clearTimeout(sleep);
      clearTimeout(retry);
      clearTimeout(meterEnds);
      clearInterval(pulse);
      context.removeEventListener("statechange", followState);
      window.removeEventListener("pageshow", insist);
      effects.unload();
      output.disconnect();
      context.suspend().catch(() => {});
    },
  };
}

/** The effects, a few seconds each, stay in memory: about 7 MB in all. */
function openEffects(
  context: AudioContext,
  output: AudioNode,
): Effects & { cut: () => void } {
  const { note } = appleSound;
  /** Null while a file is on its way. */
  const files = new Map<SoundId, Decoded | null>();
  type Voice = { source: AudioBufferSourceNode; gain: GainNode };
  const latest = new Map<SoundId, Voice>();
  const sounding = new Set<Voice>();
  const drop = (voice: Voice) => {
    sounding.delete(voice);
    voice.source.disconnect();
    voice.gain.disconnect();
  };
  const cut = () => {
    for (const voice of sounding) {
      voice.source.stop();
      drop(voice);
    }
  };
  return {
    load: () => {
      for (const id of SOUND_IDS) {
        if (files.has(id)) continue;
        files.set(id, null);
        openSoundFile(id, context, note)
          .then((file) => file.decode())
          .then(
            (decoded) => files.set(id, decoded),
            // Asked for again when the settings change or the page returns.
            () => files.delete(id),
          );
      }
    },
    play: (id, volume, rate) => {
      const file = files.get(id);
      if (!file || context.state !== "running") return 0;
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = file.buffer;
      source.playbackRate.value = rate;
      gain.gain.value = volume;
      source.connect(gain).connect(output);
      const voice = { source, gain };
      source.onended = () => drop(voice);
      source.start(0, file.from);
      sounding.add(voice);
      latest.set(id, voice);
      return ((file.buffer.duration - file.from) * 1_000) / rate;
    },
    stop: (id) => {
      const voice = latest.get(id);
      if (!voice || !sounding.has(voice)) return;
      const { gain } = voice.gain;
      const now = context.currentTime;
      const end = now + AUDIO_TIMING.cut / 1_000;
      gain.setValueAtTime(gain.value, now);
      gain.linearRampToValueAtTime(0, end);
      voice.source.stop(end);
    },
    heard: () => context.currentTime * 1_000,
    loaded: () => [...files.values()].filter(Boolean).length,
    unload: () => {
      cut();
      files.clear();
    },
    cut,
  };
}
