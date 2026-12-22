import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  GameEvent,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { createGame, DEFAULT_GAME_CONFIG } from "../../shared/engine/index.js";
import type { AnimationContext } from "../director/director.js";
import { cuesFor } from "./cues.js";
import { GameSounds, type SoundOutput } from "./game-sounds.js";
import { AUDIO_TIMING, MIX } from "./mix.js";

const ME: Seat = 0;
const state: PublicState = {
  ...createGame(
    DEFAULT_GAME_CONFIG,
    [
      { playerId: "ada", name: "Ada", control: "human" },
      { playerId: "bea", name: "Bea", control: "human" },
      { playerId: "bot", name: "Bot", control: "bot" },
    ],
    7,
    { now: 0 },
  ).state,
  activeSeat: 1,
};
const context = (patch: Partial<AnimationContext> = {}): AnimationContext => ({
  previous: state,
  next: state,
  upcoming: [],
  playbackRate: 1,
  reducedMotion: false,
  ...patch,
});

const roll: GameEvent = {
  type: "DiceRolled",
  seat: 1,
  dice: [2, 5],
  isDouble: false,
  purpose: "move",
};
const walk = (patch: object = {}): GameEvent => ({
  type: "PlayerMoved",
  seat: ME,
  from: 0,
  steps: 7,
  position: 7,
  laps: 0,
  ...patch,
});
const buy = (seat: Seat): GameEvent =>
  ({
    type: "PropertyBought",
    seat,
    tile: 3,
    level: 0,
    amount: 60_000,
  }) as GameEvent;
const sell: GameEvent = {
  type: "PropertySold",
  seat: 1,
  tile: 3,
  amount: 60_000,
};
const rent = (owner: Seat): GameEvent => ({
  type: "RentPaid",
  seat: owner === 1 ? 2 : 1,
  owner,
  tile: 3,
  amount: 30_000,
});
const turn = (activeSeat: Seat): GameEvent => ({
  type: "TurnAdvanced",
  activeSeat,
  round: 1,
  roundSeatsRemaining: [],
});
const over = { type: "GameOver", winner: 1 } as unknown as GameEvent;

