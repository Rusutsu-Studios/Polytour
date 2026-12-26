import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openSoundFile } from "./decode.js";
import { mp3Length, silenceBefore } from "./mp3.js";
import { FakeContext } from "./web-audio.fixture.js";

/** The start of a file of ours: 32 kHz, 1105 samples of silence, then so many. */
function mp3({ frames = 5_000, front = 576, end = 700 } = {}) {
  const file = new ArrayBuffer(400);
  const bytes = new Uint8Array(file);
  bytes.set([0xff, 0xfb, 0x58, 0x64]);
  bytes.set(new TextEncoder().encode("Info"), 36);
  const view = new DataView(file);
  view.setUint32(36 + 8, frames);
  view.setUint32(36 + 141, ((front << 12) | end) << 8);
  return file;
}
const seconds = (samples: number) => samples / 32_000;
const SOUND = 5_000 * 1_152 - 576 - 700;

describe("the silence an MP3 adds", () => {
  it("is read in the file", () => {
    expect(mp3Length(mp3())).toEqual({
      sound: seconds(SOUND),
      before: seconds(576 + 529),
      added: seconds(576 + 700),
      frame: seconds(1_152),
    });
    expect(mp3Length(new ArrayBuffer(400))).toBeNull();
    expect(mp3Length(new ArrayBuffer(2))).toBeNull();
  });

  it("is found by the length of what a browser decoded", () => {
    const length = mp3Length(mp3());
    // Taken out by the browser, as Chromium does; the end is not always exact.
    expect(silenceBefore(seconds(SOUND), length)).toBe(0);
    expect(silenceBefore(seconds(SOUND - 50), length)).toBe(0);
    expect(silenceBefore(seconds(SOUND + 100), length)).toBe(0);
    // Kept.
    const kept = SOUND + 576 + 700;
    expect(silenceBefore(seconds(kept), length)).toBeCloseTo(0.0345, 4);
    // Kept, after the frame that says all this.
    expect(silenceBefore(seconds(kept + 1_152), length)).toBeCloseTo(0.0705, 4);
    expect(silenceBefore(12, null)).toBe(0);
  });

  it("is not looked for in front when only the end was kept", () => {
    // Bossa Antigua and Bassa Island: the silence at their end is the longer one.
    const end = 1_680;
    const length = mp3Length(mp3({ end }));
    const sound = 5_000 * 1_152 - 576 - end;
    expect(silenceBefore(seconds(sound + end - 529), length)).toBe(0);
    const kept = seconds(sound + 576 + end);
    expect(silenceBefore(kept, length)).toBeCloseTo(0.0345, 4);
  });
});

describe("the file an iPhone plays", () => {
  const answer = vi.fn<(url: string) => Promise<Response>>();
  const note = vi.fn();
  const open = (context: FakeContext) =>
    openSoundFile("dice", context.asContext(), note);
  beforeEach(() => {
    note.mockReset();
    answer.mockReset().mockImplementation(async () => new Response(mp3()));
    vi.stubGlobal("fetch", answer);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const urls = () => answer.mock.calls.map(([url]) => url);

  it("is the MP3 alone, and can be decoded again without a download", async () => {
    const context = new FakeContext();
    const file = await open(context);
    context.decodeAudioData.mockResolvedValue({
      duration: seconds(SOUND + 576 + 700),
      length: 1,
    });
    const decoded = await file.decode();
    expect(decoded.file).toBe("MP3");
    expect(decoded.from).toBeCloseTo(0.0345, 4);
    await file.decode();
    // A decoder empties what it is given.
    const [first, second] = context.decodeAudioData.mock.calls;
    expect(first?.[0]).not.toBe(second?.[0]);
    expect(urls()).toEqual(["/assets/audio/dice.mp3"]);
    expect(note).not.toHaveBeenCalled();
  });

  it("says why it did not come, unless nobody waits for it", async () => {
    const context = new FakeContext().asContext();
    answer.mockRejectedValue(new TypeError("Load failed"));
    await expect(
      openSoundFile("bossa-antigua", context, note),
    ).rejects.toThrow();
    expect(note).toHaveBeenLastCalledWith(
      "bossa-antigua",
      expect.objectContaining({ message: "Load failed" }),
    );
    answer.mockResolvedValue(new Response(null, { status: 404 }));
    await expect(
      openSoundFile("bossa-antigua", context, note),
    ).rejects.toThrow();
    expect(note).toHaveBeenLastCalledWith(
      "bossa-antigua",
      expect.objectContaining({ message: "No sound: 404" }),
    );
    note.mockReset();
    await expect(
      openSoundFile("bossa-antigua", context, note, AbortSignal.abort()),
    ).rejects.toThrow();
    expect(note).not.toHaveBeenCalled();
  });

  it("is the file of the others when the MP3 cannot be decoded", async () => {
    const context = new FakeContext();
    const file = await open(context);
    context.decodeAudioData.mockRejectedValueOnce(
      new DOMException("Unable to decode", "EncodingError"),
    );
    expect(await file.decode()).toMatchObject({ file: "WebM", from: 0 });
    expect(urls()).toEqual([
      "/assets/audio/dice.mp3",
      "/assets/audio/dice.webm",
    ]);
    expect(note).toHaveBeenCalledExactlyOnceWith("dice MP3", expect.anything());
  });

  it("fails, and says why, when neither can be", async () => {
    const context = new FakeContext();
    const file = await open(context);
    context.decodeAudioData.mockResolvedValue({ duration: 0, length: 0 });
    await expect(file.decode()).rejects.toThrow("Empty sound");
    expect(note.mock.calls.map(([what]) => what)).toEqual([
      "dice MP3",
      "dice WebM",
    ]);
    answer.mockResolvedValue(new Response(null, { status: 404 }));
    await expect(open(context)).rejects.toThrow("404");
  });
});
