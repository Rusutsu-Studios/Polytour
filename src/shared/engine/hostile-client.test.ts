import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  assertInvariants,
  cashTotal,
  SIM_CONFIG,
  SIM_SEATS,
} from "../../../tools/sim/simulation.js";
import type { Action, PublicState, Seat } from "./index.js";
import {
  applyAction,
  botAction,
  createGame,
  legalActions,
  toPublic,
} from "./index.js";

/** Every action a modified client can send in a form the room accepts to read. */
const tile = fc.integer({ min: 0, max: 31 });
const level = fc.constantFrom(0, 1, 2, 3, 4, 5);
const anyAction = fc.oneof(
  ...(
    [
      "Roll",
      "PayIsland",
      "UseEscapeCard",
      "Decline",
      "Buyout",
      "ResumeGame",
    ] as const
  ).map((type) => fc.constant({ type })),
  fc.record({ type: fc.constant("VotePause"), accept: fc.boolean() }),
  ...(["Travel", "Sell", "ChooseHost", "ChooseTarget"] as const).map((type) =>
    fc.record({ type: fc.constant(type), tile }),
  ),
  ...(["Buy", "Build"] as const).map((type) =>
    fc.record({ type: fc.constant(type), level }),
  ),
  fc.record({
    type: fc.constant("SellMany"),
    tiles: fc.array(tile, { minLength: 2, maxLength: 8 }),
  }),
  fc.record({
    type: fc.constant("UseRentCard"),
    card: fc.constantFrom("Guardian Angel", "Coupon"),
  }),
) as fc.Arbitrary<Action>;

describe("a modified client", () => {
  it("moves nothing out of turn, and never gains more than the rules give", () => {
    let refused = 0;
    let accepted = 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fff_ffff }),
        fc.array(
          fc.record({
            seat: fc.integer({ min: 0, max: 7 }),
            action: anyAction,
          }),
          { minLength: 150, maxLength: 250 },
        ),
        (seed, attempts) => {
          let state = createGame(SIM_CONFIG, SIM_SEATS.slice(0, 4), seed, {
            now: 0,
          }).state;
          const cash = cashTotal(state);
          for (const attempt of attempts) {
            const { pending } = state;
            if (state.status !== "active" || !pending) break;
            const before = JSON.stringify(state);
            const seat = attempt.seat as Seat;
            const result = applyAction(state, seat, attempt.action, { now: 0 });
            // The attempt leaves the state it was tried on alone, either way.
            expect(JSON.stringify(state)).toBe(before);
            if (seat !== pending.seat) expect(result.ok).toBe(false);
            if (result.ok) {
              accepted++;
              const offered = legalActions(toPublic(state), seat);
              const { action } = attempt;
              const tiles = action.type === "SellMany" ? action.tiles : [];
              if (tiles.length) {
                expect(new Set(tiles).size).toBe(tiles.length);
                for (const each of tiles)
                  expect(offered).toContainEqual({ type: "Sell", tile: each });
              } else expect(offered).toContainEqual(action);
              state = result.state;
            } else {
              refused++;
              // The match goes on with a choice the rules allow.
              const played = applyAction(
                state,
                pending.seat,
                botAction(toPublic(state), pending.seat),
                { now: 0 },
              );
              if (!played.ok) throw new Error(played.error.message);
              state = played.state;
            }
            assertInvariants(state, cash);
          }
        },
      ),
      { numRuns: 40, seed: 20261225 },
    );
    expect(refused).toBeGreaterThan(1_000);
    expect(accepted).toBeGreaterThan(10);
  });

  it("receives no private part of the match, even one added later", () => {
    const { state, events } = createGame(SIM_CONFIG, SIM_SEATS, 7, { now: 0 });
    // Add a field here only when every player may know it.
    const known: Record<keyof PublicState, true> = {
      gameId: true,
      config: true,
      players: true,
      properties: true,
      turnOrder: true,
      startingTurnOrder: true,
      roundSeatsRemaining: true,
      eliminated: true,
      activeSeat: true,
      round: true,
      phase: true,
      doublesInTurn: true,
      pending: true,
      pause: true,
      pauseCooldownUntil: true,
      lastRoll: true,
      lastCard: true,
      bankLedger: true,
      bankReceived: true,
      bankPaidOut: true,
      championshipHost: true,
      status: true,
      result: true,
      startedAt: true,
      matchDeadline: true,
      festivalTiles: true,
    };
    const names = Object.keys(known).sort();
    expect(Object.keys(toPublic(state)).sort()).toEqual(names);
    const [created] = events;
    if (created.type !== "GameCreated") throw new Error("Creation expected");
    expect(Object.keys(created.state).sort()).toEqual(names);
  });
});
