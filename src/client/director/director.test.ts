import { afterEach, describe, expect, it, vi } from "vitest";
import {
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

async function setup() {
  vi.resetModules();
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      documentElement: { dataset: {} },
      hidden: false,
    }),
  );
  const { director } = await import("./director.js");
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