describe("the sound of an event", () => {
  const soundOf = (event: GameEvent, patch: Partial<AnimationContext> = {}) =>
    cuesFor(event, context(patch), [ME]).main?.sound;

  it("gives each chosen action its sound", () => {
    expect(soundOf(roll)).toBe("dice");
    expect(soundOf(buy(1))).toBe("buy");
    expect(soundOf(sell)).toBe("sell");
    expect(soundOf({ type: "SentToIsland", seat: 1, reason: "tile" })).toBe(
      "island",
    );
    expect(
      soundOf({
        type: "ChampionshipChanged",
        host: { tile: 3 },
      } as unknown as GameEvent),
    ).toBe("championship");
    expect(soundOf(over)).toBe("victory");
  });

  it("leaves the other events silent", () => {
    expect(soundOf({ type: "ChampionshipChanged", host: null })).toBe(
      undefined,
    );
    for (const event of [
      { type: "PropertyUpgraded", seat: ME, tile: 3, level: 1, amount: 1 },
      { type: "BoughtOut", seat: 1, previousOwner: ME, tile: 3, amount: 1 },
      {
        type: "MoneyTransferred",
        from: ME,
        to: null,
        amount: 1,
        reason: "Tax",
      },
      { type: "DecisionClosed" },
    ] as GameEvent[])
      expect(cuesFor(event, context(), [ME])).toEqual({ steps: [] });
  });

  it("plays money earned only for the player who earns it", () => {
    expect(soundOf(rent(ME))).toBe("rent");
    expect(soundOf(rent(1))).toBe(undefined);
    const salary = (seat: Seat) => ({
      event: { type: "SalaryPaid", seat, amount: 1, cash: 1 } as const,
      settle: () => {},
    });
    const crossing = { from: 30, steps: 5, position: 3, laps: 1 };
    const own = cuesFor(walk(crossing), context({ salary: salary(ME) }), [ME]);
    // Two hops of 300 ms reach Start.
    expect(own.main).toEqual({ sound: "salary", at: 600, own: true });
    expect(
      cuesFor(walk({ ...crossing, seat: 1 }), context({ salary: salary(1) }), [
        ME,
      ]).main,
    ).toBe(undefined);
  });

  it("rings when the turn comes back to this screen, not between its players", () => {
    expect(soundOf(turn(ME))).toBe("turn");
    expect(soundOf(turn(1))).toBe(undefined);
    expect(cuesFor(turn(ME), context(), [ME, 1]).main).toBe(undefined);
    // Seat 2 is held by a bot: nobody here has to look up.
    expect(cuesFor(turn(2), context(), [2]).main).toBe(undefined);
  });

  it("plays the plane on departure and not when the player rolls instead", () => {
    const closed: GameEvent = {
      type: "TravelOptionChanged",
      seat: ME,
      available: false,
    };
    const phase: GameEvent = { type: "TurnPhaseChanged", phase: "resolve" };
    expect(soundOf(closed, { upcoming: [phase, walk()] })).toBe("travel");
    expect(
      soundOf(closed, {
        upcoming: [{ ...roll, seat: ME } as GameEvent, walk()],
      }),
    ).toBe(undefined);
    expect(soundOf({ ...closed, available: true })).toBe(undefined);
  });

  it("knocks once per tile on a normal walk and thins out a long one", () => {
    const steps = (count: number) =>
      cuesFor(walk({ steps: count }), context(), [ME]).steps;
    expect(steps(7)).toHaveLength(7);
    expect(steps(-3)).toHaveLength(3);
    const long = steps(31);
    expect(long.length).toBeLessThanOrEqual(12);
    for (let index = 1; index < long.length; index++)
      expect(
        (long[index] ?? 0) - (long[index - 1] ?? 0),
      ).toBeGreaterThanOrEqual(AUDIO_TIMING.stepGap);
    expect(
      cuesFor(walk(), context({ reducedMotion: true }), [ME]).steps,
    ).toEqual([]);
  });

  it("stays silent while the view catches up", () => {
    for (const event of [roll, walk(), buy(ME), turn(ME), over])
      expect(cuesFor(event, context({ playbackRate: 2.5 }), [ME])).toEqual({
        steps: [],
      });
  });
});

