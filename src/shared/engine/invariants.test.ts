import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  SIM_CONFIG,
  SIM_SEATS,
  simulateGame,
} from "../../../tools/sim/simulation.js";
import type { Seat } from "./index.js";

describe("rules invariants for generated matches", () => {
  it("replays arbitrary legal decisions, conserves every cash movement and card, and always terminates", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fff_ffff }),
        fc.integer({ min: 1, max: 20 }),
        fc.array(fc.nat(1000), { minLength: 1, maxLength: 100 }),
        (seed, roundLimit, selections) => {
          const result = simulateGame(
            seed,
            { ...SIM_CONFIG, roundLimit },
            (_state, actions, index) =>
              actions[selections[index % selections.length] % actions.length],
          );
          expect(result.rounds).toBeLessThanOrEqual(roundLimit);
          expect(result.decisions).toBeGreaterThan(0);
        },
      ),
      { numRuns: 100, seed: 20261001 },
    );
  });
  it("keeps the same guarantees for saved prototype rooms", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fff_ffff }),
        fc.integer({ min: 1, max: 20 }),
        fc.array(fc.nat(1000), { minLength: 1, maxLength: 100 }),
        (seed, roundLimit, selections) => {
          const result = simulateGame(
            seed,
            {
              ...SIM_CONFIG,
              economyRule: "prototype",
              boardRule: "legacy",
              sellBackPercent: 50,
              roundLimit,
            },
            (_state, actions, index) =>
              actions[selections[index % selections.length] % actions.length],
          );
          expect(result.rounds).toBeLessThanOrEqual(roundLimit);
        },
      ),
      { numRuns: 50, seed: 20261003 },
    );
  });
  it("plays two- and three-player rooms on any table seats, including gaps", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fff_ffff }),
        fc.subarray<Seat>([0, 1, 2, 3], { minLength: 2, maxLength: 3 }),
        fc.array(fc.nat(1000), { minLength: 1, maxLength: 100 }),
        (seed, tableSeats, selections) => {
          const result = simulateGame(
            seed,
            { ...SIM_CONFIG, roundLimit: 8 },
            (_state, actions, index) =>
              actions[selections[index % selections.length] % actions.length],
            tableSeats.map((seat) => ({ ...SIM_SEATS[seat], seat })),
          );
          expect(tableSeats).toContain(result.winner);
          expect(result.turnPosition).toBeLessThan(tableSeats.length);
        },
      ),
      { numRuns: 60, seed: 20261002 },
    );
  });
  it("plays any table of two to eight, whichever places are taken", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fff_ffff }),
        fc.subarray<Seat>([0, 1, 2, 3, 4, 5, 6, 7], { minLength: 2 }),
        fc.array(fc.nat(1000), { minLength: 1, maxLength: 100 }),
        (seed, tableSeats, selections) => {
          const result = simulateGame(
            seed,
            { ...SIM_CONFIG, roundLimit: 6 },
            (_state, actions, index) =>
              actions[selections[index % selections.length] % actions.length],
            tableSeats.map((seat) => ({ ...SIM_SEATS[seat], seat })),
          );
          expect(tableSeats).toContain(result.winner);
          expect(result.turnPosition).toBeLessThan(tableSeats.length);
        },
      ),
      { numRuns: 40, seed: 20261222 },
    );
  });
  it("plays rooms without Hotels to the end, never above three houses", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fff_ffff }),
        fc.boolean(),
        fc.array(fc.nat(1000), { minLength: 1, maxLength: 100 }),
        (seed, hotelsDirectly, selections) => {
          const config = {
            ...SIM_CONFIG,
            hotelsAllowed: false,
            hotelsDirectly,
          };
          // Arbitrary legal choices, then the bots' own; each step checks the
          // building limit along with every other invariant.
          const result = simulateGame(
            seed,
            config,
            (_state, actions, index) =>
              actions[selections[index % selections.length] % actions.length],
          );
          expect(result.rounds).toBeLessThanOrEqual(config.roundLimit);
          expect(simulateGame(seed, config).decisions).toBeGreaterThan(0);
        },
      ),
      { numRuns: 15, seed: 20261223 },
    );
  });
  it("keeps every guarantee when sellers group their sales", () => {
    let grouped = 0;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fff_ffff }),
        fc.array(fc.nat(1000), { minLength: 1, maxLength: 100 }),
        (seed, selections) => {
          const config = { ...SIM_CONFIG, roundLimit: 12 };
          simulateGame(seed, config, (_state, actions, index) => {
            const selection = selections[index % selections.length];
            const tiles = actions.flatMap((action) =>
              action.type === "Sell" ? [action.tile] : [],
            );
            if (tiles.length < 2) return actions[selection % actions.length];
            grouped++;
            return {
              type: "SellMany",
              tiles: tiles.slice(0, 2 + (selection % (tiles.length - 1))),
            };
          });
        },
      ),
      { numRuns: 60, seed: 20261224 },
    );
    expect(grouped).toBeGreaterThan(0);
  });
  it("finishes a full table of eight bots", () => {
    for (let seed = 0; seed < 6; seed++) {
      const result = simulateGame(seed, SIM_CONFIG, undefined, SIM_SEATS);
      expect(result.rounds).toBeLessThanOrEqual(SIM_CONFIG.roundLimit);
      expect(result.turnPosition).toBeLessThan(8);
    }
  });
  it("finishes repeatable complete bot matches across independent seeds", () => {
    for (let seed = 0; seed < 30; seed++) {
      const first = simulateGame(seed);
      expect(simulateGame(seed)).toEqual(first);
      expect(first.rounds).toBeLessThanOrEqual(SIM_CONFIG.roundLimit);
    }
  });
});
