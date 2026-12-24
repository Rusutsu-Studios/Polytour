import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whenBoardReady } from "./board-ready.js";

/** A page whose board is drawn, one frame every `frameMs`. */
function page(frameMs: number) {
  vi.stubGlobal("document", { querySelector: () => ({}), body: {} });
  vi.stubGlobal(
    "MutationObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("requestAnimationFrame", (next: () => void) =>
    setTimeout(next, frameMs),
  );
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("waiting for a drawn board", () => {
  it("goes on after a few smooth frames", () => {
    page(16);
    const ready = vi.fn();
    whenBoardReady({}, ready);
    vi.advanceTimersByTime(100);
    expect(ready).toHaveBeenCalledOnce();
  });

  it("gives a computer that is never smooth the time it is told to", () => {
    page(100);
    const forever = vi.fn();
    whenBoardReady({}, forever);
    const patient = vi.fn();
    whenBoardReady({ calmMs: 3000 }, patient);
    vi.advanceTimersByTime(2900);
    expect(patient).not.toHaveBeenCalled();
    vi.advanceTimersByTime(300);
    expect(patient).toHaveBeenCalledOnce();
    expect(forever).not.toHaveBeenCalled();
  });
});
