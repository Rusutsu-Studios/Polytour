import { describe, expect, it } from "vitest";
import { DECISION_TIMING, PAUSE_TIMING } from "../board/index.js";
import type {
  Action,
  EngineContext,
  GameState,
  Seat,
  SeatInfo,
} from "./index.js";
import {
  applyAction,
  applyEvent,
  applyTimeout,
  botDecisionAt,
  createGame,
  DEFAULT_GAME_CONFIG,
  expirePauseVote,
  legalActions,
  pauseUnattended,
  resumeUnattended,
  toPublic,
} from "./index.js";

function game(humans = 4): GameState {
  const seats: SeatInfo[] = [0, 1, 2, 3].map((seat) => ({
    playerId: `player-${seat}`,
    name: `Player ${seat}`,
    control: seat < humans ? "human" : "bot",
  }));
  return createGame(
    { ...DEFAULT_GAME_CONFIG, decisionSeconds: 60, festivalCount: 0 },
    seats,
    7,
    { now: 0 },
  ).state;
}
function act(
  state: GameState,
  seat: Seat,
  action: Action,
  now: number,
  context: Partial<EngineContext> = {},
) {
  const result = applyAction(state, seat, action, { ...context, now });
  if (!result.ok) throw new Error(result.error.message);
  expect(result.events.reduce(applyEvent, toPublic(state))).toEqual(
    toPublic(result.state),
  );
  return result;
}
function rejects(
  state: GameState,
  seat: Seat,
  action: Action,
  now: number,
  code = "illegal-action",
) {
  expect(applyAction(state, seat, action, { now })).toMatchObject({
    ok: false,
    error: { code },
  });
}

