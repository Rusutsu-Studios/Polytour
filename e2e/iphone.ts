import type {
  BrowserContext,
  BrowserContextOptions,
  Page,
} from "@playwright/test";

/**
 * An iPhone as far as a page can tell, in Chromium. It imitates what WebKit does
 * with sound, read in its source and measured by others on a real one:
 * - a media element plays inside a gesture only, one element and one gesture at a
 *   time, and always at full volume;
 * - an AudioContext sleeps until a gesture wakes it, then for good, but the phone
 *   can take it away at any time;
 * - nothing says that it can play Vorbis in a .webm.
 * It proves what the page asks for and what comes out of its AudioContext, never
 * that a real iPhone is heard.
 */
export const IPHONE: BrowserContextOptions = {
  viewport: { width: 393, height: 852 },
  deviceScaleFactor: 1,
  hasTouch: true,
  isMobile: true,
  locale: "fr-CH",
  userAgent:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1",
};

export type Heard = { late: number; alike: number; gain: number };
export type PhoneSound = {
  /** Loudness of what goes to the loudspeaker, in decibels; null for silence. */
  level: () => number | null;
  /**
   * The sound that comes out next to this piece, had it started at this time:
   * milliseconds between them, how much they look alike, up to 1, and how loud it
   * is where the file is 1.
   */
  compare: (mp3: string, startsAt: number) => Promise<Heard>;
  state: () => string | undefined;
  /** What the page asked the phone for, in order. */
  sessions: string[];
  contexts: number;
  /** Media elements that were asked to play. */
  players: number;
  interrupt: () => Promise<void>;
  release: (comesBack: boolean) => Promise<void>;
};
type PhoneWindow = Window & { phoneSound: PhoneSound };

