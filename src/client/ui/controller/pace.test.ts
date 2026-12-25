import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DECISION_TIMING } from "../../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
  toPublic,
} from "../../../shared/engine/index.js";
import type { AnimationContext } from "../../director/director.js";
import { OPENING_MS } from "../start-order-timing.js";
import { createPace, DICE_READ_MS, paceOf, salaryShare } from "./pace.js";

const state: PublicState = toPublic(
  createGame(
    { ...DEFAULT_GAME_CONFIG, festivalCount: 0 },
    ["Ada", "Bea"].map((name, index) => ({
      playerId: `player-${index}`,
      name,
      control: "human" as const,
    })),
    7,
    { now: 0 },
  ).state,
);
const context = (more: Partial<AnimationContext> = {}): AnimationContext => ({
  previous: state,
  next: state,
  upcoming: [],
  playbackRate: 1,
  reducedMotion: false,
  ...more,
});
const dice = {
  type: "DiceRolled",
  seat: 0,
  dice: [3, 4],
  isDouble: false,
  purpose: "move",
} as GameEvent;
const walk = (from: number, steps: number) =>
  ({
    type: "PlayerMoved",
    seat: 0,
    from,
    position: (from + steps) % 32,
    laps: 1,
    steps,
  }) as GameEvent;

function setup(standing = { busy: false, history: [] as GameEvent[] }) {
  const revealStarter = vi.fn();
  const pace = createPace({ standing: () => standing, revealStarter });
  return { pace, revealStarter, now: () => pace.getSnapshot() };
}

describe("the pace of a phone beside the television", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("keeps a throw secret until the dice lie still, and holds the queue", async () => {
    const { pace, now } = setup();
    let done = false;
    void pace.presenter.animate(dice, context()).then(() => {
      done = true;
    });
    expect(now().beat).toMatchObject({ event: dice, revealed: false });
    await vi.advanceTimersByTimeAsync(DICE_READ_MS - 1);
    expect(now().beat?.revealed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(now().beat?.revealed).toBe(true);
    // Told in the list only once the television is through with it.
    expect(now().told).toEqual([]);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(paceOf(dice, 1) - DICE_READ_MS);
    expect(done).toBe(true);
    expect(now().told).toEqual([dice]);
  });

  it("reads the total before the throw ends", () => {
    expect(DICE_READ_MS).toBeLessThan(DECISION_TIMING.diceAnimation);
  });

  it("follows a television that catches up", async () => {
    const { pace } = setup();
    let done = false;
    void pace.presenter.animate(dice, context({ playbackRate: 2 })).then(() => {
      done = true;
    });
    await vi.advanceTimersByTimeAsync(paceOf(dice, 1) / 2);
    expect(done).toBe(true);
  });

  it("takes no time for what the board does not play", async () => {
    const { pace, now } = setup();
    const closed = { type: "DecisionClosed" } as GameEvent;
    await pace.presenter.animate(closed, context());
    expect(now()).toMatchObject({ beat: null, told: [closed] });
  });

  it("names the first player when the wheel stops", async () => {
    const { pace, revealStarter } = setup();
    const created = { type: "GameCreated", state } as GameEvent;
    void pace.presenter.animate(created, context({ previous: null }));
    // Its band opens before it turns.
    await vi.advanceTimersByTimeAsync(
      OPENING_MS + DECISION_TIMING.startSpinAnimation - 1,
    );
    expect(revealStarter).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(revealStarter).toHaveBeenCalledOnce();
  });

  it("pays the salary where the pawn passes Start", async () => {
    const { pace, now } = setup();
    const event = {
      type: "SalaryPaid",
      seat: 0,
      amount: 400_000,
    } as Extract<GameEvent, { type: "SalaryPaid" }>;
    const settle = vi.fn(() => true);
    const move = walk(30, 8);
    const previous = {
      ...state,
      players: state.players.map((player) => ({ ...player, position: 30 })),
    };
    void pace.presenter.animate(
      move,
      context({ previous, salary: { event, settle } }),
    );
    const start = paceOf(move, 1) * salaryShare(move, previous);
    await vi.advanceTimersByTimeAsync(start - 1);
    expect(settle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2);
    expect(settle).toHaveBeenCalledOnce();
    await vi.runAllTimersAsync();
    expect(now().told).toEqual([move, event]);
  });

  it("lets go of the queue at once when the view is cut short", async () => {
    const { pace, now } = setup();
    let done = false;
    void pace.presenter.animate(dice, context()).then(() => {
      done = true;
    });
    pace.presenter.cancel();
    await Promise.resolve();
    expect(done).toBe(true);
    await vi.runAllTimersAsync();
    expect(now().beat?.revealed).toBe(false);
    expect(now().told).toEqual([]);
  });

  it("starts from the log of a recovered match, but not of a paused throw", () => {
    const history = [dice, walk(0, 7)];
    const still = setup({ busy: false, history });
    still.pace.presenter.snap(state);
    expect(still.now().told).toEqual(history);
    const paused = setup({ busy: true, history });
    paused.pace.presenter.snap(state);
    expect(paused.now().told).toEqual([]);
  });

  it("stands in the middle of a walk where Start is", () => {
    const at = (position: number) => ({
      ...state,
      players: state.players.map((player) => ({ ...player, position })),
    });
    expect(salaryShare(walk(30, 8), at(30))).toBeCloseTo(0.25);
    expect(salaryShare(walk(28, 4), at(28))).toBe(1);
    expect(salaryShare(walk(28, 4), null)).toBe(1);
    expect(salaryShare(dice, state)).toBe(1);
  });
});
