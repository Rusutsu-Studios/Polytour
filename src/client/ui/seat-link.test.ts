import { describe, expect, it } from "vitest";
import { LINK_LIFETIME } from "../../shared/protocol/index.js";
import { linkPhase } from "./seat-link.js";

const link = { seat: 0 as const, key: "not-a-real-key", expiresAt: 0 };
const at = (more: Partial<Parameters<typeof linkPhase>[0]> = {}) =>
  linkPhase({
    wanted: true,
    link,
    seat: 0,
    known: null,
    receivedAt: 0,
    now: 0,
    failed: false,
    ...more,
  });

describe("the code that links a phone", () => {
  it("is shown with the time it has left, by this device's own clock", () => {
    expect(at()).toEqual({
      status: "ready",
      link,
      secondsLeft: LINK_LIFETIME / 1000,
    });
    expect(at({ now: 60_500 })).toMatchObject({
      secondsLeft: LINK_LIFETIME / 1000 - 60,
    });
  });
  it("is replaced before it dies in somebody's camera", () => {
    expect(at({ now: LINK_LIFETIME - 21_000 }).status).toBe("ready");
    expect(at({ now: LINK_LIFETIME - 19_000 }).status).toBe("loading");
    expect(at({ now: LINK_LIFETIME + 1 }).status).toBe("loading");
  });
  it("never shows a code that has served, or the code of someone else", () => {
    expect(at({ known: link.key }).status).toBe("loading");
    expect(at({ seat: 1 }).status).toBe("loading");
  });
  it("says that it did not come, and stays away until wanted", () => {
    expect(at({ link: null, failed: true }).status).toBe("failed");
    expect(at({ wanted: false }).status).toBe("hidden");
    // A late answer is as good as another.
    expect(at({ failed: true }).status).toBe("ready");
  });
});
