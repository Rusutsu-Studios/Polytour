import { audioUrl, type MusicId } from "./catalogue.js";
import { GESTURES } from "./gestures.js";
import type { MusicTrack } from "./music.js";

const RAMP_STEP = 40;
/** HTMLMediaElement.HAVE_FUTURE_DATA: there is something to hear. */
const CAN_PLAY = 3;

/**
 * Streams a piece instead of decoding minutes of audio into memory.
 *
 * A bare media element rather than Howler, which seeks on every resume. The
 * host ignores range requests, so Chromium can only seek such a file to its
 * start: each unmute would begin the piece again. Never set `currentTime` here.
 */
export function openTrack(id: MusicId, onFailure: () => void): MusicTrack {
  const media = new Audio(audioUrl(id));
  media.volume = 0;
  let wanted = false;
  let ramp: ReturnType<typeof setInterval> | undefined;

  const forget = () => {
    for (const gesture of GESTURES)
      window.removeEventListener(gesture, start, true);
  };
  const start = () => {
    forget();
    if (!wanted) return;
    media.play().catch((error: unknown) => {
      // The browser still wants a gesture: start at the next one. A pause
      // before the start is no problem, and a broken file has its own event.
      if (!(error instanceof DOMException && error.name === "NotAllowedError"))
        return;
      for (const gesture of GESTURES)
        window.addEventListener(gesture, start, true);
    });
  };
  media.addEventListener("error", onFailure);

  return {
    play: () => {
      wanted = true;
      if (media.paused) start();
    },
    pause: () => {
      wanted = false;
      forget();
      media.pause();
    },
    // Two overlapping pieces keep a constant power. A piece that comes in waits
    // for its first sound, so a slow connection does not swallow the fade.
    fade: (gain, duration) => {
      clearInterval(ramp);
      const from = media.volume;
      let since = performance.now();
      ramp = setInterval(() => {
        const now = performance.now();
        const silent = media.paused || media.readyState < CAN_PLAY;
        // A clock set back would ask for a volume the element refuses.
        if (now < since || (gain > from && silent)) since = now;
        const progress = Math.min(1, (now - since) / duration);
        const angle = (progress * Math.PI) / 2;
        media.volume =
          progress === 1
            ? gain
            : gain > from
              ? from + (gain - from) * Math.sin(angle)
              : gain + (from - gain) * Math.cos(angle);
        if (progress === 1) clearInterval(ramp);
      }, RAMP_STEP);
    },
    remaining: () => {
      if (media.ended) return 0;
      return !media.paused && Number.isFinite(media.duration)
        ? (media.duration - media.currentTime) * 1000
        : null;
    },
    unload: () => {
      wanted = false;
      forget();
      clearInterval(ramp);
      media.removeEventListener("error", onFailure);
      media.pause();
      // Dropping the source is what frees the download.
      media.removeAttribute("src");
      media.load();
    },
  };
}
