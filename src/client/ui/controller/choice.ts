import type { PublicState } from "../../../shared/engine/index.js";

type Pending = NonNullable<PublicState["pending"]>;

/** What the player has chosen so far, before they confirm it. */
export type Choice = {
  /** An option of the list, by its action. */
  readonly action?: string;
  /** Places of the board: one to go to or to aim at, or several to sell. */
  readonly tiles: readonly number[];
};
export const NO_CHOICE: Choice = { tiles: [] };

/** A choice, and the decision that it answers. */
export type KeptChoice = {
  readonly gameId: string;
  readonly pending: Pending;
  readonly choice: Choice;
};

/**
 * What is still chosen for the decision that is open now. A pause gives the
 * same decision back with a later deadline: the choice waits for it. Any other
 * decision, even about the same city, starts from nothing.
 */
export function choiceFor(
  kept: KeptChoice | null,
  state: PublicState,
  history: readonly { type: string; pending?: Pending | null }[],
): Choice {
  const { pending } = state;
  if (!kept || !pending || kept.gameId !== state.gameId) return NO_CHOICE;
  if (kept.pending === pending) return kept.choice;
  const { deadline: _before, ...asked } = kept.pending;
  const { deadline: _after, ...asking } = pending;
  const resumed = history.some(
    (event) => event.type === "GameResumed" && event.pending === pending,
  );
  return resumed && JSON.stringify(asked) === JSON.stringify(asking)
    ? kept.choice
    : NO_CHOICE;
}

/** The place this player is looking at, for the others to follow. */
export function lookedAt(pending: Pending, choice: Choice): number | null {
  switch (pending.kind) {
    case "travel":
    case "host":
    case "card-target":
    case "sell":
      return choice.tiles.at(-1) ?? null;
    default:
      return null;
  }
}
