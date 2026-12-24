import type { BoardRule } from "../../../shared/board/index.js";

// Which cities have a Hotel of their own, and where they stand on the country
// board. The interface reads this file too, so it must never import three.js.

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

const BY_TILE = new Map<number, HotelCity>(
  (Object.keys(HOTEL_CITIES) as HotelCity[]).map((city) => [
    HOTEL_CITIES[city],
    city,
  ]),
);

/**
 * The city whose own Hotel stands on a tile. The board of older saved rooms has
 * other cities on the same tiles, so those rooms keep the grand hotel.
 */
export function hotelCity(
  tile: number,
  boardRule: BoardRule,
): HotelCity | null {
  return boardRule === "country" ? (BY_TILE.get(tile) ?? null) : null;
}
