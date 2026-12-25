import { describe, expect, it } from "vitest";
import type { PublicState } from "../../../shared/engine/index.js";
import { choiceFor, type KeptChoice, lookedAt, NO_CHOICE } from "./choice.js";

type Pending = NonNullable<PublicState["pending"]>;
const sale = (deadline: number): Pending =>
  ({ kind: "sell", seat: 0, debt: 430_000, deadline }) as unknown as Pending;
const match = (pending: Pending | null, gameId = "game-1") =>
  ({ gameId, pending }) as unknown as PublicState;
const before = sale(1_000);
const kept: KeptChoice = {
  gameId: "game-1",
  pending: before,
  choice: { tiles: [1, 3] },
};

describe("what a player has chosen on the phone", () => {
  it("stays while the decision is open", () => {
    expect(choiceFor(kept, match(before), [])).toBe(kept.choice);
  });
  it("waits for the end of a pause", () => {
    const after = sale(9_000);
    const resumed = [{ type: "GameResumed", pending: after }];
    expect(choiceFor(kept, match(after), resumed)).toBe(kept.choice);
  });
  it("starts from nothing for the next decision, even a similar one", () => {
    expect(choiceFor(kept, match(sale(9_000)), [])).toBe(NO_CHOICE);
    const other = { ...sale(9_000), debt: 10 } as unknown as Pending;
    expect(
      choiceFor(kept, match(other), [{ type: "GameResumed", pending: other }]),
    ).toBe(NO_CHOICE);
    expect(choiceFor(kept, match(before, "game-2"), [])).toBe(NO_CHOICE);
    expect(choiceFor(kept, match(null), [])).toBe(NO_CHOICE);
    expect(choiceFor(null, match(before), [])).toBe(NO_CHOICE);
  });
  it("shows the others the place looked at, only where one is chosen", () => {
    expect(lookedAt(before, kept.choice)).toBe(3);
    expect(lookedAt(before, NO_CHOICE)).toBeNull();
    const buy = { kind: "buy", seat: 0, tile: 1 } as unknown as Pending;
    expect(lookedAt(buy, { tiles: [1] })).toBeNull();
  });
});
