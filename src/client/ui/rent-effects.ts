import type { BuildLevel } from "../../shared/board/types.js";
import {
  type PublicState,
  rentBoost,
  type Seat,
} from "../../shared/engine/index.js";

export type RentEffect = {
  readonly source: "country" | "festival" | "championship";
  readonly multiplier: number;
};

/**
 * Every bonus that raises this city's rent once `owner` holds it, one by one:
 * the engine quotes only their total.
 */
export function rentEffects(
  state: PublicState,
  tile: number,
  owner: Seat | null,
  level?: BuildLevel,
): RentEffect[] {
  const quote = (patch: Partial<PublicState>, seat: Seat | null) =>
    rentBoost(
      {
        ...state,
        festivalTiles: [],
        championshipHost: null,
        properties: state.properties.map((property) =>
          property.tile === tile
            ? { ...property, owner: seat, level: level ?? property.level }
            : property,
        ),
        ...patch,
      },
      tile,
    )?.multiplier;
  const effects: { source: RentEffect["source"]; multiplier?: number }[] = [
    { source: "country", multiplier: quote({}, owner) },
    {
      source: "festival",
      multiplier: quote({ festivalTiles: state.festivalTiles }, null),
    },
    {
      source: "championship",
      multiplier: quote({ championshipHost: state.championshipHost }, null),
    },
  ];
  return effects.filter(
    (effect): effect is RentEffect => effect.multiplier !== undefined,
  );
}
