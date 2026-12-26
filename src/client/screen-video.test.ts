import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MUSIC_LENGTHS } from "./audio/catalogue.js";
import { isTelevisionBrowser } from "./display.js";
import { PICTURE_LENGTH } from "./screen-video.js";

const CHROME =
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

describe("the video that keeps a television on", () => {
  it("lasts longer than every piece of music it goes with", () => {
    expect(PICTURE_LENGTH * 1_000).toBeGreaterThan(
      Math.max(...Object.values(MUSIC_LENGTHS)),
    );
  });
  it.each([
    ["LG", `Mozilla/5.0 (Web0S; Linux/SmartTV) ${CHROME} WebAppManager`],
    ["Samsung", `Mozilla/5.0 (SMART-TV; LINUX; Tizen 9.0) ${CHROME}`],
    ["Sony", `Mozilla/5.0 (Linux; Android 12; BRAVIA 4K VH2) ${CHROME}`],
    ["Amazon", `Mozilla/5.0 (Linux; Android 9; AFTMM) ${CHROME}`],
  ])("knows the browser of %s", (_, userAgent) => {
    expect(isTelevisionBrowser(userAgent)).toBe(true);
  });
  it.each([
    ["Windows", `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME}`],
    ["a phone", `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile`],
    [
      "a Mac",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
    ],
  ])("leaves %s alone", (_, userAgent) => {
    expect(isTelevisionBrowser(userAgent)).toBe(false);
  });
});

/** What the page holds, in place of a document: the runtime has none. */
class FakeVideo extends EventTarget {
  static inPage: FakeVideo[] = [];
  /** What each play() did, in order, with how many videos had a file then. */
  static starts: { video: FakeVideo; players: number }[] = [];
  src = "";
  sources: { src: string; type: string }[] = [];
  volume = 1;
  readyState = 4;
  muted = false;
  paused = true;
  ended = false;
  get holdsFile() {
    return this.src !== "" || this.sources.length > 0;
  }
  setAttribute() {}
  removeAttribute(name: string) {
    if (name === "src") this.src = "";
  }
  append(source: { src: string; type: string }) {
    this.sources.push(source);
  }
  replaceChildren() {
    this.sources = [];
  }
  load() {
    this.paused = true;
  }
  remove() {
    FakeVideo.inPage = FakeVideo.inPage.filter((video) => video !== this);
  }
  tell(type: string) {
    this.dispatchEvent(new Event(type));
  }
  async play() {
    this.paused = false;
    FakeVideo.starts.push({
      video: this,
      players: FakeVideo.inPage.filter((video) => video.holdsFile).length,
    });
  }
  pause() {
    this.paused = true;
  }
}
class FakeBuffer extends EventTarget {
  appendWindowEnd = Number.POSITIVE_INFINITY;
  buffered = { end: () => 188.24 };
  type: string;
  constructor(type: string) {
    super();
    this.type = type;
  }
  appendBuffer() {
    queueMicrotask(() => this.dispatchEvent(new Event("updateend")));
  }
}
class FakeSource extends EventTarget {
  static last: FakeSource;
  static isTypeSupported = () => true;
  buffers: FakeBuffer[] = [];
  endOfStream = vi.fn();
  constructor() {
    super();
    FakeSource.last = this;
    queueMicrotask(() => this.dispatchEvent(new Event("sourceopen")));
  }
  addSourceBuffer(type: string) {
    const buffer = new FakeBuffer(type);
    this.buffers.push(buffer);
    return buffer;
  }
}

