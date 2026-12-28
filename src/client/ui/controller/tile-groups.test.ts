import { describe, expect, it } from "vitest";
import { getBoard } from "../../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type PublicState,
  type Seat,
  toPublic,
} from "../../../shared/engine/index.js";
import { countryGroups, tileGroups } from "./tile-groups.js";

const base: PublicState = toPublic(
  createGame(
    { ...DEFAULT_GAME_CONFIG, festivalCount: 0 },
    ["Ada", "Bea", "Cyd"].map((name, index) => ({
      playerId: `player-${index}`,
      name,
      control: "human" as const,
    })),
    7,
    { now: 0 },
  ).state,
);
const owning = (owners: Record<number, Seat>): PublicState => ({
  ...base,
  properties: base.properties.map((property) => ({
    ...property,
    owner: owners[property.tile] ?? null,
  })),
});
const board = getBoard(base.config);
const cities = board.flatMap((space, tile) =>
  space.kind === "city" ? [tile] : [],
);
const countries = new Map<string, number[]>();
for (const tile of cities) {
  const space = board[tile];
  if (space.kind === "city")
    countries.set(space.country, [
      ...(countries.get(space.country) ?? []),
      tile,
    ]);
}

describe("places to choose from without a board", () => {
  it("lists one's own, the free ones, then each opponent's", () => {
    const [mine, free, theirs, other] = cities;
    const state = owning({ [mine]: 1, [theirs]: 0, [other]: 2 });
    const groups = tileGroups(state, 1, [0, other, theirs, free, mine]);
    expect(groups.map(({ owner, special }) => [owner, special])).toEqual([
      [1, false],
      [null, false],
      ...groups.slice(2, 4).map(({ owner }) => [owner, false]),
      [null, true],
    ]);
    expect(
      groups
        .slice(2, 4)
        .map(({ owner }) => owner)
        .sort(),
    ).toEqual([0, 2]);
    // Nothing is lost on the way, nothing is listed twice.
    expect(groups.flatMap(({ tiles }) => tiles).sort((a, b) => a - b)).toEqual(
      [0, other, theirs, free, mine].sort((a, b) => a - b),
    );
    expect(new Set(groups.map(({ key }) => key)).size).toBe(groups.length);
  });

  it("follows the board inside a group and shows no empty one", () => {
    const groups = tileGroups(owning({}), 0, [...cities].reverse());
    expect(groups).toHaveLength(1);
    expect(groups[0].tiles).toEqual(cities);
  });

  it("puts a complete country before a single city", () => {
    const [[, complete], [, partial]] = [...countries].filter(
      ([, tiles]) => tiles.length > 1,
    );
    const state = owning(
      Object.fromEntries([...complete, partial[0]].map((tile) => [tile, 0])),
    );
    const groups = countryGroups(state, 0);
    expect(groups.map(({ complete }) => complete)).toEqual([true, false]);
    expect(groups[0].tiles).toEqual(complete);
    expect(countryGroups(state, 1)).toEqual([]);
  });
});
