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
/**
 * Seconds. Further than this, two screens in one room make an echo, and half a
 * minute of nudges is too long for that: a phone beside a television jumps then.
 * Once it plays it may be a little further, for what a first nudge costs Chromium.
 */
const ECHO = 0.05;
const ECHO_LATER = 0.08;
/**
 * How many such jumps in a row: a phone that never lands well plays on. Once it
 * is there, ten quiet seconds forgive it.
 */
const DIPS = 2;
const QUIET = 10_000;
/** Seconds. What a browser can be wrong by; more is a sound that stalled once. */
const HABIT = 0.1;
/** A sixth of a semitone at most, for a few seconds: nobody hears it. */
const LARGEST_NUDGE = 0.01;
/** A browser takes a moment to start: each try starts that much further on. */
const TRIES = 4;
/** Seconds played after a jump that prove that the sound has come. */
const STARTED = 0.01;
const DIP = 150;
const RECOVERY = 300;

/**
 * Seconds. A television whose place moves by more than this, against everybody
 * else's, finds it again: once a piece, because each time costs a silence.
 */
const FAR = 3;
/** Readings with a step forward that mean that it plays well: 20 s. */
const STEADY = 80;
/** Readings without one that mean that it stopped: 2 s, or 10 s for its start. */
const STUCK = 8;
const NEVER_BEGAN = 250;
/**
 * Seconds a television needs from its start to its sound, as the last piece
 * measured it: the next one starts that much further on.
 */
let televisionLead = 0;

/** What plays a piece everywhere but on a television, which has its own. */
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
    television: null,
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
 *
 * A television starts a piece once and then leaves it alone. LG lists no speed
 * but 1, and on a film of one the music only came back for the second before its
 * first change of speed, every five seconds. So there a piece may stay a little
 * late, and what matters is to notice that it stopped.
 */
