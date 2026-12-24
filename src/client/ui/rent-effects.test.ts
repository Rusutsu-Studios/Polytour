import { describe, expect, it } from "vitest";
import {
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameConfig,
  getProperty,
  type PublicState,
  previewPropertyRent,
  propertyRent,
  rentBoost,
  toPublic,
} from "../../shared/engine/index.js";
import { rentEffects } from "./rent-effects.js";

const LYON = 1;

function room(config: Partial<GameConfig> = {}): PublicState {
  return toPublic(
    createGame(
      { ...DEFAULT_GAME_CONFIG, festivalCount: 0, ...config },
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "human" },
      ],
      11,
      { now: 0 },
    ).state,
  );
}

/** Ada owns the whole board; Lyon also has a festival and the championship. */
function rich(config: Partial<GameConfig> = {}, multiplier = 4): PublicState {
  const state = room(config);
  return {
    ...state,
    festivalTiles: [LYON],
    championshipHost: { tile: LYON, multiplier },
    properties: state.properties.map((property) => ({
      ...property,
      owner: 0,
    })),
  };
}

const LEGACY: Partial<GameConfig> = {
  economyRule: "prototype",
};

describe("rent effects", () => {
  it("lists every bonus, then the total the engine applies", () => {
    const state = rich();
    const effects = rentEffects(state, LYON, 0);
    expect(effects.map((effect) => effect.source)).toEqual([
      "country",
      "festival",
      "championship",
      "combined",
    ]);
    const base = propertyRent(
      { ...state, festivalTiles: [], championshipHost: null },
      LYON,
    );
    // The country alone already counts in that base.
    const land = base / effects[0].multiplier;
    expect(propertyRent(state, LYON)).toBe(land * effects[3].multiplier);
  });

  it("shows the cap of the total, not the sum of the tags", () => {
    expect(rentEffects(rich({}, 10), LYON, 0).at(-1)).toEqual({
      source: "combined",
      multiplier: 10,
    });
  });

  it("needs no total for a single bonus", () => {
    const state = { ...room(), festivalTiles: [LYON] };
    expect(rentEffects(state, LYON, 0)).toEqual([
      { source: "festival", multiplier: 2 },
    ]);
  });

  it("only says the power is cut while a cut city earns nothing", () => {
    const state = rich();
    const cut: PublicState = {
      ...state,
      properties: state.properties.map((property) =>
        property.tile === LYON
          ? { ...property, powerCutUntilLap: 1 }
          : property,
      ),
    };
    expect(propertyRent(cut, LYON)).toBe(0);
    expect(rentEffects(cut, LYON, 0)).toEqual([
      { source: "power-cut", multiplier: 0 },
    ]);
  });

  it("keeps the largest bonus alone in rooms that apply only one", () => {
    const state = rich(LEGACY);
    expect(rentBoost(state, LYON)?.source).toBe("championship");
    expect(rentEffects(state, LYON, 0)).toEqual([
      { source: "championship", multiplier: 4 },
    ]);
  });

  it("gives a protected top level no bonus", () => {
    expect(rentEffects(rich(LEGACY), LYON, 0, 5)).toEqual([]);
  });

  it("agrees with the rent a buyer is promised", () => {
    for (const config of [{}, LEGACY]) {
      const state = rich(config);
      const level = getProperty(state, LYON)?.level ?? 0;
      const bare = previewPropertyRent(
        { ...room(config), festivalTiles: [] },
        LYON,
        1,
        level,
      );
      const total = rentEffects(state, LYON, 1).at(-1)?.multiplier ?? 1;
      expect(previewPropertyRent(state, LYON, 1, level)).toBe(bare * total);
    }
  });
});