describe("authoritative pause", () => {
  it("freezes solo decisions, bots and match expiry, then restores remaining time on resume", () => {
    const initial = game(1);
    const before = JSON.stringify(initial);
    Object.freeze(initial);
    const paused = act(initial, 0, { type: "RequestPause" }, 1_000).state;
    expect(JSON.stringify(initial)).toBe(before);
    expect(paused.pause).toEqual({
      kind: "paused",
      requestedBy: 0,
      startedAt: 1_000,
    });
    expect(paused.pauseCooldownUntil).toBe(0);
    expect(paused.pending).toEqual(initial.pending);
    expect(paused.rngState).toBe(initial.rngState);
    expect(paused.resolutionQueue).toBe(initial.resolutionQueue);
    for (const player of paused.players)
      expect(legalActions(paused, player.seat)).toEqual([]);
    expect(botDecisionAt(paused)).toBeNull();
    rejects(
      paused,
      paused.activeSeat,
      { type: "Roll" },
      8_000_000,
      "game-paused",
    );
    expect(applyTimeout(paused, { now: 8_000_000 })).toEqual({
      state: paused,
      events: [],
    });
    const resumed = act(paused, 0, { type: "ResumeGame" }, 8_000_000).state;
    const duration = 8_000_000 - 1_000;
    // The opening wheel had turned for a second: it turns again from the start.
    const replay = 1_000;
    expect(resumed.pause).toBeNull();
    expect(resumed.pending?.deadline).toBe(
      (initial.pending?.deadline ?? 0) + duration + replay,
    );
    expect(resumed.matchDeadline).toBe((initial.matchDeadline ?? 0) + duration);
    expect(botDecisionAt(resumed)).toBe(
      (botDecisionAt(initial) ?? 0) + duration + replay,
    );
    expect(applyTimeout(resumed, { now: 8_000_000 }).events).toEqual([]);
    expect(
      act(resumed, 0, { type: "RequestPause" }, 8_000_001).state.pause?.kind,
    ).toBe("paused");
  });

  it("gives back the time of what a pause cut short", () => {
    const start = game(4);
    const { pending } = start;
    if (!pending) throw new Error("Expected a decision");
    const opens = pending.deadline - 60_000;
    const pauseAt = (state: GameState, startedAt: number) => {
      const pause = {
        kind: "paused" as const,
        requestedBy: 0 as const,
        startedAt,
      };
      return act(
        { ...state, pause },
        0,
        { type: "ResumeGame" },
        startedAt + 5_000,
      ).state;
    };
    const given = (state: GameState, startedAt: number) =>
      (pauseAt(state, startedAt).pending?.deadline ?? 0) -
      (state.pending?.deadline ?? 0) -
      5_000;
    // The opening wheel still turns: the screen plays it again.
    expect(opens).toBe(DECISION_TIMING.startAnimation);
    expect(given(start, 1_000)).toBe(1_000);
    expect(given(start, opens - 1)).toBe(opens - 1);
    // The choice is on screen: every remaining second is kept, and no more.
    expect(given(start, opens)).toBe(0);
    // Never more than the longest event, even without a known beginning.
    const longer = {
      ...start,
      pending: { ...pending, deadline: pending.deadline + 20_000 },
    };
    expect(given(longer, 15_000)).toBe(DECISION_TIMING.cardAnimation);
    const { presentedSince: _, ...older } = longer;
    expect(given(older, 9_000)).toBe(DECISION_TIMING.cardAnimation);
    // A second pause counts from the resume, not from the first beginning.
    const resumed = pauseAt(start, 1_000);
    expect(given(resumed, 6_300)).toBe(300);

    // A bot waits for the replay too: it plays behind the screen otherwise.
    const played = {
      ...start,
      players: start.players.map((player) =>
        player.seat === pending.seat
          ? { ...player, control: "bot" as const }
          : player,
      ),
    };
    expect(botDecisionAt(pauseAt(played, 1_000))).toBe(
      (botDecisionAt(played) ?? 0) + 6_000,
    );
  });

  it("allows off-turn requests and votes, and needs every human's approval", () => {
    const initial = game();
    const requester = initial.players.find(
      (player) => player.seat !== initial.activeSeat,
    )?.seat;
    if (requester === undefined) throw new Error("Expected another player");
    let state = act(initial, requester, { type: "RequestPause" }, 1_000).state;
    expect(state.pause).toEqual({
      kind: "vote",
      requestedBy: requester,
      requiredSeats: [0, 1, 2, 3],
      acceptedSeats: [requester],
      deadline: 1_000 + PAUSE_TIMING.vote,
    });
    expect(state.pauseCooldownUntil).toBe(1_000 + PAUSE_TIMING.cooldown);
    expect(legalActions(state, state.activeSeat)).toEqual(
      legalActions(initial, initial.activeSeat),
    );
    rejects(state, requester, { type: "ResumeGame" }, 1_100);
    const voters = initial.players.filter(
      (player) => player.seat !== requester,
    );
    for (const [index, player] of voters.entries()) {
      state = act(
        state,
        player.seat,
        { type: "VotePause", accept: true },
        2_000 + index,
      ).state;
      expect(state.pause?.kind).toBe(
        index === voters.length - 1 ? "paused" : "vote",
      );
    }
    expect(state.pause).toEqual({
      kind: "paused",
      requestedBy: requester,
      startedAt: 2_002,
    });
    expect(
      act(state, voters[0].seat, { type: "ResumeGame" }, 3_000).state.pause,
    ).toBeNull();
  });

  it("cancels at the first decline and shares the cooldown across requesters", () => {
    const requested = act(game(2), 0, { type: "RequestPause" }, 1_000).state;
    const declined = act(
      requested,
      1,
      { type: "VotePause", accept: false },
      2_000,
    ).state;
    expect(declined.pause).toBeNull();
    expect(declined.pauseCooldownUntil).toBe(requested.pauseCooldownUntil);
    const nextDecision = {
      ...declined,
      pending: declined.pending
        ? { ...declined.pending, deadline: 400_000 }
        : null,
    };
    rejects(
      nextDecision,
      1,
      { type: "RequestPause" },
      requested.pauseCooldownUntil - 1,
      "pause-cooldown",
    );
    const again = act(
      nextDecision,
      1,
      { type: "RequestPause" },
      requested.pauseCooldownUntil,
    ).state;
    expect(again.pause?.requestedBy).toBe(1);
  });

  it("expires a vote independently of dice, and replays expiry plus a due decision exactly", () => {
    const requested = act(game(2), 0, { type: "RequestPause" }, 1_000).state;
    const deadline = 1_000 + PAUSE_TIMING.vote;
    expect(expirePauseVote(requested, deadline - 1)).toEqual({
      state: requested,
      events: [],
    });
    const expired = expirePauseVote(requested, deadline);
    expect(expired.state.pause).toBeNull();
    expect(expired.state.pending).toEqual(requested.pending);
    expect(expired.state.rngState).toBe(requested.rngState);
    expect(expired.events.reduce(applyEvent, toPublic(requested))).toEqual(
      toPublic(expired.state),
    );
    expect(applyTimeout(requested, { now: deadline })).toEqual(expired);
    const due = applyTimeout(requested, {
      now: requested.pending?.deadline ?? 0,
      dice: [1, 2],
    });
    expect(due.events[0]).toMatchObject({ type: "PauseChanged", pause: null });
    expect(due.events.some((event) => event.type === "DiceRolled")).toBe(true);
    expect(due.events.reduce(applyEvent, toPublic(requested))).toEqual(
      toPublic(due.state),
    );
    rejects(requested, 1, { type: "VotePause", accept: true }, deadline);
  });

  it("excludes bots and bankrupt players, retains temporary human takeover, and rejects duplicate votes", () => {
    let initial = game(3);
    initial = {
      ...initial,
      players: initial.players.map((player) =>
        player.seat === 2 ? { ...player, bankrupt: true } : player,
      ),
    };
    const requested = act(initial, 0, { type: "RequestPause" }, 1_000).state;
    expect(requested.pause).toMatchObject({ requiredSeats: [0, 1] });
    rejects(requested, 2, { type: "VotePause", accept: true }, 2_000);
    rejects(requested, 3, { type: "VotePause", accept: true }, 2_000);
    rejects(initial, 3, { type: "RequestPause" }, 1_000);
    rejects(initial, 2, { type: "RequestPause" }, 1_000);
    const takeover = {
      ...initial,
      players: initial.players.map((player) =>
        player.seat === 1 ? { ...player, control: "bot" as const } : player,
      ),
    };
    const vote = act(takeover, 0, { type: "RequestPause" }, 1_000, {
      pauseSeats: [0, 1],
    }).state;
    expect(vote.pause).toMatchObject({ requiredSeats: [0, 1] });
    expect(
      act(vote, 1, { type: "VotePause", accept: true }, 2_000, {
        pauseSeats: [0, 1],
      }).state.pause?.kind,
    ).toBe("paused");
    let multiple = act(game(), 0, { type: "RequestPause" }, 1_000).state;
    rejects(multiple, 0, { type: "VotePause", accept: true }, 1_100);
    rejects(multiple, 1, { type: "RequestPause" }, 1_100);
    multiple = act(
      multiple,
      1,
      { type: "VotePause", accept: true },
      2_000,
    ).state;
    rejects(multiple, 1, { type: "VotePause", accept: true }, 2_001);
    for (const action of legalActions(game(), game().activeSeat))
      expect(["RequestPause", "VotePause", "ResumeGame"]).not.toContain(
        action.type,
      );
  });

  it("cancels a vote when a required player goes bankrupt during normal play", () => {
    const initial = {
      ...game(),
      activeSeat: 1 as const,
      pending: {
        kind: "rent-card" as const,
        seat: 1 as const,
        deadline: 60_000,
        tile: 1,
        owner: 0 as const,
        amount: 1,
        cards: ["Coupon" as const],
      },
      resolutionQueue: [{ kind: "finish" as const }],
    };
    const requested = act(initial, 0, { type: "RequestPause" }, 1_000).state;
    const indebted = {
      ...requested,
      players: requested.players.map((player) =>
        player.seat === 1 ? { ...player, cash: 0 } : player,
      ),
    };
    const bankrupt = act(indebted, 1, { type: "Decline" }, 2_000).state;
    expect(bankrupt.players.find((player) => player.seat === 1)?.bankrupt).toBe(
      true,
    );
    expect(bankrupt.pause).toBeNull();
    expect(bankrupt.pauseCooldownUntil).toBe(requested.pauseCooldownUntil);
  });

  it("cannot rescue expired decisions or finished matches by racing a pause", () => {
    const initial = game(1);
    rejects(
      initial,
      0,
      { type: "RequestPause" },
      initial.pending?.deadline ?? 0,
    );
    const requested = act(game(2), 0, { type: "RequestPause" }, 1_000).state;
    const expiredDecision = {
      ...requested,
      pending: requested.pending
        ? { ...requested.pending, deadline: 2_000 }
        : null,
    };
    rejects(expiredDecision, 1, { type: "VotePause", accept: true }, 2_000);
    const finished = act(
      initial,
      0,
      { type: "RequestPause" },
      initial.matchDeadline ?? 0,
    ).state;
    expect(finished.status).toBe("finished");
    expect(finished.pause).toBeNull();
    rejects(finished, 0, { type: "RequestPause" }, 8_000_000, "game-over");
    rejects(initial, 0, { type: "RequestPause" }, Number.NaN);
    const paused = act(initial, 0, { type: "RequestPause" }, 1_000).state;
    rejects(paused, 0, { type: "ResumeGame" }, 999);
  });

  it("waits for everyone who left, as the match was when the last one went", () => {
    const initial = game(2);
    const { pending, matchDeadline } = initial;
    if (!pending || matchDeadline === null) throw new Error("Expected clocks");
    const leftAt = pending.deadline - 5_000;
    const { state, events } = pauseUnattended(initial, leftAt);
    expect(events.reduce(applyEvent, toPublic(initial))).toEqual(
      toPublic(state),
    );
    expect(state.pause).toEqual({
      kind: "paused",
      requestedBy: 0,
      startedAt: leftAt,
      unattended: true,
    });
    // It costs nobody the right to ask for a pause.
    expect(state.pauseCooldownUntil).toBe(0);
    const later = leftAt + 3 * 86_400_000;
    expect(applyTimeout(state, { now: later }).events).toEqual([]);
    // Whoever comes back first resumes, with the time that was left.
    const resumed = act(state, 1, { type: "ResumeGame" }, later).state;
    expect(resumed.pause).toBeNull();
    expect(resumed.pending?.deadline).toBe(later + 5_000);
    expect(resumed.matchDeadline).toBe(later + matchDeadline - leftAt);
  });

  it("takes the place of an open vote, but not of a pause or a finished match", () => {
    const voting = act(game(2), 0, { type: "RequestPause" }, 1_000).state;
    const { pause: vote } = voting;
    if (vote?.kind !== "vote") throw new Error("Vote expected");
    expect(pauseUnattended(voting, 2_000).state.pause).toEqual({
      kind: "paused",
      requestedBy: 0,
      startedAt: 2_000,
      unattended: true,
      vote,
    });
    // One that nobody answered in time was over before.
    expect(
      pauseUnattended(voting, vote.deadline).state.pause,
    ).not.toHaveProperty("vote");
    const paused = act(game(1), 0, { type: "RequestPause" }, 1_000).state;
    expect(pauseUnattended(paused, 2_000)).toEqual({
      state: paused,
      events: [],
    });
    const over = { ...game(1), status: "finished" as const };
    expect(pauseUnattended(over, 2_000).events).toEqual([]);
    // Nor is a match whose time is up worth a pause: it ends.
    const { matchDeadline } = game(1);
    if (matchDeadline === null) throw new Error("Expected a clock");
    expect(pauseUnattended(game(1), matchDeadline).events).toEqual([]);
  });

  it("goes on as if nobody had left, for a player who is soon back", () => {
    const initial = game(2);
    const { pending, matchDeadline } = initial;
    if (!pending || matchDeadline === null) throw new Error("Expected clocks");
    const leftAt = pending.deadline - 5_000;
    const paused = pauseUnattended(initial, leftAt).state;
    const { state, events } = resumeUnattended(paused, 1, leftAt + 9_000);
    expect(events.reduce(applyEvent, toPublic(paused))).toEqual(
      toPublic(state),
    );
    expect(state).toEqual({
      ...initial,
      pending: { ...pending, deadline: pending.deadline + 9_000 },
      matchDeadline: matchDeadline + 9_000,
      presentedSince: leftAt + 9_000,
    });
    // The same as if that player had resumed it.
    expect(state).toEqual(
      act(paused, 1, { type: "ResumeGame" }, leftAt + 9_000).state,
    );
  });

  it("goes on with an open vote, unless somebody resumed by hand", () => {
    const voting = act(game(2), 0, { type: "RequestPause" }, 1_000).state;
    const { pause: vote } = voting;
    if (vote?.kind !== "vote") throw new Error("Vote expected");
    const paused = pauseUnattended(voting, 2_000).state;
    const { state, events } = resumeUnattended(paused, 0, 52_000);
    expect(events.map(({ type }) => type)).toEqual([
      "GameResumed",
      "PauseChanged",
    ]);
    expect(events.reduce(applyEvent, toPublic(paused))).toEqual(
      toPublic(state),
    );
    expect(state.pause).toEqual({ ...vote, deadline: vote.deadline + 50_000 });
    expect(state.pauseCooldownUntil).toBe(voting.pauseCooldownUntil);
    expect(
      act(state, 1, { type: "VotePause", accept: true }, 53_000).state.pause,
    ).toMatchObject({ kind: "paused", requestedBy: 0 });
    expect(
      act(paused, 0, { type: "ResumeGame" }, 52_000).state.pause,
    ).toBeNull();
  });

  it("never ends by itself a pause that a player asked for", () => {
    const asked = act(game(1), 0, { type: "RequestPause" }, 1_000).state;
    for (const state of [asked, game(1)])
      expect(resumeUnattended(state, 0, 2_000)).toEqual({ state, events: [] });
    const paused = pauseUnattended(game(1), 5_000).state;
    expect(resumeUnattended(paused, 0, 4_999).events).toEqual([]);
  });

  it("never hides what was played after the last departure, nor waits for nobody", () => {
    const played = { ...game(1), presentedSince: 9_000 };
    expect(pauseUnattended(played, 4_000).state.pause).toMatchObject({
      startedAt: 9_000,
    });
    // Without a human left to resume it, such a pause would never end.
    const initial = game(1);
    const bankrupt = {
      ...initial,
      players: initial.players.map((player) => ({
        ...player,
        bankrupt: player.seat === 0,
      })),
    };
    expect(pauseUnattended(bankrupt, 4_000).events).toEqual([]);
  });
});
