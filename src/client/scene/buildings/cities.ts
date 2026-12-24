import type { BoardRule, CountryId } from "../../../shared/board/index.js";

// Which building stands on which tile. Nothing here may import three.js.

export const HOTEL_CITIES = {
  lyon: 1,
  marseille: 2,
  paris: 3,
  naples: 5,
  milan: 6,
  rome: 7,
  faro: 9,
  porto: 10,
  lisbon: 11,
  hamburg: 13,
  berlin: 15,
  geneva: 17,
  zurich: 19,
  chicago: 21,
  "los-angeles": 22,
  "new-york": 23,
  busan: 26,
  seoul: 27,
  osaka: 29,
  tokyo: 31,
} as const;
export type HotelCity = keyof typeof HOTEL_CITIES;

/**
 * The house of each country. The board of older saved rooms has other cities under
 * the same letters, in much the same corners of the world: it shares these houses.
 */
export const COUNTRY_HOUSES = {
  A: "house-france",
  B: "house-italy",
  C: "house-portugal",
  D: "house-germany",
  E: "house-switzerland",
  F: "house-usa",
  G: "house-korea",
  H: "house-japan",
} as const satisfies Record<CountryId, string>;
export type CountryHouse = (typeof COUNTRY_HOUSES)[CountryId];

/** What any lot may carry, whatever its city. */
const ANYWHERE = [
  /** The flag of an owner without a house. */
  "claim",
  /** The bungalow of a bought beach. */
  "hut",
  /** The one Hotel of all cities on the board of older saved rooms. */
  "hotel",
  /** The landmark of older saved rooms. */
  "landmark",
] as const;
export type BuildingName = HotelCity | CountryHouse | (typeof ANYWHERE)[number];

/** Every building there is, in the order `buildings.bin` holds them. */
export const BUILDING_NAMES: readonly BuildingName[] = [
  ...(Object.keys(HOTEL_CITIES) as HotelCity[]),
  ...Object.values(COUNTRY_HOUSES),
  ...ANYWHERE,
];

const BY_TILE = new Map<number, HotelCity>(
  (Object.keys(HOTEL_CITIES) as HotelCity[]).map((city) => [
    HOTEL_CITIES[city],
    city,
  ]),
);

/**
 * The Hotel of a tile: its city's own building. The board of older saved rooms has
 * other cities on the same tiles, so those rooms keep one grand hotel for all.
 */
export function hotelOf(tile: number, boardRule: BoardRule): BuildingName {
  return (boardRule === "country" && BY_TILE.get(tile)) || "hotel";
}
