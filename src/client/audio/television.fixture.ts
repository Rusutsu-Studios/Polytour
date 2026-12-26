import { vi } from "vitest";
import { MUSIC_LENGTHS } from "./catalogue.js";

/** How a television can lose what it plays. `freeze` tells nobody of it. */
export type Loss = "pause" | "error" | "freeze";
/** Milliseconds, except for what says otherwise. */
export type Manners = {
  /** What becomes of the media that plays when another one gets a file. */
  rival: Loss;
  /** How long it refuses to play once it has lost something. */
  refuses: number;
  /** How long there is no sound: to load, to jump, to leave the normal speed. */
  load: number;
  jump: number;
  speed: number;
  /** How much longer a jump or a change of speed can take, at random. */
  uneven: number;
  /** How it loses the music and the picture together, if it cannot play them. */
  parts: Loss | null;
  /** A start sooner than this after the last file was given up is lost. */
  releases: number;
  /** Whether it wants a press before the first sound. */
  asks: boolean;
};
/**
 * The television of a player, as far as the sound of a film of it can tell: with
 * these, the music that computers get gave the same bursts of one second, 4 to
 * 9 s apart, from the first change of piece on.
 */
const FILMED: Manners = {
  rival: "pause",
  refuses: 0,
  load: 600,
  jump: 700,
  speed: 1_500,
  uneven: 600,
  parts: null,
  releases: 0,
  asks: false,
};

const pieceOf = (path: string) =>
  Object.entries(MUSIC_LENGTHS).find(([id]) => path.endsWith(`-${id}.webm`));

/**
 * A page on a television with one player for all its media, which goes to the last
 * one that got a file. The runtime of the tests has no page of its own.
 */
