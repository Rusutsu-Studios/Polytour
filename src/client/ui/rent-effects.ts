import { ruleEconomy } from "../../shared/board/index.js";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  economyRule,
  getProperty,
  type PublicState,
  powerCutActive,
  type RentBoost,
  rentBoost,
  type Seat,
} from "../../shared/engine/index.js";

export type RentEffect = {
  /** `combined` is the total of the bonuses listed before it. */
  readonly source: RentBoost["source"] | "power-cut";
  readonly multiplier: number;
};

/**
 * What changes this property's rent once `owner` holds it, one by one, then
 * their total when several add up. Every figure is the engine's own: nothing
 * is listed that the rent does not count.
 */
export function rentEffects(
  state: PublicState,
  tile: number,
  owner: Seat | null,
  level?: BuildLevel,
): RentEffect[] {
  const current = getProperty(state, tile);
  if (!current) return [];
  const property = { ...current, owner, level: level ?? current.level };
  if (powerCutActive(state, property))
    return [{ source: "power-cut", multiplier: 0 }];
  // Older rooms end the championship when its city changes hands.
  const hostLeaves =
    owner !== null &&
    owner !== current.owner &&
    state.championshipHost?.tile === tile &&
    !ruleEconomy(economyRule(state.config)).championshipPersists;
  const quoted: PublicState = {
    ...state,
    championshipHost: hostLeaves ? null : state.championshipHost,
    properties: state.properties.map((entry) =>
      entry.tile === tile ? property : entry,
    ),
  };
  const total = rentBoost(quoted, tile);
  if (!total) return [];
  // One bonus, or rules that only keep the largest one.
  if (total.source !== "combined") return [total];
  const alone = (patch: Partial<PublicState>) =>
    rentBoost(
      { ...quoted, festivalTiles: [], championshipHost: null, ...patch },
      tile,
    );
  // Without an owner no country counts, which leaves the space's own bonus.
  const nobody = quoted.properties.map((entry) =>
    entry.tile === tile ? { ...entry, owner: null } : entry,
  );
  return [
    alone({}),
    alone({ festivalTiles: quoted.festivalTiles, properties: nobody }),
    alone({ championshipHost: quoted.championshipHost, properties: nobody }),
    total,
  ].filter((effect) => effect !== null);
}
