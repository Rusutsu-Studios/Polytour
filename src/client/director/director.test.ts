import { afterEach, describe, expect, it, vi } from "vitest";
import {
  animationBudget,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
} from "../../shared/engine/index.js";
import type { SceneAnimator } from "./director.js";

const state: PublicState = createGame(
  DEFAULT_GAME_CONFIG,
  [
    { playerId: "ada", name: "Ada", control: "human" },
    { playerId: "bea", name: "Bea", control: "human" },
  ],
  7,
  { now: 0 },
).state;

async function load() {
  vi.resetModules();
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      documentElement: { dataset: {} },
      hidden: false,
    }),
  );
  return import("./director.js");
}
async function setup() {
  const { director } = await load();
  director.reset(state);
  return director;
}
const presenter = (patch: Partial<SceneAnimator>): SceneAnimator => ({
  animate: () => Promise.resolve(),
  snap: () => {},
  cancel: () => {},
  ...patch,
});
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(() => vi.unstubAllGlobals());

describe("who plays first", () => {
  const created: GameEvent = { type: "GameCreated", state };
  const hidden = (director: Awaited<ReturnType<typeof setup>>) =>
    director.getSnapshot().starterHidden;

  async function opening() {
    const director = await setup();
    let close = () => {};
    director.registerPresenter(
      presenter({
        animate: () =>
          new Promise((resolve) => {
            close = resolve;
          }),
        cancel: () => close(),
      }),
    );
    expect(hidden(director)).toBe(false);
    director.receive([created]);
    await settled();
    expect(hidden(director)).toBe(true);
    return { director, close: () => close() };
  }

  it("stays hidden until the wheel stops", async () => {
    const { director } = await opening();
    director.revealStarter();
    expect(hidden(director)).toBe(false);
    expect(director.getSnapshot().busy).toBe(true);
  });

  it("shows once the opening ends, even without a wheel", async () => {
    const { director, close } = await opening();
    close();
    await settled();
    expect(hidden(director)).toBe(false);
  });

  it("shows at once for a view that catches up or starts again", async () => {
    const late = await opening();
    late.director.recoverToServer();
    expect(hidden(late.director)).toBe(false);
    const again = await opening();
    again.director.reset(state);
    expect(hidden(again.director)).toBe(false);
  });
});

describe("a moment read before its event", () => {
  const island: GameEvent = {
    type: "SentToIsland",
    seat: state.activeSeat,
    reason: "triple-double",
  };

  async function announced() {
    const director = await setup();
    const log: string[] = [];
    let close = () => {};
    director.register(
      presenter({
        animate: async (event) => void log.push(`scene ${event.type}`),
      }),
    );
    director.registerPresenter(
      presenter({
        announce: (event) =>
          event.type === "SentToIsland"
            ? new Promise((resolve) => {
                log.push("notice");
                close = resolve;
              })
            : null,
        cancel: () => close(),
      }),
    );
    return { director, log, close: () => close() };
  }

  it("holds the pawn until the notice closes", async () => {
    const { director, log, close } = await announced();
    director.receive([{ type: "DecisionClosed" }, island]);
    await settled();
    expect(log).toEqual(["scene DecisionClosed", "notice"]);
    const pawn = () =>
      director
        .getSnapshot()
        .viewState?.players.find(({ seat }) => seat === state.activeSeat);
    expect(pawn()?.onIsland).toBe(false);
    close();
    await settled();
    expect(log).toEqual([
      "scene DecisionClosed",
      "notice",
      "scene SentToIsland",
    ]);
    expect(pawn()?.onIsland).toBe(true);
    expect(director.getSnapshot().busy).toBe(false);
  });

  it("is dropped with its animation when the view recovers", async () => {
    const { director, log } = await announced();
    director.receive([island]);
    await settled();
    director.recoverToServer();
    await settled();
    expect(log).toEqual(["notice"]);
    expect(director.getSnapshot().busy).toBe(false);
  });
});

