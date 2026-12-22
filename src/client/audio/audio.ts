import { Howl, Howler } from "howler";
import type { Seat } from "../../shared/engine/index.js";
import { director } from "../director/director.js";
import { getSettings, subscribeSettings } from "../settings/store.js";
import { audioUrl, BUILT_SOUNDS, type SoundId } from "./catalogue.js";
import { GameSounds } from "./game-sounds.js";
import { AUDIO_TIMING, MIX, volumeGain } from "./mix.js";
import { MusicPlayer, type MusicTrack } from "./music.js";

function after(delay: number, callback: () => void) {
  const timer = setTimeout(callback, delay);
  return () => clearTimeout(timer);
}

const RAMP_STEP = 40;

/** Streams a piece instead of decoding minutes of audio into memory. */
function openTrack(
  id: Parameters<typeof audioUrl>[0],
  onFailure: () => void,
): MusicTrack {
  const howl = new Howl({
    src: [audioUrl(id)],
    html5: true,
    volume: 0,
    onloaderror: onFailure,
    // The browser still wants a gesture: Howler starts it at the next one.
    onplayerror: () => howl.once("unlock", () => howl.play()),
  });
  let ramp: ReturnType<typeof setInterval> | undefined;
  return {
    play: () => {
      if (!howl.playing()) howl.play();
    },
    pause: () => howl.pause(),
    // Howler rounds its own fades to hundredths, which steps audibly at a low
    // volume. This one keeps two overlapping pieces at a constant power.
    fade: (gain, duration) => {
      clearInterval(ramp);
      const from = howl.volume();
      const start = performance.now();
      const move = () => {
        const angle =
          (Math.min(1, (performance.now() - start) / duration) * Math.PI) / 2;
        howl.volume(
          gain > from
            ? from + (gain - from) * Math.sin(angle)
            : gain + (from - gain) * Math.cos(angle),
        );
        if (angle >= Math.PI / 2) clearInterval(ramp);
      };
      ramp = setInterval(move, RAMP_STEP);
    },
    remaining: () => {
      const length = howl.duration();
      const position = howl.seek();
      return howl.playing() && length > 0 && Number.isFinite(length)
        ? (length - position) * 1000
        : null;
    },
    unload: () => {
      clearInterval(ramp);
      howl.unload();
    },
  };
}

/**
 * Starts the music and the game sounds. Loaded after the first interaction, so
 * neither this code nor any audio file weighs on the first screen.
 */
export function startAudio(localSeats: () => readonly Seat[]) {
  const effects = new Map<SoundId, Howl>();
  const loadEffects = () => {
    if (effects.size) return;
    for (const sound of BUILT_SOUNDS)
      effects.set(sound, new Howl({ src: [audioUrl(sound)] }));
  };
  const music = new MusicPlayer({
    open: openTrack,
    after,
    random: Math.random,
  });
  let soundGain = 0;
  const playing = new Map<SoundId, number>();
  const sounds = new GameSounds(
    {
      play: (sound, gain, rate) => {
        const howl = effects.get(sound);
        if (howl?.state() !== "loaded" || soundGain === 0) return 0;
        const id = howl.play();
        howl.rate(rate, id);
        howl.volume(gain * soundGain, id);
        playing.set(sound, id);
        const length = (howl.duration() * 1000) / rate;
        if (sound === "victory") music.duck(MIX.duck, length);
        return length;
      },
      stop: (sound) => {
        const howl = effects.get(sound);
        const id = playing.get(sound);
        if (!howl || id === undefined) return;
        howl.fade(howl.volume(id) as number, 0, AUDIO_TIMING.cut, id);
        howl.once("fade", () => howl.stop(id), id);
      },
      now: () => performance.now(),
      after,
      random: Math.random,
    },
    localSeats,
  );

  const sync = () => {
    const { muted, musicVolume, soundVolume } = getSettings();
    soundGain = muted ? 0 : volumeGain(soundVolume);
    if (soundGain > 0) loadEffects();
    music.setGain(MIX.music * volumeGain(musicVolume));
    music.setActive(!muted && musicVolume > 0 && !document.hidden);
  };
  const follow = () =>
    music.setScene(director.getSnapshot().viewState ? "game" : "lobby");
  follow();
  sync();
  const stops = [
    director.registerPresenter(sounds),
    director.subscribe(follow),
    subscribeSettings(sync),
  ];
  document.addEventListener("visibilitychange", sync);
  return () => {
    for (const stop of stops) stop();
    document.removeEventListener("visibilitychange", sync);
    music.dispose();
    Howler.unload();
  };
}
