import type { MusicMedia } from "../screen-video.js";
import { audioUrl, type MusicId } from "./catalogue.js";
import { GESTURES } from "./gestures.js";
import type { MusicTrack } from "./music.js";

const RAMP_STEP = 40;
/** HTMLMediaElement.HAVE_FUTURE_DATA: there is something to hear. */
const CAN_PLAY = 3;

/** How often the place in the piece is read: finding it, then keeping it. */
const FINDING_STEP = 40;
const KEEPING_STEP = 250;
/** Some browsers update the place in steps: the least late of these is right. */
const READINGS = 4;
/** Seconds. Two screens this close in one room make no echo. */
const TOGETHER = 0.02;
/** Seconds. Further than this, a jump is better than minutes of catching up. */
const LOST = 0.25;
/** A sixth of a semitone at most, for a few seconds: nobody hears it. */
const LARGEST_NUDGE = 0.01;
/** A browser takes a moment to start: each try starts that much further on. */
const TRIES = 4;
/** Seconds played after a jump that prove that the sound has come. */
const STARTED = 0.01;
const DIP = 150;
const RECOVERY = 300;

/** What plays a piece everywhere but on a television: see screen-video.ts. */
function openMusicPlayer(): MusicMedia {
  const media = new Audio();
  let source: string | null = null;
  return {
    media,
    load: async (file) => {
      source = URL.createObjectURL(file);
      media.src = source;
    },
    begin: () => {},
    end: () => {},
    unload: () => {
      // Dropping the source is what frees the file.
      media.removeAttribute("src");
      media.load();
      if (source !== null) URL.revokeObjectURL(source);
    },
  };
}

const clamp = (value: number, limit: number) =>
  Math.min(limit, Math.max(-limit, value));

/**
 * Plays a piece where everybody else is in it, and keeps it there.
 *
 * The whole file comes first, a few megabytes, still compressed: the host
 * ignores range requests, so Chromium can only move a streamed file to its
 * start. A bare media element rather than Howler, which would decode minutes of
 * audio into memory.
 */
export function openTrack(
  id: MusicId,
  position: () => number,
  on: { ready: () => void; failure: () => void },
  openPlayer: (failure: () => void) => MusicMedia = openMusicPlayer,
): MusicTrack {
  const player = openPlayer(on.failure);
  const { media } = player;
  media.volume = 0;
  const download = new AbortController();
  let wanted = false;
  let goal = 0;
  let ramp: ReturnType<typeof setInterval> | undefined;
  let watch: ReturnType<typeof setTimeout> | undefined;
  /** Seconds this browser needs between a jump and its sound. */
  let lead = 0;
  let tries = 0;
  let found = false;
  /** Where the last jump went: until the sound comes, the place stays there. */
  let landing = 0;
  /** What a computer too slow for a good start stays away by, in seconds. */
  let slack = 0;
  let readings: number[] = [];

  fetch(audioUrl(id), { signal: download.signal })
    .then((response) => {
      if (!response.ok) throw new Error(`No music: ${response.status}`);
      return response.blob();
    })
    .then(async (file) => {
      if (download.signal.aborted) return;
      await player.load(file);
      if (!download.signal.aborted) on.ready();
    })
    .catch(() => {
      if (!download.signal.aborted) on.failure();
    });
  media.addEventListener("error", on.failure);

  const jump = () => {
    readings = [];
    found = false;
    media.playbackRate = 1;
    landing = Math.max(0, position() / 1000 + lead);
    media.currentTime = landing;
  };
  // Two overlapping pieces keep a constant power. A piece that comes in waits
  // until it is heard at the right place, so nothing swallows its fade.
  const move = (gain: number, duration: number, then?: () => void) => {
    clearInterval(ramp);
    const from = media.volume;
    let since = performance.now();
    ramp = setInterval(() => {
      const now = performance.now();
      const silent = media.paused || media.readyState < CAN_PLAY || !found;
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
      if (progress < 1) return;
      clearInterval(ramp);
      then?.();
    }, RAMP_STEP);
  };
  const align = () => {
    if (
      media.paused ||
      media.seeking ||
      media.readyState < CAN_PLAY ||
      (!found && media.currentTime - landing < STARTED) ||
      position() / 1000 >= media.duration
    ) {
      readings = [];
      return;
    }
    readings.push(position() / 1000 - media.currentTime);
    if (readings.length < READINGS) return;
    const late = Math.min(...readings);
    readings = [];
    if (!found) {
      if (Math.abs(late) <= TOGETHER || tries === 0) {
        found = true;
        slack = Math.abs(late);
      } else {
        tries -= 1;
        lead = clamp(lead + late, 1);
        jump();
      }
    } else if (Math.abs(late) > LOST + slack) {
      // The shared clock was corrected, or the computer slept.
      if (goal === 0) return;
      move(0, DIP, () => {
        tries = TRIES;
        jump();
        move(goal, RECOVERY);
      });
    } else
      media.playbackRate =
        Math.abs(late) <= TOGETHER ? 1 : 1 + clamp(late / 10, LARGEST_NUDGE);
  };
  const keepPlace = () => {
    clearTimeout(watch);
    watch = setTimeout(
      () => {
        align();
        keepPlace();
      },
      found ? KEEPING_STEP : FINDING_STEP,
    );
  };

  const forget = () => {
    for (const gesture of GESTURES)
      window.removeEventListener(gesture, start, true);
  };
  const start = () => {
    forget();
    if (!wanted) return;
    player.begin();
    tries = TRIES;
    jump();
    keepPlace();
    media.play().catch((error: unknown) => {
      // The browser still wants a gesture: start at the next one. A pause
      // before the start is no problem, and a broken file has its own event.
      if (!(error instanceof DOMException && error.name === "NotAllowedError"))
        return;
      player.end();
      for (const gesture of GESTURES)
        window.addEventListener(gesture, start, true);
    });
  };

  return {
    play: () => {
      wanted = true;
      if (media.paused) start();
    },
    pause: () => {
      wanted = false;
      forget();
      clearTimeout(watch);
      media.pause();
      player.end();
    },
    fade: (gain, duration) => {
      goal = gain;
      move(gain, duration);
    },
    unload: () => {
      wanted = false;
      download.abort();
      forget();
      clearInterval(ramp);
      clearTimeout(watch);
      media.removeEventListener("error", on.failure);
      media.pause();
      player.unload();
    },
  };
}
