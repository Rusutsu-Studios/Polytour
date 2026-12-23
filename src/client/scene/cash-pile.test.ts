import fc from "fast-check";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { ECONOMY } from "../../shared/board/index.js";
import {
  MONEY_VALUE,
  type MoneyKind,
  PILE,
  PILE_CAPACITY,
  pieceShown,
  pileCounts,
  pileSize,
} from "./cash-pile.js";
import { barGeometry, coinGeometry, notesGeometry } from "./models.js";

const KINDS = Object.keys(MONEY_VALUE) as MoneyKind[];
/** From here on the table holds a full pile. */
const FULL = PILE[PILE.length - 1].reach;
/** The most cash one piece is worth: what a pile may leave out. */
const LARGEST = MONEY_VALUE.gold;
const POCKET = { coin: 6, notes: 4, silver: 3 };
const POCKET_CASH = 506_000;

const cash = fc.integer({ min: -2_000_000, max: 12_000_000 });
const size = fc.integer({ min: 0, max: PILE.length });
const shownCash = (amount: number) =>
  PILE.slice(0, pileSize(amount)).reduce(
    (total, { kind }) => total + MONEY_VALUE[kind],
    0,
  );

describe("cash piles", () => {
  it("never takes a piece away because its player got richer", () => {
    fc.assert(
      fc.property(cash, cash, (one, other) => {
        const poor = pileCounts(Math.min(one, other));
        const rich = pileCounts(Math.max(one, other));
        for (const kind of KINDS)
          expect(rich[kind], kind).toBeGreaterThanOrEqual(poor[kind]);
      }),
    );
  });

  it("always leaves a rich player some pocket money", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: POCKET_CASH, max: 12_000_000 }),
        (amount) => {
          const pile = pileCounts(amount);
          expect(pile.coin).toBeGreaterThanOrEqual(POCKET.coin);
          expect(pile.notes).toBeGreaterThanOrEqual(POCKET.notes);
          expect(pile.silver).toBeGreaterThanOrEqual(POCKET.silver);
          if (amount >= POCKET_CASH + MONEY_VALUE.gold)
            expect(pile.gold).toBeGreaterThanOrEqual(1);
        },
      ),
    );
  });

  it("shows no more than the player has, and nearly all of it", () => {
    expect(FULL).toBe(5_406_000);
    fc.assert(
      fc.property(fc.integer({ min: 1_000, max: 12_000_000 }), (amount) => {
        const shown = shownCash(amount);
        expect(shown).toBeLessThanOrEqual(amount);
        if (amount < FULL) expect(amount - shown).toBeLessThan(LARGEST);
        else expect(shown).toBe(FULL);
      }),
    );
  });

  it("starts empty, then with one coin, and shows every kind at the start", () => {
    for (const amount of [-350_000, -1, 0]) expect(pileSize(amount)).toBe(0);
    for (const amount of [1, 999, 1_000])
      expect(pileCounts(amount)).toEqual({
        coin: 1,
        notes: 0,
        silver: 0,
        gold: 0,
      });
    for (const kind of KINDS)
      expect(pileCounts(ECONOMY.startingCash)[kind], kind).toBeGreaterThan(0);
    expect(pileCounts(FULL)).toEqual(PILE_CAPACITY);
  });

  it("stacks every piece on an earlier one of its kind", () => {
    const heights = {
      coin: 0.045,
      notes: 0.135,
      silver: 0.106,
      gold: 0.106,
    };
    for (const kind of KINDS) {
      const stack = PILE.filter((piece) => piece.kind === kind);
      const table = Math.min(...stack.map(({ y }) => y));
      stack.forEach((piece, index) => {
        if (piece.y === table) return;
        const under = stack
          .slice(0, index)
          .some(
            ({ x, y, z }) =>
              Math.abs(piece.y - y - heights[kind]) < 1e-6 &&
              Math.hypot(piece.x - x, piece.z - z) < 0.04,
          );
        expect(under, `${kind} ${index}`).toBe(true);
      });
    }
  });

  it("keeps every piece between two players' kept cards, clear of the others", () => {
    const models = {
      coin: coinGeometry(),
      notes: notesGeometry(),
      silver: barGeometry(),
      gold: barGeometry(),
    };
    const matrix = new THREE.Matrix4();
    const boxes = PILE.map(({ kind, x, y, z, turn }) => {
      const box = new THREE.Box3().setFromBufferAttribute(
        models[kind].getAttribute("position") as THREE.BufferAttribute,
      );
      return {
        kind,
        box: box.applyMatrix4(
          matrix.makeRotationY(turn).setPosition(new THREE.Vector3(x, y, z)),
        ),
      };
    });
    for (const { kind, box } of boxes) {
      expect(box.min.y, kind).toBeGreaterThanOrEqual(-1e-6);
      // Their holder's cards end at -0.66; on a shared side, the neighbour's
      // begin at 1.74.
      expect(box.min.x, kind).toBeGreaterThan(-0.55);
      expect(box.max.x, kind).toBeLessThan(1.55);
      expect(box.min.z, kind).toBeGreaterThan(-0.7);
      expect(box.max.z, kind).toBeLessThan(0.7);
      // The stacks of different kinds never touch.
      for (const other of boxes)
        if (other.kind !== kind)
          expect(box.intersectsBox(other.box), `${kind} ${other.kind}`).toBe(
            false,
          );
    }
  });

  it("goes from one pile to the other as money flies", () => {
    fc.assert(
      fc.property(size, size, (before, after) => {
        for (let index = 0; index < PILE.length; index++) {
          expect(pieceShown(index, before, after, 0)).toBe(
            index < before ? 1 : 0,
          );
          expect(pieceShown(index, before, after, 1)).toBe(
            index < after ? 1 : 0,
          );
        }
      }),
    );
    fc.assert(
      fc.property(
        size,
        size,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (before, after, progress) => {
          let under = 1;
          for (let index = 0; index < PILE.length; index++) {
            const shown = pieceShown(index, before, after, progress);
            expect(shown).toBeGreaterThanOrEqual(0);
            // No piece hangs above one that is not there yet, or any more.
            expect(shown).toBeLessThanOrEqual(under);
            under = shown;
          }
        },
      ),
    );
  });
});
