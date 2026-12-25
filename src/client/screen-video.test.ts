import { describe, expect, it } from "vitest";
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
