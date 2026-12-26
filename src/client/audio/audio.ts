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
import { MusicPlayer } from "./music.js";
import { tellPlace } from "./tell-place.js";
import { openTrack } from "./track.js";

function after(delay: number, callback: () => void) {
  const timer = setTimeout(callback, delay);
  return () => clearTimeout(timer);
}

/**
 * Starts the music and the game sounds. Loaded after the first interaction, so
 * neither this code nor any audio file weighs on the first screen.
 */
export function startAudio(
  localSeats: () => readonly Seat[],
  /** What plays the music on a television, which needs a picture with it. */
  openPlayer?: () => MusicMedia,
) {
  const effects = new Map<SoundId, Howl>();
  const loadEffects = () => {
    if (effects.size) return;
    for (const sound of SOUND_IDS)
      effects.set(sound, new Howl({ src: [audioUrl(sound)] }));
  };
  const music = new MusicPlayer({
    open: (id, position, on) =>
      openTrack(
        id,
        position,
        on,
        openPlayer,
        () => inStep.getSnapshot().follows,
      ),
    after,
    now: () => serverClock.now(),
    oneAtATime: openPlayer !== undefined,
  });
  let soundGain = 0;
  const playing = new Map<SoundId, number>();
  const sounds = new GameSounds(
    {
      play: (sound, gain, rate) => {
        const howl = effects.get(sound);
        if (howl?.state() !== "loaded" || soundGain === 0) return 0;
        // Before it starts: Howler starts a sound at the level of its file, and
        // a level given just after can miss the attack, all there is to a knock.
        howl.rate(rate);
        howl.volume(gain * soundGain);
        const id = howl.play();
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
      heard: () =>
        Howler.ctx ? Howler.ctx.currentTime * 1000 : performance.now(),
      after,
      random: Math.random,
    },
    localSeats,
  );

  const sync = () => {
    const { muted, musicVolume, soundVolume } = getSettings();
    const audible = !muted && !document.hidden;
    soundGain = audible ? volumeGain(soundVolume) : 0;
    if (soundGain > 0) loadEffects();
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
  return () => {
    for (const stop of stops) stop();
    document.removeEventListener("visibilitychange", sync);
    serverClock.setWanted(false);
    music.dispose();
    Howler.unload();
  };
}