export function television(given: Partial<Manners> = {}) {
  const manners = { ...FILMED, ...given };
  const page: Video[] = [];
  const files = new Map<string, unknown>();
  const asked = { jumps: 0, speeds: 0, clips: 0, downloads: [] as string[] };
  let player: Video | null = null;
  let most = 0;
  let refusedUntil = 0;
  let released = Number.NEGATIVE_INFINITY;
  let offline = false;
  let addresses = 0;
  let seed = 7;
  const now = () => performance.now();
  const uneven = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return (seed / 2_147_483_647) * manners.uneven;
  };

  class Source extends EventTarget {
    static isTypeSupported = () => true;
    piece = "";
    length = 0;
    constructor() {
      super();
      queueMicrotask(() => this.dispatchEvent(new Event("sourceopen")));
    }
    addSourceBuffer(type: string) {
      const buffer = Object.assign(new EventTarget(), {
        appendWindowEnd: Number.POSITIVE_INFINITY,
        buffered: { end: () => this.length },
        appendBuffer: (data: ArrayBuffer) => {
          if (type.includes("opus")) {
            const [id, length] = pieceOf(new TextDecoder().decode(data)) ?? [];
            this.piece = id ?? "";
            this.length = (length ?? 0) / 1_000;
          }
          queueMicrotask(() => buffer.dispatchEvent(new Event("updateend")));
        },
      });
      return buffer;
    }
    endOfStream() {
      this.dispatchEvent(new Event("whole"));
    }
  }

  class Video extends EventTarget {
    className = "";
    loop = false;
    muted = false;
    volume = 1;
    paused = true;
    ended = false;
    duration = Number.NaN;
    piece = "";
    private address = "";
    private clips = 0;
    private readyAt = Number.POSITIVE_INFINITY;
    private rate = 1;
    private place = 0;
    /** From when on it moves, and is heard. */
    private since = 0;

    get holdsFile() {
      return this.address !== "" || this.clips > 0;
    }
    get readyState() {
      return now() >= this.readyAt ? 4 : 0;
    }
    get src() {
      return this.address;
    }
    set src(address: string) {
      this.address = address;
      this.take();
      const file = files.get(address);
      const open = (piece: string, length: number) => {
        if (this.address === address) this.open(piece, length);
      };
      if (file instanceof Source)
        file.addEventListener("whole", () => {
          const { parts } = manners;
          if (parts !== "error") open(file.piece, file.length);
          else if (this.address === address) this.lose(parts);
          // It accepts them, and starts: then the two do not keep together.
          if (parts === "pause" || parts === "freeze")
            setTimeout(() => {
              if (this.address === address) this.lose(parts);
            }, manners.load + 2_500);
        });
      else
        void (file as Blob).text().then((path) => {
          const [id, length] = pieceOf(path) ?? [];
          open(id ?? "", (length ?? 0) / 1_000);
        });
    }
    private take() {
      page.includes(this) || page.unshift(this);
      most = Math.max(most, page.filter((video) => video.holdsFile).length);
      const before = player;
      player = this;
      if (before !== this && before?.holdsFile) before.lose(manners.rival);
      if (now() - released < manners.releases)
        queueMicrotask(() => this.lose("pause"));
    }
    private open(piece: string, length: number) {
      this.piece = piece;
      this.duration = length;
      this.readyAt = now() + manners.load;
      this.wait(manners.load);
    }
    private wait(delay: number) {
      this.settle();
      this.since = Math.max(this.since, now() + delay);
    }
    private settle() {
      const time = now();
      if (!this.paused && !this.ended && time > this.since && this.readyState) {
        this.place += ((time - this.since) / 1_000) * this.rate;
        if (this.place >= this.duration) {
          this.place = this.loop ? 0 : this.duration;
          this.ended = !this.loop;
          this.paused = this.ended;
        }
      }
      this.since = Math.max(time, this.since);
    }
    get currentTime() {
      this.settle();
      return this.place;
    }
    set currentTime(place: number) {
      asked.jumps += 1;
      this.wait(manners.jump + uneven());
      this.place = place;
    }
    get playbackRate() {
      return this.rate;
    }
    set playbackRate(rate: number) {
      if (rate === this.rate) return;
      asked.speeds += 1;
      if (rate === 1 || this.rate === 1) this.wait(manners.speed + uneven());
      this.rate = rate;
    }
    get heard() {
      this.settle();
      return (
        player === this &&
        !this.paused &&
        !this.muted &&
        this.volume > 0.01 &&
        this.readyState > 0 &&
        now() >= this.since
      );
    }
    lose(how: Loss) {
      this.settle();
      refusedUntil = now() + manners.refuses;
      if (how === "freeze") this.since = Number.POSITIVE_INFINITY;
      else if (how === "error") {
        this.readyAt = Number.POSITIVE_INFINITY;
        this.dispatchEvent(new Event("error"));
      } else {
        this.paused = true;
        this.dispatchEvent(new Event("pause"));
      }
    }
    async play() {
      if (!this.holdsFile) return;
      if (now() < refusedUntil || (manners.asks && !this.muted))
        throw new DOMException("Not now", "NotAllowedError");
      this.take();
      if (!this.paused) return;
      this.settle();
      this.paused = false;
    }
    pause() {
      this.settle();
      this.paused = true;
    }
    load() {
      if (player === this) released = now();
      Object.assign(this, { piece: "", paused: true, ended: false });
      this.readyAt = Number.POSITIVE_INFINITY;
      this.place = 0;
      this.since = 0;
      this.rate = 1;
    }
    setAttribute() {}
    removeAttribute(name: string) {
      if (name === "src") this.address = "";
    }
    append() {
      this.clips += 1;
      if (this.clips > 1) return;
      asked.clips += 1;
      this.take();
      this.open("clip", 360);
    }
    replaceChildren() {
      this.clips = 0;
    }
    remove() {
      const place = page.indexOf(this);
      if (place >= 0) page.splice(place, 1);
    }
  }

  const document = Object.assign(new EventTarget(), {
    hidden: false,
    createElement: (name: string) =>
      name === "video" ? new Video() : { src: "", type: "" },
    documentElement: { toggleAttribute: () => {} },
    body: {
      prepend: (video: Video) => {
        video.remove();
        page.unshift(video);
      },
    },
  });
  // The runtime of the tests has no capture phase either.
  const window = new EventTarget();
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", {
    addEventListener: (type: string, listener: EventListener) =>
      window.addEventListener(type, listener),
    removeEventListener: (type: string, listener: EventListener) =>
      window.removeEventListener(type, listener),
  });
  vi.stubGlobal("MediaSource", Source);
  vi.stubGlobal("fetch", async (path: string) => {
    asked.downloads.push(path);
    if (offline) throw new TypeError("Offline");
    return new Response(path);
  });
  vi.stubGlobal(
    "URL",
    Object.assign(class extends URL {}, {
      createObjectURL: (file: unknown) => {
        const address = `blob:${++addresses}`;
        files.set(address, file);
        return address;
      },
      revokeObjectURL: (address: string) => files.delete(address),
    }),
  );

  return {
    asked,
    /** Files that the page still keeps for its videos. */
    files,
    /** What people in front of it hear now. */
    heard: () => page.find((video) => video.heard)?.piece ?? null,
    /** What its player has: a piece, `clip` for the silent one, or nothing. */
    playing: () =>
      page.flatMap((video) =>
        video.holdsFile && !video.paused ? [video.piece] : [],
      ),
    /** Where the piece is, in seconds. */
    place: () => player?.currentTime ?? 0,
    /** The most media that ever had a file at the same time. */
    most: () => most,
    /** Something else on the television takes the player for a moment. */
    interrupt: (how: Loss) => player?.lose(how),
    setOffline: (value: boolean) => {
      offline = value;
    },
    setHidden: (value: boolean) => {
      document.hidden = value;
      document.dispatchEvent(new Event("visibilitychange"));
    },
    press: () => {
      manners.asks = false;
      window.dispatchEvent(new Event("click"));
    },
  };
}
