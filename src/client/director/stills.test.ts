import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DECISION_TIMING } from "../../shared/board/index.js";
import {
  applyEvent,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
} from "../../shared/engine/index.js";
import type { AnimationContext } from "./director.js";
import { stillPlayer, stills } from "./stills.js";

const state: PublicState = createGame(
  DEFAULT_GAME_CONFIG,
  [
    { playerId: "ada", name: "Ada", control: "human" },
    { playerId: "bea", name: "Bea", control: "human" },
  ],
  7,
  { now: 0 },
).state;
const place = (view: PublicState) =>
  view.players.find(({ seat }) => seat === 0)?.position;
const walk = (from: number, steps: number): GameEvent => ({
  type: "PlayerMoved",
  seat: 0,
  from,
  steps,
  position: (from + steps + 32) % 32,
  laps: 0,
});
const context = (
  event: GameEvent,
  patch: Partial<AnimationContext> = {},
): AnimationContext => ({
  previous: state,
  next: applyEvent(state, event),
  upcoming: [],
  seq: 1,
  reveal: () => {},
  playbackRate: 1,
  reducedMotion: true,
  ...patch,
});
const roll: GameEvent = {
  type: "DiceRolled",
  seat: 0,
  dice: [2, 3],
  isDouble: false,
  purpose: "move",
};

describe("still pictures", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** What the board shows, and when it is done, in milliseconds. */
  function watch(event: GameEvent, patch: Partial<AnimationContext> = {}) {
    const log: string[] = [];
    const now = Date.now();
    const at = () => Date.now() - now;
    const player = stillPlayer((view) => log.push(`${at()} ${place(view)}`));
    void player
      .play(event, context(event, patch))
      .then(() => log.push(`${at()} done`));
    return { log, player };
  }

  it("leaves the dice on the table as long as a throw takes", async () => {
    const { log } = watch(roll);
    await vi.advanceTimersByTimeAsync(DECISION_TIMING.diceAnimation - 1);
    expect(log).toEqual(["0 0"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(log).toEqual(["0 0", "1700 done"]);
  });

  it("puts the pawn on each space of its way", async () => {
    const { log } = watch(walk(30, 4));
    await vi.runAllTimersAsync();
    expect(log).toEqual([
      "0 30",
      "300 31",
      "600 0",
      "900 1",
      "1200 2",
      "1200 done",
    ]);
  });

  it("walks backwards, and fits a long way in the longest walk", () => {
    const pictures = (event: GameEvent) => stills(event, context(event));
    expect(pictures(walk(1, -3)).map((still) => place(still.state))).toEqual([
      1, 0, 31, 30,
    ]);
    const long = pictures(walk(4, 30));
    expect(long.reduce((total, { ms }) => total + ms, 0)).toBeCloseTo(
      DECISION_TIMING.walkAnimation,
    );
  });

  it("pays the salary of a move once, when the pawn stands on Start", async () => {
    const paid: number[] = [];
    const now = Date.now();
    const settle = vi.fn(() => {
      paid.push(Date.now() - now);
      return true;
    });
    const salary = {
      event: { type: "SalaryPaid", seat: 0, amount: 1, cash: 1 } as const,
      settle,
    };
    watch(walk(30, 4), { salary });
    await vi.runAllTimersAsync();
    // The Director pays it once, however often the board asks.
    expect(paid[0]).toBe(600);
  });

  it("goes faster to catch up, and never waits for what has no picture", async () => {
    const late = watch(roll, { playbackRate: 2 });
    const quiet = watch({ type: "DecisionClosed" });
    await vi.advanceTimersByTimeAsync(0);
    expect(quiet.log).toEqual(["0 0", "0 done"]);
    await vi.runAllTimersAsync();
    expect(late.log.at(-1)).toBe("850 done");
  });

  it("shows nothing more once it is stopped", async () => {
    const { log, player } = watch(walk(0, 5));
    await vi.advanceTimersByTimeAsync(300);
    player.stop();
    await vi.runAllTimersAsync();
    expect(log).toEqual(["0 0", "300 1", "300 done"]);
  });
});
