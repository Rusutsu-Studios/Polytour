import { useEffect, useRef } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { onTelevision } from "../display.js";
import { getSettings, subscribeSettings } from "../settings/store.js";
import { APPLE_GESTURES, appleSound, isAppleTouch } from "./apple-sound.js";
import { GESTURES } from "./gestures.js";

/** Whether this player lets the game make any sound. */
export function audioWanted() {
  const { muted, musicVolume, soundVolume } = getSettings();
  return !muted && (musicVolume > 0 || soundVolume > 0);
}

/**
 * Brings in the audio once the browser allows sound (a first click or key) and
 * the player has not muted it. Until then no sound is downloaded.
 *
 * On an iPhone the output is opened inside that very gesture, and every later one
 * wakes it: the phone can take it away at any time.
 */
export function useGameAudio(localSeats: readonly Seat[]) {
  const seats = useRef(localSeats);
  useEffect(() => {
    seats.current = localSeats;
  });
  useEffect(() => {
    let state: "idle" | "loading" | "started" | "disposed" = "idle";
    let stop: (() => void) | undefined;
    const apple = isAppleTouch(navigator);
    const gestures = apple ? APPLE_GESTURES : GESTURES;
    const start = (gesture?: Event) => {
      if (apple && audioWanted()) {
        if (gesture) appleSound.gestures += 1;
        appleSound.touch();
        // Without an output there is nothing to play with yet.
        if (!appleSound.context) return;
      }
      if (state !== "idle" || !audioWanted()) return;
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive)
        return;
      state = "loading";
      Promise.all([
        import("./audio.js"),
        onTelevision() ? import("../screen-video.js") : null,
        apple ? import("./web-audio.js") : null,
      ]).then(
        ([{ startAudio }, screen, phone]) => {
          if (state !== "loading") return;
          state = "started";
          if (!apple) forget();
          try {
            stop = startAudio(
              () => seats.current,
              screen?.openMusicVideo,
              phone?.openWebAudio,
            );
          } catch (error) {
            appleSound.note("start", error);
            throw error;
          }
        },
        (error) => {
          appleSound.note("load", error);
          // The game plays on without sound. The next gesture tries again, in
          // the browsers that ask twice for a file they could not fetch.
          if (state === "loading") state = "idle";
        },
      );
    };
    const unsubscribe = subscribeSettings(() => start());
    const forget = () => {
      unsubscribe();
      for (const gesture of gestures)
        window.removeEventListener(gesture, start, true);
    };
    for (const gesture of gestures)
      window.addEventListener(gesture, start, true);
    return () => {
      state = "disposed";
      forget();
      stop?.();
    };
  }, []);
}