describe("one main sound at a time", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(length = 1_000) {
    const log: string[] = [];
    const gains: number[] = [];
    const output: SoundOutput = {
      play: (sound, gain) => {
        log.push(`${Date.now() - start} ${sound}`);
        gains.push(gain);
        return length;
      },
      stop: (sound) => void log.push(`${Date.now() - start} stop ${sound}`),
      now: () => Date.now(),
      after: (delay, callback) => {
        const timer = setTimeout(callback, delay);
        return () => clearTimeout(timer);
      },
      random: () => 0.5,
    };
    const start = Date.now();
    const sounds = new GameSounds(output, () => [ME]);
    return { sounds, log, gains };
  }

  it("lets each action be heard, then hands over instead of piling up", () => {
    const { sounds, log } = setup();
    void sounds.animate(buy(1), context());
    void sounds.animate(sell, context());
    vi.advanceTimersByTime(3_000);
    expect(log).toEqual(["0 buy", "600 stop buy", "600 sell"]);
  });

  it("keeps only the latest of several sounds that would wait", () => {
    const { sounds, log } = setup();
    void sounds.animate(buy(1), context());
    void sounds.animate(sell, context());
    void sounds.animate(rent(ME), context());
    void sounds.animate(turn(ME), context());
    vi.advanceTimersByTime(3_000);
    expect(log).toEqual(["0 buy", "600 stop buy", "600 turn"]);
  });

  it("does not repeat the same action in quick succession", () => {
    const { sounds, log } = setup(300);
    for (let index = 0; index < 8; index++) {
      void sounds.animate(sell, context());
      vi.advanceTimersByTime(500);
    }
    expect(log).toEqual(["0 sell", "1500 sell", "3000 sell"]);
  });

  it("lets nothing interrupt the applause at the end", () => {
    const { sounds, log } = setup(5_000);
    void sounds.animate(buy(1), context());
    void sounds.animate(over, context());
    void sounds.animate(turn(ME), context());
    vi.advanceTimersByTime(2_000);
    void sounds.animate(rent(ME), context());
    vi.advanceTimersByTime(8_000);
    expect(log).toEqual(["0 buy", "600 stop buy", "600 victory"]);
  });

  it("keeps the pawn's knocks far below and silent under a main sound", () => {
    const { sounds, log, gains } = setup();
    void sounds.animate(walk({ steps: 3 }), context());
    vi.advanceTimersByTime(1_000);
    expect(log).toEqual(["300 step-1", "600 step-2", "900 step-3"]);
    expect(gains).toEqual([MIX.step, MIX.step, MIX.step]);
    log.length = 0;
    void sounds.animate(rent(ME), context());
    void sounds.animate(walk({ steps: 3 }), context());
    vi.advanceTimersByTime(3_000);
    expect(log).toEqual(["1000 rent"]);
  });

  it("gives way to the salary on the very step that reaches Start", () => {
    const { sounds, log } = setup();
    void sounds.animate(
      walk({ from: 30, steps: 3, position: 1, laps: 1 }),
      context({
        salary: {
          event: { type: "SalaryPaid", seat: ME, amount: 1, cash: 1 },
          settle: () => {},
        },
      }),
    );
    vi.advanceTimersByTime(3_000);
    expect(log).toEqual(["300 step-1", "600 salary"]);
  });

  it("plays other players' actions more quietly", () => {
    const { sounds, gains } = setup();
    void sounds.animate(buy(1), context());
    vi.advanceTimersByTime(5_000);
    void sounds.animate(buy(ME), context());
    expect(gains).toEqual([MIX.others, 1]);
  });

  it("drops everything pending when the view recovers", () => {
    const { sounds, log } = setup();
    void sounds.animate(buy(1), context());
    void sounds.animate(sell, context());
    void sounds.animate(walk(), context());
    vi.advanceTimersByTime(100);
    sounds.cancel();
    vi.advanceTimersByTime(10_000);
    expect(log).toEqual(["0 buy", "100 stop buy"]);
  });
});

describe("with the Director", () => {
  afterEach(() => vi.unstubAllGlobals());

  async function setup() {
    vi.resetModules();
    const document = Object.assign(new EventTarget(), {
      documentElement: { dataset: {} },
      hidden: false,
    });
    vi.stubGlobal("document", document);
    const { director } = await import("../director/director.js");
    const played: string[] = [];
    const sounds = new GameSounds(
      {
        play: (sound) => {
          played.push(sound);
          return 10;
        },
        stop: () => {},
        now: () => performance.now(),
        after: (delay, callback) => {
          const timer = setTimeout(callback, delay);
          return () => clearTimeout(timer);
        },
        random: () => 0.5,
      },
      () => [ME],
    );
    director.reset(state);
    return { director, sounds, played, document };
  }
  const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

  it("never makes the game wait for a sound", async () => {
    const { director, sounds, played } = await setup();
    director.registerPresenter(sounds);
    director.receive([turn(2), turn(ME)]);
    await settled();
    expect(director.getSnapshot().busy).toBe(false);
    expect(played).toEqual(["turn"]);
  });

  it("plays nothing for moves replayed late or recovered in one go", async () => {
    const { director, sounds, played, document } = await setup();
    director.registerPresenter(sounds);
    // The scene is still busy with an older move while three more arrive.
    let release = () => {};
    const busy = new Promise<void>((resolve) => {
      release = resolve;
    });
    let first = true;
    director.registerPresenter({
      animate: () => {
        const wait = first ? busy : Promise.resolve();
        first = false;
        return wait;
      },
      snap: () => {},
      cancel: () => {},
    });
    director.receive([{ type: "DecisionClosed" }]);
    director.receive([turn(ME)]);
    director.receive([turn(1)]);
    director.receive([{ type: "DecisionClosed" }]);
    release();
    await settled();
    expect(played).toEqual([]);
    document.hidden = true;
    director.receive([turn(ME)]);
    await settled();
    expect(director.getSnapshot().viewState?.activeSeat).toBe(ME);
    expect(played).toEqual([]);
  });
});
