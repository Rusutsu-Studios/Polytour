import { getBoard, TABLE_ORDER } from "../../../shared/board/index.js";
import {
  getProperty,
  type PublicState,
  type Seat,
} from "../../../shared/engine/index.js";

export type TileGroup = {
  readonly key: string;
  /** Whose places these are; null when nobody owns them. */
  readonly owner: Seat | null;
  /** Start and the other spaces that nobody can own. */
  readonly special: boolean;
  readonly tiles: readonly number[];
};

/**
 * The places to choose from, as someone without the board in hand looks for
 * them: their own first, then those that are free, then each opponent's in the
 * order of the table. Inside a group they follow the board.
 */
export function tileGroups(
  state: PublicState,
  seat: Seat,
  tiles: readonly number[],
): TileGroup[] {
  const board = getBoard(state.config);
  const special: number[] = [];
  const owned = new Map<Seat | null, number[]>();
  for (const tile of [...tiles].sort((a, b) => a - b)) {
    const { kind } = board[tile];
    if (kind !== "city" && kind !== "resort") {
      special.push(tile);
      continue;
    }
    const owner = getProperty(state, tile)?.owner ?? null;
    owned.set(owner, [...(owned.get(owner) ?? []), tile]);
  }
  const order: (Seat | null)[] = [
    seat,
    null,
    ...TABLE_ORDER.filter((each) => each !== seat),
  ];
  return [
    ...order.flatMap((owner) => {
      const list = owned.get(owner);
      return list
        ? [{ key: `${owner}`, owner, special: false, tiles: list }]
        : [];
    }),
    ...(special.length
      ? [{ key: "special", owner: null, special: true, tiles: special }]
      : []),
  ];
}

/** A player's properties by country, the largest groups first. */
export function countryGroups(
  state: PublicState,
  seat: Seat,
): { key: string; tiles: number[]; complete: boolean }[] {
  const board = getBoard(state.config);
  const groups = new Map<string, number[]>();
  const sizes = new Map<string, number>();
  for (const [tile, space] of board.entries()) {
    if (space.kind !== "city" && space.kind !== "resort") continue;
    const key = space.kind === "city" ? space.country : "resort";
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
    if (getProperty(state, tile)?.owner === seat)
      groups.set(key, [...(groups.get(key) ?? []), tile]);
  }
  return [...groups]
    .map(([key, tiles]) => ({
      key,
      tiles,
      complete: tiles.length === sizes.get(key),
    }))
    .sort((a, b) => b.tiles.length - a.tiles.length);
}
