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
import { createInStep } from "../../net/in-step.js";
import { OPENING_MS } from "../start-order-timing.js";
import {
  createPace,
  DICE_READ_MS,
  paceOf,
  SILENCE_MS,
  salaryShare,
  WHEEL_SILENCE_MS,
} from "./pace.js";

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
  seq: 1,
  reveal: () => {},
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
  const step = createInStep();
  const pace = createPace({ standing: () => standing, revealStarter, step });
  return { pace, step, revealStarter, now: () => pace.getSnapshot() };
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

  describe("with a television in step", () => {
    const created = { type: "GameCreated", state } as GameEvent;
    const card: GameEvent = {
      type: "CardDrawn",
      seat: 0,
      card: "Windfall",
      kept: false,
    };
    const doubles = {
      type: "SentToIsland",
      seat: 0,
      reason: "triple-double",
    } as GameEvent;
    /** One event on the phone, as the Director plays it, beside a television. */
    function play(event: GameEvent, more: Partial<AnimationContext> = {}) {
      const setUp = setup();
      setUp.step.connect(() => {}, true);
      const { presenter } = setUp.pace;
      const its = context(more);
      let left = false;
      let done = false;
      const announcement = presenter.announce?.(event, its) ?? null;
      const animate = () => {
        left = true;
        return presenter.animate(event, its);
      };
      void (announcement ? announcement.then(animate) : animate()).then(() => {
        done = true;
      });
      return {
        ...setUp,
        /** Its news has been read, if it has any: the other presenters play it. */
        left: () => left,
        done: () => done,
      };
    }
    const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

    it("does not name the first player before a slow television has", async () => {
      const { step, now, revealStarter, done } = play(created);
      await wait(12_000);
      expect(revealStarter).not.toHaveBeenCalled();
      expect(now().beat?.revealed).toBe(false);
      step.hear({ type: "shown", seq: 1 });
      expect(revealStarter).toHaveBeenCalledOnce();
      expect(now().beat?.revealed).toBe(true);
      // Then it stays as long as on the television.
      const rest =
        paceOf(created, 1) - OPENING_MS - DECISION_TIMING.startSpinAnimation;
      await wait(rest - 1);
      expect(done()).toBe(false);
      await wait(1);
      expect(done()).toBe(true);
      expect(revealStarter).toHaveBeenCalledOnce();
    });

    it("tells a throw when the television has, early or late", async () => {
      const late = play(dice);
      await wait(DICE_READ_MS + 2_000);
      expect(late.now().beat?.revealed).toBe(false);
      late.step.hear({ type: "shown", seq: 1 });
      expect(late.now().beat?.revealed).toBe(true);
      const early = play(dice);
      await wait(300);
      early.step.hear({ type: "shown", seq: 1 });
      expect(early.now().beat?.revealed).toBe(true);
      // Dice in still pictures tell at once: the pawn leaves no sooner for it.
      await wait(paceOf(dice, 1) - 301);
      expect(early.done()).toBe(false);
      await wait(1);
      expect(early.done()).toBe(true);
    });

    it("goes on without a television that says nothing, and waits only once", async () => {
      const { pace, step, now, revealStarter } = play(created);
      await wait(
        OPENING_MS + DECISION_TIMING.startSpinAnimation + WHEEL_SILENCE_MS - 1,
      );
      expect(revealStarter).not.toHaveBeenCalled();
      await wait(1);
      expect(revealStarter).toHaveBeenCalledOnce();
      void pace.presenter.animate(dice, context({ seq: 2 }));
      await wait(DICE_READ_MS);
      expect(now().beat?.revealed).toBe(true);
      // It speaks again: the next throw is its own to tell.
      step.hear({ type: "shown", seq: 2 });
      void pace.presenter.animate(dice, context({ seq: 3 }));
      await wait(DICE_READ_MS + SILENCE_MS - 1);
      expect(now().beat).toMatchObject({
        context: { seq: 3 },
        revealed: false,
      });
      await wait(1);
      expect(now().beat?.revealed).toBe(true);
    });

    it("does not wait again because somebody skips in front of a dark television", async () => {
      const { pace, step, now } = play(card);
      await wait(SILENCE_MS);
      expect(now().beat).toMatchObject({ event: card, revealed: true });
      step.tell({ type: "skip", seq: 1 });
      void pace.presenter.animate(dice, context({ seq: 2 }));
      await wait(DICE_READ_MS);
      expect(now().beat).toMatchObject({ event: dice, revealed: true });
    });

    it("goes on as soon as the television is gone", async () => {
      const { step, now } = play(dice);
      await wait(400);
      step.connect(null);
      expect(now().beat?.revealed).toBe(false);
      await wait(DICE_READ_MS - 400);
      expect(now().beat?.revealed).toBe(true);
      const late = play(dice);
      await wait(DICE_READ_MS + 1_000);
      late.step.connect(null);
      expect(late.now().beat?.revealed).toBe(true);
    });

    it("keeps a card for itself until it is on the television", async () => {
      const { step, now, done } = play(card);
      await wait(1_500);
      expect(now().beat).toBeNull();
      step.hear({ type: "shown", seq: 1 });
      expect(now().beat).toMatchObject({ event: card, revealed: true });
      await wait(paceOf(card, 1) - 1);
      expect(done()).toBe(false);
      await wait(1);
      expect(done()).toBe(true);
    });

    it("closes what somebody has read, and never what comes after it", async () => {
      const { pace, step, now, done } = play(card, { seq: 5 });
      step.hear({ type: "shown", seq: 5 });
      await wait(800);
      expect(done()).toBe(false);
      step.hear({ type: "skip", seq: 5 });
      await wait(0);
      expect(done()).toBe(true);
      expect(now().told).toEqual([card]);
      let next = false;
      void pace.presenter.animate(card, context({ seq: 6 })).then(() => {
        next = true;
      });
      step.hear({ type: "skip", seq: 5 });
      step.hear({ type: "shown", seq: 6 });
      await wait(3_000);
      expect(next).toBe(false);
    });

    it("lets the pawn fly to the Island after its news was skipped", async () => {
      const { step, left, done } = play(doubles);
      step.hear({ type: "shown", seq: 1 });
      await wait(1_000);
      // Not heard yet either: nothing splashes before the news is read.
      expect(left()).toBe(false);
      step.hear({ type: "skip", seq: 1 });
      await wait(0);
      expect(left()).toBe(true);
      await wait(DECISION_TIMING.islandAnimation - 1);
      expect(done()).toBe(false);
      await wait(1);
      expect(done()).toBe(true);
    });

    it("keeps one story from the news of three doubles to the Island", async () => {
      const { step, now, left, done } = play(doubles);
      await wait(1_500);
      expect(now().beat).toBeNull();
      expect(left()).toBe(false);
      step.hear({ type: "shown", seq: 1 });
      const id = now().beat?.id;
      await wait(paceOf(doubles, 1) - DECISION_TIMING.islandAnimation - 1);
      expect(left()).toBe(false);
      await wait(1);
      expect(left()).toBe(true);
      expect(now()).toMatchObject({ beat: { id, revealed: true }, told: [] });
      await wait(DECISION_TIMING.islandAnimation - 1);
      expect(done()).toBe(false);
      await wait(1);
      expect(done()).toBe(true);
      expect(now().told).toEqual([doubles]);
    });

    it("takes no time for the news of a television that is past it", async () => {
      const { step, now, done } = play(doubles);
      await wait(200);
      step.hear({ type: "shown", seq: 2 });
      await wait(0);
      expect(done()).toBe(true);
      expect(now().told).toEqual([doubles]);
      const { pace, step: ahead } = setup();
      ahead.hear({ type: "shown", seq: 2 });
      expect(pace.presenter.announce?.(doubles, context())).toBeNull();
    });

    it("does not let the pawn fly again when its news is skipped late", async () => {
      const { step, done } = play(doubles);
      step.hear({ type: "shown", seq: 1 });
      await wait(paceOf(doubles, 1) - 100);
      step.hear({ type: "skip", seq: 1 });
      await wait(99);
      expect(done()).toBe(false);
      await wait(1);
      expect(done()).toBe(true);
    });

    it("never cuts a throw or a walk short, whatever is skipped", async () => {
      const { step, done } = play(dice);
      step.hear({ type: "skip", seq: 1 });
      await wait(100);
      expect(done()).toBe(false);
      const walking = play(walk(0, 7));
      walking.step.hear({ type: "skip", seq: 1 });
      await wait(100);
      expect(walking.done()).toBe(false);
    });

    it("catches up with a television that is further on", async () => {
      const { pace, step, now, done } = play(walk(0, 7));
      step.hear({ type: "shown", seq: 3 });
      await wait(0);
      expect(done()).toBe(true);
      await pace.presenter.animate(dice, context({ seq: 2 }));
      expect(now().told).toEqual([walk(0, 7), dice]);
    });
  });
});
