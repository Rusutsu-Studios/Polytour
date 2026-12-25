import { describe, expect, it } from "vitest";
import type { LobbyState } from "../../shared/protocol/index.js";
import { answeredElsewhere } from "./shared-answers.js";

const lobby = (devices?: number) =>
  ({
    seats: [{ seat: 0, ...(devices ? { devices } : {}) }, { seat: 1 }],
  }) as unknown as LobbyState;

describe("answers given on two devices of one player", () => {
  it("keeps quiet about the slower of the two", () => {
    for (const reason of ["stale", "not-your-turn", "randomness-pending"])
      expect(answeredElsewhere(reason, lobby(2), 0)).toBe(true);
  });
  it("still explains a refusal to a player with one device", () => {
    expect(answeredElsewhere("stale", lobby(), 0)).toBe(false);
    expect(answeredElsewhere("stale", lobby(2), 1)).toBe(false);
    expect(answeredElsewhere("stale", null, 0)).toBe(false);
    expect(answeredElsewhere("stale", lobby(2), null)).toBe(false);
  });
  it("still tells what no other device can explain", () => {
    for (const reason of ["game-paused", "decision-expired", "rate-limited"])
      expect(answeredElsewhere(reason, lobby(3), 0)).toBe(false);
  });
});