export function openTrack(
  id: MusicId,
  position: () => number,
  on: {
    ready: () => void;
    failure: () => void;
    steady: () => void;
    stopped: () => void;
  },
  openPlayer: () => MusicMedia = openMusicPlayer,
  /** This is a phone in front of a television, which plays the same piece. */
  beside: () => boolean = () => false,
): MusicTrack {
  const player = openPlayer();
  const { media, television } = player;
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
  /**
   * Chromium only knows where its sound is a fifth of a second after it came. So
   * beside a television the place is looked at again soon after it was found:
   * what the first look was wrong by makes the next jump right at once.
   */
  let looks = 0;
  let first = 0;
  let early = 0;
  let dips = DIPS;
  let dipped = 0;
  /** Where the last jump went: until the sound comes, the place stays there. */
  let landing = 0;
  /** What a computer too slow for a good start stays away by, in seconds. */
  let slack = 0;
  /** The television has just told a phone where it plays, or it just went there. */
  let told = false;
  let readings: number[] = [];
  /** `stopped`: by the television. Whoever holds this track starts it again. */
  let state: "resting" | "playing" | "stopped" = "resting";
  let moved = false;
  /** On a television: the readings without a step forward, and those with one. */
  let still = 0;
  let steps = 0;
  let lastPlace = 0;
  /** Seconds that its start took too long. A slow one stays that late. */
  let usual = 0;
  /**
   * The shared time at this start, against a clock that nobody corrects. On a
   * phone it is that of the first look, and moves with what a television tells.
   */
  let agreed = 0;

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
  /** `broken`: maybe it cannot play this, rather than was not allowed to yet. */
  const stop = (broken: boolean) => {
    if (state !== "playing") return;
    state = "stopped";
    clearTimeout(watch);
    television?.stopped(broken && steps < STEADY);
    on.stopped();
  };
  const fail = () => {
    if (television) stop(true);
    else on.failure();
  };
  media.addEventListener("error", fail);

  const jump = () => {
    readings = [];
    found = false;
    if (!television) {
      media.playbackRate = 1;
      told = beside();
    }
    landing = Math.max(
      0,
      position() / 1000 + (television ? televisionLead : lead),
    );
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
    const read = Math.min(...readings);
    const late = found ? read : read + early;
    readings = [];
    if (!found) {
      if (Math.abs(late) <= TOGETHER || tries === 0) {
        found = true;
        slack = Math.abs(late);
        first = read;
        agreed = position() - performance.now();
        looks = beside() ? 2 : 0;
      } else {
        tries -= 1;
        lead = clamp(lead + late, 1);
        jump();
      }
      return;
    }
    if (looks > 0) {
      looks -= 1;
      if (looks > 0) return;
      // Where it landed, whatever the television has told since.
      const landed = late - (position() - performance.now() - agreed) / 1_000;
      if (Math.abs(landed - first) < HABIT) {
        early = landed - first;
        lead = clamp(lead + landed, 1);
      }
    }
    const near =
      beside() && dips > 0 ? (told ? ECHO : ECHO_LATER) : LOST + slack;
    if (Math.abs(late) > near) {
      // Told, or the shared clock was corrected, or the computer slept.
      if (goal === 0) return;
      told = false;
      dips = Math.max(0, dips - 1);
      dipped = performance.now();
      move(0, DIP, () => {
        tries = TRIES;
        jump();
        move(goal, RECOVERY);
        if (!told) return;
        // Looks for its place from now on, not at the next quiet look.
        keepPlace();
      });
      return;
    }
    told = false;
    if (Math.abs(late) <= ECHO && performance.now() - dipped > QUIET)
      dips = DIPS;
    media.playbackRate =
      Math.abs(late) <= TOGETHER ? 1 : 1 + clamp(late / 10, LARGEST_NUDGE);
  };
  const rest = () => {
    state = "resting";
    clearTimeout(watch);
    media.pause();
    player.end();
  };
  /** All a television needs once it plays: that somebody sees it stop. */
  const watchOver = () => {
    // Over, and the next piece is late: the player is free meanwhile.
    if (media.ended) return rest();
    if (media.paused) return stop(found);
    const place = media.currentTime;
    if (place === lastPlace) {
      still += 1;
      if (still >= (found ? STUCK : NEVER_BEGAN)) stop(true);
      return;
    }
    lastPlace = place;
    still = 0;
    steps += 1;
    if (steps === STEADY) {
      television?.steady();
      on.steady();
    }
    // The first one can be the jump itself.
    if (steps < 2) return;
    found = true;
    readings.push(position() / 1000 - place);
    if (readings.length < READINGS) return;
    const late = Math.min(...readings);
    readings = [];
    if (steps === READINGS + 1) {
      const corrected = position() - performance.now() - agreed;
      usual = late - corrected / 1000;
      televisionLead = Math.min(FAR, Math.max(0, televisionLead + usual));
      return;
    }
    if (Math.abs(late - usual) <= FAR) return;
    // The shared clock was corrected.
    if (moved || goal === 0 || position() / 1000 >= media.duration) return;
    move(0, DIP, () => {
      moved = true;
      start();
      move(goal, RECOVERY);
    });
  };
  const keepPlace = () => {
    clearTimeout(watch);
    watch = setTimeout(
      () => {
        if (television) watchOver();
        else align();
        if (state === "playing") keepPlace();
      },
      found && !told && looks === 0 ? KEEPING_STEP : FINDING_STEP,
    );
  };

  const forget = () => {
    for (const gesture of GESTURES)
      window.removeEventListener(gesture, start, true);
  };
  const start = () => {
    forget();
    if (!wanted) return;
    state = "playing";
    still = 0;
    steps = 0;
    agreed = position() - performance.now();
    if (television) media.volume = 0;
    player.begin();
    tries = TRIES;
    jump();
    lastPlace = landing;
    keepPlace();
    media.play().catch((error: unknown) => {
      // The browser still wants a gesture: start at the next one. A pause
      // before the start is no problem, and a broken file has its own event.
      if (!(error instanceof DOMException && error.name === "NotAllowedError"))
        return;
      for (const gesture of GESTURES)
        window.addEventListener(gesture, start, true);
    });
  };

  return {
    play: () => {
      wanted = true;
      if (media.paused || state === "stopped") start();
    },
    pause: () => {
      wanted = false;
      forget();
      rest();
    },
    rest,
    fade: (gain, duration) => {
      goal = gain;
      move(gain, duration);
    },
    late: () =>
      state === "playing" && found && !media.paused && !media.ended
        ? position() - media.currentTime * 1_000
        : null,
    correct: () => {
      // A television stays where it is, and a start goes to the new place.
      if (television || state !== "playing" || media.paused) return;
      dips = DIPS;
      if (!found) return jump();
      told = true;
      readings = [];
      keepPlace();
    },
    unload: () => {
      wanted = false;
      download.abort();
      forget();
      clearInterval(ramp);
      clearTimeout(watch);
      media.removeEventListener("error", fail);
      media.pause();
      player.unload();
    },
  };
}
