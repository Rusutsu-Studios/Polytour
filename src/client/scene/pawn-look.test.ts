import { describe, expect, it } from "vitest";
import { SEATS } from "../../shared/board/index.js";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type PublicState,
  type Seat,
  toPublic,
} from "../../shared/engine/index.js";
import { isSolid } from "./pawn-look.js";

const opening: PublicState = toPublic(
  createGame(
    DEFAULT_GAME_CONFIG,
    SEATS.map((seat) => ({
      playerId: `p${seat}`,
      name: `P${seat}`,
      control: "human" as const,
    })),
    35,
    { now: 0 },
  ).state,
);
const playing = (state: Partial<PublicState>): PublicState => ({
  ...opening,
  status: "active",
  activeSeat: 2,
  pending: { kind: "roll", seat: 2, deadline: 1_000 },
  ...state,
});
const solid = (state: PublicState | null, preview?: boolean): Seat[] =>
  SEATS.filter((seat) => isSolid(state, seat, preview));

describe("the look of a pawn", () => {
  it("draws only the player in turn solid", () => {
    expect(solid(playing({}))).toEqual([2]);
    expect(solid(playing({ pending: null }))).toEqual([2]);
    expect(solid(playing({ activeSeat: 5, pending: null }))).toEqual([5]);
  });

  it("also draws a player solid who decides during another turn", () => {
    expect(
      solid(playing({ pending: { kind: "roll", seat: 6, deadline: 1_000 } })),
    ).toEqual([2, 6]);
  });

  it("draws everyone solid in previews and without a match", () => {
    expect(solid(null)).toEqual(SEATS);
    expect(solid(playing({}), true)).toEqual(SEATS);
  });

  it("draws only the winner solid on a finished board", () => {
    const result = { winner: 5, kind: "last-standing", standings: [] } as const;
    expect(
      solid(playing({ status: "finished", pending: null, result })),
    ).toEqual([5]);
  });
});
