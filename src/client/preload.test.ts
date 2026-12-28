import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loaded: string[] = [];
let boardReady: (() => void) | undefined;
let wantsSound = true;
let graphics = "high";

const images: { src: string; fetchPriority?: string; onload?: () => void }[] =
  [];

/** A new visit, whose files say when they are asked for. */
async function open(browser: object = {}) {
  const file = (name: string, content: object = {}) => {
    loaded.push(name);
    return content;
  };
  vi.doMock("./ui/board-ready.js", () => ({
    whenBoardReady: (_: unknown, ready: () => void) => {
      boardReady = ready;
    },
  }));
  vi.doMock("./settings/store.js", () => ({
    getSettings: () => ({ graphics }),
  }));
  vi.doMock("./ui/MatchView.js", () =>
    file("match", { MATCH_PICTURES: ["/one.webp", "/two.webp"] }),
  );
  vi.doMock("./ui/board-spots.js", () => file("spots"));
  vi.doMock("./ui/CityIllustration.js", () => ({
    preloadBuildings: async () => file("buildings"),
  }));
  vi.doMock("./audio/audio.js", () => file("audio"));
  vi.doMock("./audio/useGameAudio.js", () => ({
    audioWanted: () => wantsSound,
  }));
  vi.stubGlobal("navigator", browser);
  return (await import("./preload.js")).preloadMatch;
}
/** The same visit, on a phone in front of a television. */
async function openBeside(browser: object = {}) {
  await open(browser);
  return (await import("./preload.js")).preloadSounds;
}

beforeEach(() => {
  vi.resetModules();
  loaded.length = 0;
  images.length = 0;
  boardReady = undefined;
  wantsSound = true;
  graphics = "high";
  const idle = (run: () => void) => setTimeout(run, 0);
  vi.stubGlobal("window", { requestIdleCallback: idle });
  vi.stubGlobal("requestIdleCallback", idle);
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      constructor() {
        images.push(this);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("what a match needs", () => {
  it("comes behind the board, one file at a time and only once", async () => {
    const preloadMatch = await open();
    preloadMatch();
    await new Promise((done) => setTimeout(done, 20));
    expect(loaded).toEqual([]);

    boardReady?.();
    await vi.waitFor(() => expect(images).toHaveLength(1));
    expect(loaded).toEqual(["match", "spots", "buildings", "audio"]);
    expect(images[0]).toMatchObject({ src: "/one.webp", fetchPriority: "low" });
    await new Promise((done) => setTimeout(done, 20));
    expect(images).toHaveLength(1);

    // The second page of the visit asks again.
    boardReady = undefined;
    preloadMatch();
    expect(boardReady).toBeUndefined();
    images[0].onload?.();
    await vi.waitFor(() => expect(images).toHaveLength(2));
    images[1].onload?.();
    await new Promise((done) => setTimeout(done, 20));
    expect(images.map(({ src }) => src)).toEqual(["/one.webp", "/two.webp"]);
  });

  it("leaves the sounds of a muted game alone", async () => {
    wantsSound = false;
    (await open())();
    boardReady?.();
    await vi.waitFor(() => expect(images).toHaveLength(1));
    expect(loaded).toEqual(["match", "spots", "buildings"]);
  });

  it("leaves the code of the 3D board alone on the 2D one", async () => {
    graphics = "toaster";
    (await open())();
    boardReady?.();
    await vi.waitFor(() => expect(images).toHaveLength(1));
    expect(loaded).toEqual(["match", "buildings", "audio"]);
  });

  it("asks for nothing without a network, then goes on", async () => {
    let back = () => {};
    vi.stubGlobal("window", {
      requestIdleCallback: true,
      addEventListener: (_: string, resume: () => void) => {
        back = resume;
      },
    });
    const preloadMatch = await open({ onLine: false });
    preloadMatch();
    boardReady?.();
    await new Promise((done) => setTimeout(done, 20));
    expect(loaded).toEqual([]);
    vi.stubGlobal("navigator", { onLine: true });
    back();
    await vi.waitFor(() => expect(images).toHaveLength(1));
    expect(loaded).toEqual(["match", "spots", "buildings", "audio"]);
  });

  it("waits for its use when the browser asks to save data", async () => {
    (await open({ connection: { saveData: true } }))();
    expect(boardReady).toBeUndefined();
  });

  it("is only the sounds on a phone without a board", async () => {
    (await openBeside())();
    await vi.waitFor(() => expect(loaded).toEqual(["audio"]));
    await new Promise((done) => setTimeout(done, 20));
    expect(loaded).toEqual(["audio"]);
    expect(boardReady).toBeUndefined();
    expect(images).toEqual([]);
  });

  it.each([
    ["muted", {}, false],
    ["asked to save data", { connection: { saveData: true } }, true],
  ])("is nothing at all on such a phone when %s", async (_, browser, sound) => {
    wantsSound = sound;
    (await openBeside(browser))();
    await new Promise((done) => setTimeout(done, 20));
    expect(loaded).toEqual([]);
  });
});
