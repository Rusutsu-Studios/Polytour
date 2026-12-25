import { useEffect, useRef } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { onTelevision } from "../display.js";
import { getSettings, subscribeSettings } from "../settings/store.js";
import { GESTURES } from "./gestures.js";

/** Whether this player lets the game make any sound. */
export function audioWanted() {
  const { muted, musicVolume, soundVolume } = getSettings();
  return !muted && (musicVolume > 0 || soundVolume > 0);
}

/**
 * Brings in the audio once the browser allows sound (a first click or key) and
 * the player has not muted it. Until then no sound is downloaded. A phone used as
 * a controller stays silent: the television beside it plays the sounds.
 */
export function useGameAudio(localSeats: readonly Seat[], silent = false) {
  const seats = useRef(localSeats);
  useEffect(() => {
    seats.current = localSeats;
  });
  useEffect(() => {
    if (silent) return;
    let state: "idle" | "loading" | "started" | "disposed" = "idle";
    let stop: (() => void) | undefined;
    const start = () => {
      if (state !== "idle" || !audioWanted()) return;
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive)
        return;
      state = "loading";
      Promise.all([
        import("./audio.js"),
        onTelevision() ? import("../screen-video.js") : null,
      ]).then(
        ([{ startAudio }, screen]) => {
          if (state !== "loading") return;
          state = "started";
          forget();
          stop = startAudio(() => seats.current, screen?.openMusicVideo);
        },
        () => {
          // The game plays on without sound. The next gesture tries again, in
          // the browsers that ask twice for a file they could not fetch.
          if (state === "loading") state = "idle";
        },
      );
    };
    const unsubscribe = subscribeSettings(start);
    const forget = () => {
      unsubscribe();
      for (const gesture of GESTURES)
        window.removeEventListener(gesture, start, true);
    };
    for (const gesture of GESTURES)
      window.addEventListener(gesture, start, true);
    return () => {
      state = "disposed";
      forget();
      stop?.();
    };
  }, [silent]);
}
