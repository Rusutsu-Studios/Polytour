import { type ClientSettings, getSettings } from "../settings/store.js";
import { GESTURES } from "./gestures.js";

/**
 * An iPhone or an iPad. Every browser there is Apple's own engine, whatever its
 * name, and says the same maker. An iPad may call itself a Mac; a real one has no
 * touch screen.
 */
export const isAppleTouch = ({
  vendor,
  maxTouchPoints = 0,
}: Partial<Pick<Navigator, "vendor" | "maxTouchPoints">>): boolean =>
  Boolean(vendor?.startsWith("Apple")) && maxTouchPoints > 0;

export const APPLE_GESTURES = ["touchend", ...GESTURES] as const;

/** What the page asks of the phone: https://w3c.github.io/audio-session/ */
type SessionType = "auto" | "ambient" | "playback";
const session = () =>
  (navigator as Navigator & { audioSession?: { type: string } }).audioSession;

/**
 * With music, the game is what the phone plays: it is heard in silent mode too.
 * With effects alone, the player's own music goes on. Silent, the game leaves
 * the phone as it was.
 */
export const sessionFor = (
  {
    muted,
    musicVolume,
    soundVolume,
  }: Pick<ClientSettings, "muted" | "musicVolume" | "soundVolume">,
  hidden: boolean,
): SessionType =>
  muted || hidden
    ? "auto"
    : musicVolume > 0
      ? "playback"
      : soundVolume > 0
        ? "ambient"
        : "auto";

/**
 * The one output of the game on an iPhone. The browser lets it start inside a
 * gesture only, so it is made there, before the code that plays anything has
 * come: a player who taps once and then waits hears the music. What plays through
 * it is in web-audio.ts.
 */
export class AppleSound {
  context: AudioContext | null = null;
  /** For the diagnostics: a phone we cannot reach has to say what is wrong. */
  gestures = 0;
  error: string | null = null;

  note = (what: string, error: unknown) => {
    this.error = `${what}: ${error instanceof Error || error instanceof DOMException ? `${error.name}, ${error.message}`.slice(0, 90) : "?"}`;
  };

  sessionType = () => session()?.type ?? null;

  /** Tells the phone what the settings make of this page. */
  claim() {
    const audioSession = session();
    if (!audioSession) return;
    const type = sessionFor(getSettings(), document.hidden);
    try {
      if (audioSession.type !== type) audioSession.type = type;
    } catch (error) {
      this.note("audioSession", error);
    }
  }

  /** Called inside each gesture: opens the output, or wakes it after a call. */
  touch() {
    this.claim();
    try {
      this.context ??= new AudioContext();
      const { context } = this;
      // Even one that says it runs: it may have been put to sleep since.
      context.resume().catch((error) => this.note("resume", error));
      if (context.state === "running") return;
      // A sound that starts here counts as well, and counts at once.
      const nothing = context.createBufferSource();
      nothing.buffer = context.createBuffer(1, 1, context.sampleRate);
      nothing.connect(context.destination);
      nothing.start();
    } catch (error) {
      this.note("AudioContext", error);
    }
  }
}
export const appleSound = new AppleSound();