export async function imitateIPhone(context: BrowserContext) {
  await context.addInitScript(() => {
    const define = (target: object, name: string, value: PropertyDescriptor) =>
      Object.defineProperty(target, name, { configurable: true, ...value });
    define(Navigator.prototype, "vendor", {
      get: () => "Apple Computer, Inc.",
    });
    define(Navigator.prototype, "maxTouchPoints", { get: () => 5 });
    define(Navigator.prototype, "platform", { get: () => "iPhone" });

    /** Inside a touch, a click or a key of the player, and nowhere else. */
    const byHand = () => {
      const { event } = window;
      return (
        event?.isTrusted === true &&
        ["touchend", "pointerup", "click", "keydown"].includes(event.type)
      );
    };
    const never = () => new Promise<void>(() => {});
    const refused = () =>
      Promise.reject(new DOMException("Not in a gesture", "NotAllowedError"));

    const media = HTMLMediaElement.prototype;
    const { play, canPlayType } = media;
    const allowed = new WeakSet<HTMLMediaElement>();
    define(media, "volume", { get: () => 1, set: () => {} });
    media.canPlayType = function (type) {
      return type.includes("vorbis") ? "" : canPlayType.call(this, type);
    };
    media.play = function () {
      sound.players += 1;
      if (byHand()) allowed.add(this);
      return allowed.has(this) || this.muted ? play.call(this) : refused();
    };

    const sessions: string[] = [];
    let type = "auto";
    define(Navigator.prototype, "audioSession", {
      value: {
        get type() {
          return type;
        },
        set type(value: string) {
          type = value;
          sessions.push(value);
        },
      },
    });

    const Native = AudioContext;
    const { resume, suspend } = Native.prototype;
    const nativeState = Object.getOwnPropertyDescriptor(
      BaseAudioContext.prototype,
      "state",
    );
    let latest: AudioContext | undefined;
    let ear: AnalyserNode | undefined;
    let open = false;
    let taken = false;
    define(Native.prototype, "state", {
      get(this: AudioContext) {
        return taken ? "interrupted" : nativeState?.get?.call(this);
      },
    });
    Native.prototype.resume = function () {
      open ||= byHand();
      return open && !taken ? resume.call(this) : never();
    };
    window.AudioContext = class extends Native {
      constructor(options?: AudioContextOptions) {
        super(options);
        sound.contexts += 1;
        latest = this;
        void suspend.call(this);
      }
    };
    /** All that goes to the loudspeaker goes to this ear as well. */
    const connect = AudioNode.prototype.connect as (
      this: AudioNode,
      target: AudioNode,
      ...rest: number[]
    ) => AudioNode;
    define(AudioNode.prototype, "connect", {
      value(this: AudioNode, target: AudioNode, ...rest: number[]) {
        if (latest && target === latest.destination) {
          if (!ear) {
            ear = latest.createAnalyser();
            ear.fftSize = 32_768;
          }
          connect.call(this, ear);
        }
        return connect.call(this, target, ...rest);
      },
    });

    const listen = () => {
      const samples = new Float32Array(ear?.fftSize ?? 1);
      ear?.getFloatTimeDomainData(samples);
      return samples;
    };
    const references = new Map<string, Promise<AudioBuffer>>();
    const sound: PhoneSound = {
      sessions,
      contexts: 0,
      players: 0,
      state: () => latest?.state,
      level: () => {
        if (latest?.state !== "running") return null;
        const recent = listen().slice(-8_192);
        const power =
          recent.reduce((sum, sample) => sum + sample * sample, 0) /
          recent.length;
        return power > 1e-9 ? 10 * Math.log10(power) : null;
      },
      compare: async (mp3, startsAt) => {
        const RATE = 8_000;
        let reference = references.get(mp3);
        if (!reference) {
          reference = fetch(mp3)
            .then((file) => file.arrayBuffer())
            .then((file) =>
              new OfflineAudioContext(1, 1, RATE).decodeAudioData(file),
            );
          references.set(mp3, reference);
        }
        const both = await reference;
        const [left, right] = [
          both.getChannelData(0),
          both.getChannelData(both.numberOfChannels - 1),
        ];
        const piece = left.map((sample, at) => (sample + (right[at] ?? 0)) / 2);
        if (!latest || !ear) return { late: Number.NaN, alike: 0, gain: 0 };
        // The clock of the sound moves in steps: the latest of a few is right.
        let gap = Number.POSITIVE_INFINITY;
        for (let look = 0; look < 12; look += 1) {
          await new Promise((done) => setTimeout(done, 7));
          gap = Math.min(gap, performance.now() - latest.currentTime * 1_000);
        }
        const every = latest.sampleRate / RATE;
        const samples = listen();
        const end = latest.currentTime * 1_000 + gap;
        const heard = new Float32Array(Math.floor(samples.length / every));
        for (let index = 0; index < heard.length; index += 1) {
          let sum = 0;
          for (let part = 0; part < every; part += 1)
            sum += samples[Math.floor(index * every) + part] ?? 0;
          heard[index] = sum / every;
        }
        const place =
          (performance.timeOrigin + end - startsAt) / 1_000 +
          latest.outputLatency;
        const first = Math.round(place * RATE) - heard.length;
        const at = (shift: number): Heard => {
          let shared = 0;
          let one = 0;
          let other = 0;
          for (let index = 0; index < heard.length; index += 1) {
            const a = heard[index] ?? 0;
            const b = piece[first + index - shift] ?? 0;
            shared += a * b;
            one += a * a;
            other += b * b;
          }
          return {
            late: (shift / RATE) * 1_000,
            alike: shared / Math.sqrt(one * other || 1),
            gain: shared / (other || 1),
          };
        };
        let best = at(0);
        for (let shift = -0.4 * RATE; shift <= 1.6 * RATE; shift += 1) {
          const found = at(shift);
          if (found.alike > best.alike) best = found;
        }
        return best;
      },
      interrupt: async () => {
        taken = true;
        if (latest) await suspend.call(latest);
        latest?.dispatchEvent(new Event("statechange"));
      },
      release: async (comesBack) => {
        taken = false;
        if (!latest) return;
        if (comesBack) await resume.call(latest);
        else latest.dispatchEvent(new Event("statechange"));
      },
    };
    (window as unknown as PhoneWindow).phoneSound = sound;
  });
}

/** The phone of this page: it goes with the page, so ask again after a reload. */
export const phoneSound = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as PhoneWindow).phoneSound);
