import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DECISION_TIMING } from "../../shared/board/index.js";
import type {
  GameEvent,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { createGame, DEFAULT_GAME_CONFIG } from "../../shared/engine/index.js";
import type { AnimationContext } from "../director/director.js";
import type { SoundId } from "./catalogue.js";
import { cuesFor } from "./cues.js";
import { GameSounds, type SoundOutput } from "./game-sounds.js";
import { MIX } from "./mix.js";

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
  seq: 1,
  reveal: () => {},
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
const buyout = (seat: Seat): GameEvent => ({
  type: "BoughtOut",
  seat,
  previousOwner: 2,
  tile: 3,
  amount: 120_000,
});
const upgrade = (seat: Seat): GameEvent => ({
  type: "PropertyUpgraded",
  seat,
  tile: 3,
  level: 2,
  amount: 60_000,
  free: false,
});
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
/** A paid World Tour flight from space 24 that passes Start. */
const flight = (seat: Seat, steps = 28) => {
  const salary = { type: "SalaryPaid", seat, amount: 1, cash: 1 } as const;
  const move = walk({ seat, from: 24, steps, position: (24 + steps) % 32 });
  return {
    leave: {
      type: "TravelOptionChanged",
      seat,
      available: false,
    } as GameEvent,
    move,
    salary,
    leaving: { upcoming: [move, salary] },
    crossing: { salary: { event: salary, settle: () => true } },
  };
};

describe("the sound of an event", () => {
  const soundOf = (event: GameEvent, patch: Partial<AnimationContext> = {}) =>
    cuesFor(event, context(patch), [ME]).main?.sound;

  it("gives each chosen action its sound", () => {
    expect(soundOf(roll)).toBe("dice");
    expect(soundOf(buy(1))).toBe("buy");
    expect(soundOf(buyout(1))).toBe("buy");
    expect(soundOf(upgrade(1))).toBe("build");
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
      { type: "PropertyDowngraded", tile: 3, level: 1 },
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
      settle: () => true,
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

  it("knocks once per tile, as fast as the pawn hops", () => {
    const steps = (count: number) =>
      cuesFor(walk({ steps: count }), context(), [ME]).steps;
    expect(steps(7)).toHaveLength(7);
    expect(steps(-3)).toHaveLength(3);
    // Across the board the pawn hurries, and so does its sound.
    const long = steps(31);
    expect(long).toHaveLength(31);
    expect(long.at(-1)).toBeCloseTo(DECISION_TIMING.walkAnimation);
    expect(long[1] - long[0]).toBeCloseTo(DECISION_TIMING.walkAnimation / 31);
    // The pawn that stands on each space in turn is heard at the same moments.
    expect(cuesFor(walk(), context({ reducedMotion: true }), [ME])).toEqual(
      cuesFor(walk(), context(), [ME]),
    );
  });

  it("stays silent while the view catches up", () => {
    for (const event of [roll, walk(), buy(ME), turn(ME), over])
      expect(cuesFor(event, context({ playbackRate: 2.5 }), [ME])).toEqual({
        steps: [],
      });
  });

  it("still plays the plane of a World Tour, whoever flies", () => {
    const late = (seat: Seat) => {
      const { leave, leaving } = flight(seat);
      return cuesFor(leave, context({ ...leaving, playbackRate: 2.5 }), [ME]);
    };
    expect(late(ME).main).toMatchObject({ sound: "travel", own: true });
    expect(late(1).main).toMatchObject({ sound: "travel", own: false });
  });
});

describe("one main sound at a time", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(length: number | ((sound: SoundId) => number) = 1_000) {
    const log: string[] = [];
    const gains: number[] = [];
    const output: SoundOutput = {
      play: (sound, gain) => {
        const lasts = typeof length === "number" ? length : length(sound);
        if (lasts === 0) return 0;
        log.push(`${Date.now() - start} ${sound}`);
        gains.push(gain);
        return lasts;
      },
      stop: (sound) => void log.push(`${Date.now() - start} stop ${sound}`),
      now: () => Date.now(),
      heard: () => Date.now(),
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

  it("plays the till, then the hammer, for a buyout followed by a build", () => {
    const { sounds, log, gains } = setup();
    void sounds.animate(buyout(ME), context());
    vi.advanceTimersByTime(2_500);
    void sounds.animate(upgrade(ME), context());
    vi.advanceTimersByTime(3_000);
    void sounds.animate(upgrade(1), context());
    expect(log).toEqual(["0 buy", "2500 build", "5500 build"]);
    expect(gains).toEqual([MIX.effect, MIX.effect, MIX.effect * MIX.others]);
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

  it("follows every hop of a pawn that hurries across the board", () => {
    const { sounds, log } = setup();
    void sounds.animate(walk({ steps: 31 }), context());
    vi.advanceTimersByTime(DECISION_TIMING.walkAnimation);
    expect(log).toHaveLength(31);
  });

  it("leaves out a knock that a busy page lets fall on the next one", () => {
    let held: (() => void)[] | null = [];
    const played: number[] = [];
    const sounds = new GameSounds(
      {
        play: () => played.push(Date.now()),
        stop: () => {},
        now: () => Date.now(),
        heard: () => Date.now(),
        after: (_, callback) => {
          held?.push(callback);
          return () => {};
        },
        random: () => 0.5,
      },
      () => [ME],
    );
    void sounds.animate(walk({ steps: 3 }), context());
    // Two of them are late and come at once; the third is on time.
    const [first, second, third] = held;
    held = null;
    first?.();
    second?.();
    expect(played).toHaveLength(1);
    vi.advanceTimersByTime(300);
    third?.();
    expect(played).toHaveLength(2);
  });

  it("leaves out the knocks of a walk while the sound of the computer hangs", () => {
    // It plays all it was given at once when it comes back.
    let hanging = false;
    let heard = 0;
    const played: number[] = [];
    const sounds = new GameSounds(
      {
        play: () => played.push(Date.now()),
        stop: () => {},
        now: () => Date.now(),
        heard: () => heard,
        after: (delay, callback) => {
          const timer = setTimeout(callback, delay);
          return () => clearTimeout(timer);
        },
        random: () => 0.5,
      },
      () => [ME],
    );
    const clock = setInterval(() => {
      if (!hanging) heard += 10;
    }, 10);
    void sounds.animate(walk({ steps: 9 }), context());
    vi.advanceTimersByTime(700);
    const before = played.length;
    expect(before).toBeGreaterThan(0);
    hanging = true;
    vi.advanceTimersByTime(1_000);
    expect(played.length).toBeLessThanOrEqual(before + 1);
    hanging = false;
    vi.advanceTimersByTime(3_000);
    expect(played.length).toBeGreaterThan(before + 1);
    clearInterval(clock);
  });

  it("gives way to the salary on the very step that reaches Start", () => {
    const { sounds, log } = setup();
    void sounds.animate(
      walk({ from: 30, steps: 3, position: 1, laps: 1 }),
      context({
        salary: {
          event: { type: "SalaryPaid", seat: ME, amount: 1, cash: 1 },
          settle: () => true,
        },
      }),
    );
    vi.advanceTimersByTime(3_000);
    expect(log).toEqual(["300 step-1", "600 salary"]);
  });

  describe("a World Tour departure", () => {
    const PLANE = 3_100;
    const plane = (sound: SoundId) => (sound === "travel" ? PLANE : 1_000);
    const fly = (sounds: GameSounds, seat: Seat) => {
      const { leave, move, leaving, crossing } = flight(seat);
      void sounds.animate(leave, context(leaving));
      void sounds.animate(move, context(crossing));
    };
    const main = (log: string[]) => log.filter((line) => !/step/.test(line));

    it("is heard to its end by the traveller, then the salary plays", () => {
      const { sounds, log } = setup(plane);
      fly(sounds, ME);
      vi.advanceTimersByTime(8_000);
      // 28 hops in 3.6 s: the pawn reaches Start after about a second.
      expect(main(log)).toEqual(["0 travel", `${PLANE} salary`]);
    });

    it("lets nothing but the salary wait that long for its end", () => {
      const { sounds, log } = setup(plane);
      fly(sounds, ME);
      vi.advanceTimersByTime(1_000);
      void sounds.animate(buy(1), context());
      vi.advanceTimersByTime(8_000);
      expect(main(log)).toEqual(["0 travel", `${PLANE} salary`]);
    });

    it("leaves out a salary that would come long after its moment", () => {
      const { sounds, log } = setup(plane);
      const { leave, salary, crossing } = flight(ME);
      // One hop away from Start: it is paid long before the plane has passed.
      const move = walk({ seat: ME, from: 31, steps: 4, position: 3 });
      void sounds.animate(leave, context({ upcoming: [move, salary] }));
      void sounds.animate(move, context(crossing));
      vi.advanceTimersByTime(8_000);
      expect(main(log)).toEqual(["0 travel"]);
    });

    it("keeps its place when an earlier sound is still being heard", () => {
      const { sounds, log } = setup(plane);
      void sounds.animate(turn(ME), context());
      vi.advanceTimersByTime(100);
      fly(sounds, ME);
      vi.advanceTimersByTime(8_000);
      expect(main(log)).toEqual(["0 turn", "600 stop turn", "600 travel"]);
    });

    it("is heard to its end when somebody else flies, only more quietly", () => {
      const { sounds, log, gains } = setup(plane);
      fly(sounds, 1);
      vi.advanceTimersByTime(1_000);
      void sounds.animate(buy(1), context());
      vi.advanceTimersByTime(1_000);
      // Close enough to the end of the plane to wait for it.
      void sounds.animate(turn(ME), context());
      vi.advanceTimersByTime(8_000);
      expect(main(log)).toEqual(["0 travel", `${PLANE} turn`]);
      expect(gains[0]).toBe(MIX.others);
    });

    it("starts a little late when its file has only just been requested", () => {
      let loaded = 350;
      const { sounds, log } = setup((sound) =>
        Date.now() - began < loaded ? 0 : plane(sound),
      );
      const began = Date.now();
      fly(sounds, ME);
      vi.advanceTimersByTime(8_000);
      expect(main(log)).toEqual(["400 travel", "3500 salary"]);

      // Past the walk it would announce, the plane is given up.
      loaded = 9_500;
      log.length = 0;
      fly(sounds, ME);
      vi.advanceTimersByTime(8_000);
      expect(main(log)).toEqual([]);
    });
  });

  it("plays other players' actions more quietly", () => {
    const { sounds, gains } = setup();
    void sounds.animate(buy(1), context());
    vi.advanceTimersByTime(5_000);
    void sounds.animate(buy(ME), context());
    expect(gains).toEqual([MIX.others, 1]);
  });

  describe("on a phone, once the television has shown more", () => {
    it("stops the knocks of a walk that is over there", () => {
      const { sounds, log } = setup();
      void sounds.animate(walk(), context({ seq: 4 }));
      vi.advanceTimersByTime(700);
      const knocks = log.length;
      expect(knocks).toBeGreaterThan(0);
      sounds.pass(6);
      vi.advanceTimersByTime(8_000);
      expect(log).toHaveLength(knocks);
    });

    it("leaves out what it passes at once, then plays on", () => {
      const { sounds, log } = setup();
      sounds.pass(6);
      void sounds.animate(buy(1), context({ seq: 4 }));
      void sounds.animate(walk(), context({ seq: 5 }));
      vi.advanceTimersByTime(8_000);
      expect(log).toEqual([]);
      void sounds.animate(buy(ME), context({ seq: 6 }));
      expect(log.map((line) => line.split(" ")[1])).toEqual(["buy"]);
    });

    it("lets a sound that is being heard end", () => {
      const { sounds, log } = setup();
      void sounds.animate(buy(ME), context({ seq: 4 }));
      vi.advanceTimersByTime(100);
      sounds.pass(6);
      vi.advanceTimersByTime(8_000);
      expect(log).toEqual(["0 buy"]);
    });

    it("keeps the sounds of the event it has just shown", () => {
      const { sounds, log } = setup();
      void sounds.animate(walk(), context({ seq: 4 }));
      sounds.pass(4);
      vi.advanceTimersByTime(8_000);
      expect(log.length).toBeGreaterThan(3);
    });

    it("lets the dice land with those of the television, whatever its own graphics", () => {
      const { sounds, log } = setup();
      sounds.pass(3);
      void sounds.animate(roll, context({ seq: 4, reducedMotion: true }));
      vi.advanceTimersByTime(1_340);
      sounds.pass(4);
      vi.advanceTimersByTime(2_000);
      expect(log).toEqual(["720 dice"]);
    });

    it.each([
      ["after", 40],
      ["before", -40],
    ])(
      "hears still dice as soon as they lie there: word %s its own throw",
      (_, delay) => {
        const { sounds, log } = setup();
        sounds.pass(3);
        if (delay < 0) sounds.pass(4);
        void sounds.animate(roll, context({ seq: 4 }));
        vi.advanceTimersByTime(Math.max(0, delay));
        if (delay > 0) sounds.pass(4);
        vi.advanceTimersByTime(4_000);
        expect(log).toEqual([`${Math.max(0, delay)} dice`]);
      },
    );

    it("keeps the time of its own board without a television", () => {
      const { sounds, log } = setup();
      sounds.pass(null);
      void sounds.animate(roll, context({ reducedMotion: true }));
      expect(log).toEqual(["0 dice"]);
    });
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
        heard: () => performance.now(),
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

  it("plays a flight paid for here while an older move still runs", async () => {
    const { director, sounds, played } = await setup();
    director.registerPresenter(sounds);
    const rates: number[] = [];
    // The payment of the flight is on its way when two more actions arrive.
    let release = () => {};
    director.registerPresenter({
      animate: (event, { playbackRate }) => {
        if (event.type === "TravelOptionChanged") rates.push(playbackRate);
        return event.type === "MoneyTransferred"
          ? new Promise<void>((resolve) => {
              release = resolve;
            })
          : Promise.resolve();
      },
      snap: () => {},
      cancel: () => {},
    });
    const { leave, move } = flight(ME);
    director.receive([
      {
        type: "MoneyTransferred",
        from: ME,
        to: null,
        amount: 1,
        reason: "World Tour",
      },
      leave,
      move,
    ]);
    director.receive([{ type: "DecisionClosed" }]);
    director.receive([{ type: "DecisionClosed" }]);
    release();
    await settled();
    expect(rates[0]).toBeGreaterThan(1);
    expect(played).toEqual(["travel"]);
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
    director.receive([
      {
        type: "MoneyTransferred",
        from: ME,
        to: null,
        amount: 1,
        reason: "Tax",
      },
    ]);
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