describe("events that play nothing", () => {
  const other =
    state.players.find((player) => player.seat !== state.activeSeat)?.seat ?? 0;
  const turnPasses: GameEvent[] = [
    { type: "DecisionClosed" },
    { type: "TurnPhaseChanged", phase: "resolve" },
    {
      type: "TurnAdvanced",
      activeSeat: other,
      round: 1,
      roundSeatsRemaining: [other],
    },
    {
      type: "DecisionOpened",
      pending: { kind: "roll", seat: other, deadline: 10_000 },
    },
  ];

  it("are only those that take no time on the board", async () => {
    const { SILENT_EVENTS } = await load();
    expect(turnPasses.map(({ type }) => type).sort()).toEqual(
      [...SILENT_EVENTS].sort(),
    );
    for (const event of turnPasses) expect(animationBudget([event])).toBe(0);
  });

  it("are over at once, and everybody hears of each one in its order", async () => {
    const director = await setup();
    const scene: string[] = [];
    const page: string[] = [];
    director.register(
      presenter({ animate: async ({ type }) => void scene.push(type) }),
    );
    director.registerPresenter(
      presenter({ animate: async ({ type }) => void page.push(type) }),
    );
    director.receive(turnPasses);
    // Not one moment later: the page would draw the match in between.
    const { viewState, serverState, busy } = director.getSnapshot();
    expect(viewState).toEqual(serverState);
    expect(viewState?.activeSeat).toBe(other);
    expect(busy).toBe(false);
    expect(scene).toEqual(turnPasses.map(({ type }) => type));
    expect(page).toEqual(scene);
  });

  it("still wait for the animation before them", async () => {
    const director = await setup();
    let land = () => {};
    director.register(
      presenter({
        animate: ({ type }) =>
          type === "MoneyTransferred"
            ? new Promise((resolve) => {
                land = resolve;
              })
            : Promise.resolve(),
      }),
    );
    director.receive([
      {
        type: "MoneyTransferred",
        from: state.activeSeat,
        to: null,
        amount: 1,
        reason: "Tax",
      },
      ...turnPasses,
    ]);
    await settled();
    expect(director.getSnapshot().viewState?.activeSeat).toBe(state.activeSeat);
    expect(director.getSnapshot().busy).toBe(true);
    land();
    await settled();
    expect(director.getSnapshot().viewState?.activeSeat).toBe(other);
    expect(director.getSnapshot().busy).toBe(false);
  });

  it("report a fault instead of hiding it, and the match goes on", async () => {
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    const director = await setup();
    const fault = new Error("no dice to pass");
    director.register(
      presenter({
        animate: async ({ type }) => {
          if (type === "TurnAdvanced") throw fault;
        },
      }),
    );
    director.receive(turnPasses);
    await settled();
    expect(report).toHaveBeenCalledExactlyOnceWith(fault);
    expect(director.getSnapshot().busy).toBe(false);
  });
});

