import { Howl, Howler } from "howler";
import type { Seat } from "../../shared/engine/index.js";
import { director } from "../director/director.js";
import { inStep } from "../net/in-step.js";
import { serverClock } from "../net/server-clock.js";
import type { MusicMedia } from "../screen-video.js";
import { getSettings, subscribeSettings } from "../settings/store.js";
import { audioUrl, SOUND_IDS, type SoundId } from "./catalogue.js";
import { GameSounds } from "./game-sounds.js";
import { AUDIO_TIMING, MIX, volumeGain } from "./mix.js";
import { type MusicOutput, MusicPlayer } from "./music.js";
import { reportSound, type SoundReport } from "./sound-report.js";
import { tellPlace } from "./tell-place.js";
import { openTrack } from "./track.js";
import type { openWebAudio } from "./web-audio.js";

/** What plays the short sounds. */
export type Effects = {
  /** Fetches the files, once. */
  load: () => void;
  /** Starts one; its length in milliseconds, 0 if it cannot yet. */
  play: (sound: SoundId, gain: number, rate: number) => number;
  stop: (sound: SoundId) => void;
  /** Milliseconds, by the clock of the sound itself. */
  heard: () => number;
  /** How many files are ready. */
  loaded: () => number;
  unload: () => void;
};
/** What takes the place of the players below: an iPhone plays its own way. */
export type SoundEngine = {
  effects: Effects;
  openTrack: MusicOutput["open"];
  /** Whether the game may be heard now: visible, and not muted. */
  want: (wanted: boolean) => void;
  report: () => Omit<SoundReport, "effects" | "music">;
  dispose: () => void;
};

function after(delay: number, callback: () => void) {
  const timer = setTimeout(callback, delay);
  return () => clearTimeout(timer);
}

/** Everywhere but on an iPhone. */
function openHowler(): Effects {
  const effects = new Map<SoundId, Howl>();
  const playing = new Map<SoundId, number>();
  return {
    load: () => {
      if (effects.size) return;
      for (const sound of SOUND_IDS)
        effects.set(sound, new Howl({ src: [audioUrl(sound)] }));
    },
    play: (sound, gain, rate) => {
      const howl = effects.get(sound);
      if (howl?.state() !== "loaded") return 0;
      // Before it starts: Howler starts a sound at the level of its file, and
      // a level given just after can miss the attack, all there is to a knock.
      howl.rate(rate);
      howl.volume(gain);
      const id = howl.play();
      playing.set(sound, id);
      return (howl.duration() * 1000) / rate;
    },
    stop: (sound) => {
      const howl = effects.get(sound);
      const id = playing.get(sound);
      if (!howl || id === undefined) return;
      howl.fade(howl.volume(id) as number, 0, AUDIO_TIMING.cut, id);
      howl.once("fade", () => howl.stop(id), id);
    },
    heard: () =>
      Howler.ctx ? Howler.ctx.currentTime * 1000 : performance.now(),
    loaded: () =>
      [...effects.values()].filter((howl) => howl.state() === "loaded").length,
    unload: () => Howler.unload(),
  };
}

/**
 * Starts the music and the game sounds. Loaded after the first interaction, so
 * neither this code nor any audio file weighs on the first screen.
 */
export function startAudio(
  localSeats: () => readonly Seat[],
  /** What plays the music on a television, which needs a picture with it. */
  openPlayer?: () => MusicMedia,
  /** What plays everything on an iPhone. */
  openEngine?: typeof openWebAudio,
) {
  const beside = () => inStep.getSnapshot().follows;
  const engine = openEngine?.(beside);
  const effects = engine?.effects ?? openHowler();
  const music = new MusicPlayer({
    open:
      engine?.openTrack ??
      ((id, position, on) => openTrack(id, position, on, openPlayer, beside)),
    after,
    now: () => serverClock.now(),
    oneAtATime: openPlayer !== undefined,
  });
  let soundGain = 0;
  const sounds = new GameSounds(
    {
      play: (sound, gain, rate) => {
        if (soundGain === 0) return 0;
        const length = effects.play(sound, gain * soundGain, rate);
        if (length > 0 && sound === "victory") music.duck(MIX.duck, length);
        return length;
      },
      stop: effects.stop,
      now: () => performance.now(),
      heard: effects.heard,
      after,
      random: Math.random,
    },
    localSeats,
  );

  const sync = () => {
    const { muted, musicVolume, soundVolume } = getSettings();
    const audible = !muted && !document.hidden;
    soundGain = audible ? volumeGain(soundVolume) : 0;
    engine?.want(audible && (musicVolume > 0 || soundVolume > 0));
    if (soundGain > 0) effects.load();
    else sounds.cancel();
    music.setGain(MIX.music * volumeGain(musicVolume));
    const musical = audible && musicVolume > 0;
    serverClock.setWanted(musical);
    music.setActive(musical);
  };
  const follow = () =>
    music.setScene(director.getSnapshot().viewState ? "game" : "lobby");
  // A phone keeps step with the television in front of it, music and sounds.
  const keepStep = () => {
    const { follows, shown, music: place } = inStep.getSnapshot();
    sounds.pass(follows ? shown : null);
    if (follows && place) music.playBeside(place);
  };
  follow();
  sync();
  keepStep();
  const stops = [
    director.registerPresenter(sounds),
    director.subscribe(follow),
    subscribeSettings(sync),
    inStep.subscribe(keepStep),
    ...(openPlayer
      ? [tellPlace({ place: () => music.place(), step: inStep, after })]
      : []),
  ];
  document.addEventListener("visibilitychange", sync);
  reportSound(() => ({
    ...(engine?.report() ?? {
      path: openPlayer ? "television" : "player",
      state: Howler.ctx?.state ?? null,
      rate: Howler.ctx?.sampleRate ?? null,
      latency: null,
      file: null,
      level: null,
    }),
    effects: effects.loaded(),
    music: music.report(),
  }));
  return () => {
    reportSound(null);
    for (const stop of stops) stop();
    document.removeEventListener("visibilitychange", sync);
    serverClock.setWanted(false);
    music.dispose();
    effects.unload();
    engine?.dispose();
  };
}
