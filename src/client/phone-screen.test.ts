import { afterEach, describe, expect, it, vi } from "vitest";
import { deviceWords, touchWords } from "./phone-screen.js";

/** The device in hand: which questions about it are true, and its screen. */
function device(answers: readonly string[], side = 1080) {
  vi.stubGlobal("window", {
    matchMedia: (query: string) => ({
      matches: answers.some((answer) => query.includes(answer)),
    }),
    screen: { width: side, height: 1920 },
  });
}
afterEach(() => vi.unstubAllGlobals());

describe("the words of a device", () => {
  it("speaks of clicks with a mouse and of touches with a finger", () => {
    device(["pointer: fine"]);
    expect(touchWords("Cliquez sur une case.")).toBe("Cliquez sur une case.");
    device(["pointer: coarse"]);
    expect(touchWords("Cliquez sur une case.")).toBe("Touchez une case.");
    expect(touchWords("Puis cliquez ici.")).toBe("Puis touchez ici.");
    expect(touchWords("Click a space.")).toBe("Tap a space.");
  });

  it("calls a phone a phone, and leaves a computer or a tablet as they were", () => {
    device(["pointer: coarse"], 390);
    expect(deviceWords("Sur ce PC")).toBe("Sur ce téléphone");
    expect(deviceWords("Ce PC")).toBe("Ce téléphone");
    expect(deviceWords("Player on this PC")).toBe("Player on this phone");
    expect(deviceWords("This PC")).toBe("This phone");
    device(["pointer: coarse"], 820);
    expect(deviceWords("Sur ce PC")).toBe("Sur ce PC");
    device(["pointer: fine"], 390);
    expect(deviceWords("Sur ce PC")).toBe("Sur ce PC");
  });
});