describe("a pause while something plays", () => {
  const seat = state.activeSeat;
  const other = state.players.find((player) => player.seat !== seat)?.seat ?? 0;
  const roll: GameEvent = {
    type: "DiceRolled",
    seat,
    dice: [2, 5],
    isDouble: false,
    purpose: "escape",
  };
  /** On the island, a failed roll hands the turn over at once. */
  const failed: GameEvent[] = [
    { type: "DecisionClosed" },
    roll,
    { type: "IslandEscapeFailed", seat, islandTurns: 1 },
    {
      type: "TurnAdvanced",
      activeSeat: other,
      round: 1,
      roundSeatsRemaining: [other],
    },
  ];
  const paused: GameEvent = {
    type: "PauseChanged",
    pause: { kind: "paused", requestedBy: seat, startedAt: 10 },
    pauseCooldownUntil: 0,
  };
  const resumed: GameEvent = {
    type: "GameResumed",
    seat,
    pending: null,
    matchDeadline: null,
  };

  async function rolling() {
    const director = await setup();
    const log: string[] = [];
    let land = () => {};
    director.register(
      presenter({
        animate: (event) => {
          log.push(event.type);
          return event.type === "DiceRolled"
            ? new Promise((resolve) => {
                land = resolve;
              })
            : Promise.resolve();
        },
        cancel: () => land(),
      }),
    );
    director.receive(failed);
    await settled();
    expect(log).toEqual(["DecisionClosed", "DiceRolled"]);
    log.length = 0;
    return { director, log, land: () => land() };
  }
  const turn = (director: Awaited<ReturnType<typeof setup>>) =>
    director.getSnapshot().viewState?.activeSeat;

  it("keeps the roll and all that follows for the end of the pause", async () => {
    const { director, log, land } = await rolling();
    director.receive([paused]);
    await settled();
    // The server already plays the next turn; the table still waits for the dice.
    expect(director.getSnapshot().serverState?.activeSeat).toBe(other);
    expect(turn(director)).toBe(seat);
    expect(director.getSnapshot().busy).toBe(true);
    expect(log).toEqual([]);

    director.receive([resumed]);
    await settled();
    expect(log).toEqual(["DiceRolled"]);
    land();
    await settled();
    expect(log).toEqual([
      "DiceRolled",
      "IslandEscapeFailed",
      "TurnAdvanced",
      "PauseChanged",
      "GameResumed",
    ]);
    const { viewState, serverState, busy } = director.getSnapshot();
    expect(viewState).toEqual(serverState);
    expect(busy).toBe(false);
  });

  it("does not lose it when the page is hidden during the pause", async () => {
    const { director, log } = await rolling();
    director.receive([paused]);
    await settled();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(turn(director)).toBe(seat);
    director.receive([resumed]);
    await settled();
    expect(log).toEqual(["DiceRolled"]);
  });

  it("pays a salary once when the walk starts again", async () => {
    const director = await setup();
    let settle: (() => void) | undefined;
    let arrive = () => {};
    director.register(
      presenter({
        animate: (event, context) => {
          if (event.type !== "PlayerMoved") return Promise.resolve();
          settle = context.salary?.settle;
          settle?.();
          return new Promise((resolve) => {
            arrive = resolve;
          });
        },
        cancel: () => arrive(),
      }),
    );
    const cash = () =>
      director.getSnapshot().viewState?.players.find((one) => one.seat === seat)
        ?.cash ?? 0;
    const before = cash();
    director.receive([
      { type: "PlayerMoved", seat, from: 30, position: 2, laps: 1 },
      { type: "SalaryPaid", seat, amount: 400_000, cash: before + 400_000 },
    ]);
    await settled();
    expect(cash()).toBe(before + 400_000);
    director.receive([paused]);
    await settled();
    expect(cash()).toBe(before);
    director.receive([resumed]);
    await settled();
    expect(cash()).toBe(before + 400_000);
    arrive();
    await settled();
    expect(cash()).toBe(before + 400_000);
    expect(director.getSnapshot().viewState).toEqual(
      director.getSnapshot().serverState,
    );
  });

  it("leaves the salary of a walk stopped before Start to its replay", async () => {
    const director = await setup();
    let arrive = () => {};
    const paid: boolean[] = [];
    director.register(
      presenter({
        // Like the board: the pawn stops, then the end of the walk still pays.
        animate: async (event, context) => {
          if (event.type !== "PlayerMoved") return;
          await new Promise<void>((resolve) => {
            arrive = resolve;
          });
          paid.push(context.salary?.settle() ?? false);
        },
        cancel: () => arrive(),
      }),
    );
    const cash = () =>
      director.getSnapshot().viewState?.players.find((one) => one.seat === seat)
        ?.cash ?? 0;
    const before = cash();
    director.receive([
      { type: "PlayerMoved", seat, from: 30, position: 2, laps: 1 },
      { type: "SalaryPaid", seat, amount: 400_000, cash: before + 400_000 },
    ]);
    await settled();
    for (let pause = 0; pause < 3; pause++) {
      director.receive([paused]);
      await settled();
      expect(cash()).toBe(before);
      director.receive([resumed]);
      await settled();
      expect(cash()).toBe(before);
    }
    expect(paid).toEqual([false, false, false]);
    arrive();
    await settled();
    expect(paid.at(-1)).toBe(true);
    expect(cash()).toBe(before + 400_000);
    expect(director.getSnapshot().viewState).toEqual(
      director.getSnapshot().serverState,
    );
  });

  it("still shows a pause at once when nothing plays", async () => {
    const director = await setup();
    director.receive([paused]);
    expect(director.getSnapshot().viewState?.pause?.kind).toBe("paused");
    expect(director.getSnapshot().busy).toBe(false);
    director.receive([resumed]);
    await settled();
    expect(director.getSnapshot().viewState?.pause).toBeNull();
  });
});

describe("what is on screen, for the phones in front of a television", () => {
  const dice: GameEvent = {
    type: "DiceRolled",
    seat: state.activeSeat,
    dice: [1, 2],
    isDouble: false,
    purpose: "move",
  };
  const closed: GameEvent = { type: "DecisionClosed" };

  it("tells each event by its number, when it is shown or when it ends", async () => {
    const director = await setup();
    director.reset(state, 40);
    const told: [string | undefined, number][] = [];
    director.onReveal((event, seq) => told.push([event?.type, seq]));
    let show = () => {};
    let end = () => {};
    director.registerPresenter(
      presenter({
        animate: (event, context) =>
          event.type === "DiceRolled"
            ? new Promise((resolve) => {
                expect(context.seq).toBe(41);
                show = context.reveal;
                end = resolve;
              })
            : Promise.resolve(),
      }),
    );
    director.receive([dice, closed]);
    await settled();
    expect(told).toEqual([]);
    show();
    expect(told).toEqual([["DiceRolled", 41]]);
    end();
    await settled();
    expect(told).toEqual([
      ["DiceRolled", 41],
      ["DecisionClosed", 42],
    ]);
  });

  it("tells that everything is shown when the view jumps to the end", async () => {
    const director = await setup();
    director.reset(state, 7);
    const told: [string | undefined, number][] = [];
    director.onReveal((event, seq) => told.push([event?.type, seq]));
    let show = () => {};
    director.registerPresenter(
      presenter({
        animate: (_event, context) =>
          new Promise(() => {
            show = context.reveal;
          }),
      }),
    );
    director.receive([dice, closed]);
    await settled();
    director.recoverToServer();
    // A throw that was cut short has nothing more to say.
    show();
    expect(told).toEqual([[undefined, 9]]);
  });
});