describe("the music of a television", () => {
  const addresses = new Set<string>();
  const joined = new Set<string>();
  let page: EventTarget & { hidden: boolean };
  const answer = vi.fn(async () => new Response("picture"));
  let screen: typeof import("./screen-video.js");

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    FakeVideo.inPage = [];
    FakeVideo.starts = [];
    addresses.clear();
    joined.clear();
    answer.mockClear();
    page = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal(
      "document",
      Object.assign(page, {
        createElement: (name: string) =>
          name === "video" ? new FakeVideo() : { src: "", type: "" },
        documentElement: { toggleAttribute: () => {} },
        body: {
          prepend: (video: FakeVideo) => FakeVideo.inPage.unshift(video),
        },
      }),
    );
    vi.stubGlobal("MediaSource", FakeSource);
    vi.stubGlobal("fetch", answer);
    let made = 0;
    vi.stubGlobal(
      "URL",
      class extends URL {
        static override createObjectURL = (from: unknown) => {
          const address = `blob:${++made}`;
          addresses.add(address);
          if (from instanceof FakeSource) joined.add(address);
          return address;
        };
        static override revokeObjectURL = (address: string) => {
          addresses.delete(address);
        };
      },
    );
    screen = await import("./screen-video.js");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** A downloaded piece. */
  async function open() {
    const piece = screen.openMusicVideo();
    const media = piece.media as unknown as FakeVideo;
    media.volume = 0;
    await piece.load(new Blob(["music"]));
    return {
      piece,
      media,
      play: async () => {
        piece.begin();
        void media.play();
        await vi.advanceTimersByTimeAsync(0);
      },
    };
  }
  const playing = () => FakeVideo.inPage.filter((video) => !video.paused);

  it("plays one media at a time, and none for a piece that waits", async () => {
    screen.playScreenVideo();
    const [clip] = playing();
    expect(clip?.sources.map(({ type }) => type)).toEqual([
      "video/mp4",
      "video/webm",
    ]);
    const { media, play, piece } = await open();
    expect(media.holdsFile).toBe(false);
    expect(playing()).toEqual([clip]);
    await play();
    // The clip has gone before the piece starts, not after.
    expect(FakeVideo.starts.at(-1)).toEqual({ video: media, players: 1 });
    expect(clip?.holdsFile).toBe(false);
    expect(playing()).toEqual([media]);
    const [sound, image] = FakeSource.last.buffers;
    expect(sound?.type).toContain("opus");
    expect(image?.appendWindowEnd).toBe(188.24);
    expect(FakeSource.last.endOfStream).toHaveBeenCalledTimes(1);
    piece.end();
    expect(media.holdsFile).toBe(false);
    expect(playing()).toHaveLength(1);
    expect(playing()[0]?.muted).toBe(true);
  });

  it("starts loud enough to need the same leave as any other sound", async () => {
    const { media, play } = await open();
    await play();
    expect(media.volume).toBeGreaterThan(0);
    expect(media.volume).toBeLessThan(0.001);
  });

  it("keeps the player when it stops by itself, until it gives it back", async () => {
    screen.playScreenVideo();
    const { media, play, piece } = await open();
    await play();
    // It is about to start again: the silent clip would stop it once more.
    media.paused = true;
    media.tell("pause");
    expect(FakeVideo.inPage).toEqual([media]);
    // Its file goes at once: a television takes a moment to be done with it.
    piece.television?.stopped(false);
    expect(media.holdsFile).toBe(false);
    expect(addresses.size).toBe(0);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(FakeVideo.inPage).toEqual([]);
    await play();
    expect(playing()).toEqual([media]);
    piece.end();
    expect(playing().map(({ muted }) => muted)).toEqual([true]);
  });

  it("starts the silent clip again after something else stopped it", async () => {
    const release = screen.playScreenVideo();
    const [clip] = playing() as [FakeVideo];
    clip.paused = true;
    clip.tell("pause");
    await vi.advanceTimersByTimeAsync(6_000);
    expect(playing()).toEqual([clip]);
    clip.paused = true;
    clip.tell("pause");
    release();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(FakeVideo.inPage).toEqual([]);
  });

  it("takes the player from the piece before, never beside it", async () => {
    screen.playScreenVideo();
    const first = await open();
    await first.play();
    const second = await open();
    await second.play();
    expect(FakeVideo.starts.at(-1)).toEqual({
      video: second.media,
      players: 1,
    });
    expect(first.media.holdsFile).toBe(false);
    // The one that left has nothing more to say.
    first.piece.unload();
    expect(FakeVideo.inPage).toEqual([second.media]);
    expect(addresses.size).toBe(1);
  });

  it("keeps the music without the picture when the two do not play together", async () => {
    const outcomes: boolean[] = [];
    for (let time = 0; time < 3; time++) {
      const { piece, media, play } = await open();
      await play();
      outcomes.push(joined.has(media.src));
      // LG: both files are accepted, and then the player gives up.
      piece.television?.stopped(true);
      piece.unload();
    }
    expect(outcomes).toEqual([true, true, false]);
  });

  it("forgives a failure once another piece has played", async () => {
    for (let time = 0; time < 6; time++) {
      const { piece, media, play } = await open();
      await play();
      expect(joined.has(media.src)).toBe(true);
      if (time % 2 === 0) piece.television?.stopped(true);
      else piece.television?.steady();
      piece.unload();
    }
  });

  it("keeps the picture through a bad moment of a television that has played it", async () => {
    const joins = async (stopped: boolean) => {
      const { piece, media, play } = await open();
      await play();
      const result = joined.has(media.src);
      if (stopped) piece.television?.stopped(true);
      else piece.television?.steady();
      piece.unload();
      return result;
    };
    expect(await joins(false)).toBe(true);
    for (let time = 0; time < 6; time++) expect(await joins(true)).toBe(true);
    expect(await joins(true)).toBe(false);
  });

  it("tells of files that cannot be joined", async () => {
    const error = vi.fn();
    vi.spyOn(FakeSource.prototype, "addSourceBuffer").mockImplementation(() => {
      throw new DOMException("No", "NotSupportedError");
    });
    const { media, play, piece } = await open();
    media.addEventListener("error", error);
    await play();
    expect(error).toHaveBeenCalledTimes(1);
    piece.unload();
    vi.restoreAllMocks();
  });

  it("downloads the picture once, and again only after a failure", async () => {
    answer.mockRejectedValueOnce(new TypeError("offline"));
    const plain = await open();
    await plain.play();
    expect(joined.has(plain.media.src)).toBe(false);
    plain.piece.unload();
    for (let time = 0; time < 3; time++) {
      const next = await open();
      await next.play();
      expect(joined.has(next.media.src)).toBe(true);
      next.piece.unload();
    }
    expect(answer).toHaveBeenCalledTimes(2);
  });

  it("leaves nothing behind after an evening of music", async () => {
    const stop = screen.playScreenVideo();
    for (let time = 0; time < 50; time++) {
      const { piece, play } = await open();
      await play();
      if (time % 3 === 0) piece.end();
      if (time % 4 === 0) {
        piece.begin();
        // Left while its two files are being joined.
        piece.unload();
      } else piece.unload();
    }
    await vi.advanceTimersByTimeAsync(20_000);
    expect(addresses.size).toBe(0);
    expect(FakeVideo.inPage).toHaveLength(1);
    stop();
    expect(FakeVideo.inPage).toHaveLength(0);
  });

  it("does not play behind another tab", async () => {
    screen.playScreenVideo();
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    expect(FakeVideo.inPage).toHaveLength(0);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
    expect(playing()).toHaveLength(1);
  });
});
