import type { CSSProperties } from "react";
import {
  ECONOMY,
  getBoard,
  getTileLandPrice,
  type PawnId,
} from "../../shared/board/index.js";
import {
  boardRule,
  economyRule,
  type GameConfig,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import { getLocale, localeTag, translate, words } from "../i18n.js";
import { PLAYER_COLORS } from "./player-colors.js";

export { PLAYER_COLORS };

const LIGHT_INK = "#fffaf0";
const DARK_INK = "#173b45";
/** Text and marks printed on a player's colour. */
export const PLAYER_INKS = [
  LIGHT_INK,
  LIGHT_INK,
  DARK_INK,
  LIGHT_INK,
  DARK_INK,
  LIGHT_INK,
  DARK_INK,
  DARK_INK,
] as const;
/** The same colours as text on ivory: the light ones are too pale to read. */
export const PLAYER_TEXTS = [
  "#c4121a",
  "#2454d6",
  "#7d5f00",
  "#117040",
  "#0a7265",
  "#21252d",
  "#ab4700",
  "#b3267c",
] as const;
/** The same colours in the shade, for lips and edges. */
export const PLAYER_SHADES = [
  "#8f0a1e",
  "#1a35a8",
  "#e39200",
  "#0b5233",
  "#27a295",
  "#0d0f16",
  "#c94f04",
  "#c93d98",
] as const;
/** The dark ink of the interface; the board prints with its own. */
const NUIT = "#2a1a5e";
/** A player's colours for the styles of an element and everything inside it. */
export const playerStyle = (seat: Seat) =>
  ({
    "--player-color": PLAYER_COLORS[seat],
    "--player-ink": PLAYER_INKS[seat] === DARK_INK ? NUIT : PLAYER_INKS[seat],
    "--player-text": PLAYER_TEXTS[seat],
    "--player-shade": PLAYER_SHADES[seat],
  }) as CSSProperties;
const PAWN_NAMES: Readonly<Record<PawnId, ReturnType<typeof words>>> = {
  car: words("Voiture", "Car"),
  balloon: words("Montgolfière", "Balloon"),
  duck: words("Canard", "Duck"),
  "top-hat": words("Haut-de-forme", "Top hat"),
  ship: words("Voilier", "Sailing ship"),
  train: words("Locomotive", "Steam engine"),
  cat: words("Chat", "Cat"),
  scooter: words("Scooter", "Scooter"),
  dog: words("Chien", "Dog"),
  globe: words("Globe", "Globe"),
  suitcase: words("Valises", "Suitcases"),
  dino: words("Dinosaure", "Dinosaur"),
};
export function pawnName(pawn: PawnId) {
  return translate(...PAWN_NAMES[pawn]);
}
// Six vivid hues spread around the wheel and two muted concrete tones, so
// groups stay apart even as the light tints printed on the board. Look-alike
// pairs (orange and yellow, blue and teal) sit on different sides, yellow
// stays away from the sand of the beaches, and the two concrete regions
// (slate lavender, warm taupe) never read as Japan's pink.
export const REGION_COLORS = {
  A: "#5b8fd9",
  B: "#ec8a3c",
  C: "#5fb56c",
  D: "#8a84ad",
  E: "#a9876f",
  F: "#e6c033",
  G: "#3fb5ad",
  H: "#dc72bd",
} as const;
// One country per colour group, from France to Japan; resorts sit between.
export const TILE_NAMES = [
  words("Départ", "Start"),
  words("Lyon", "Lyon"),
  words("Marseille", "Marseille"),
  words("Paris", "Paris"),
  words("Seychelles", "Seychelles"),
  words("Naples", "Naples"),
  words("Milan", "Milan"),
  words("Rome", "Rome"),
  words("Île paisible", "Island"),
  words("Faro", "Faro"),
  words("Porto", "Porto"),
  words("Lisbonne", "Lisbon"),
  words("Surprise", "Chance"),
  words("Hambourg", "Hamburg"),
  words("Maldives", "Maldives"),
  words("Berlin", "Berlin"),
  words("Championnat", "Championship"),
  words("Genève", "Geneva"),
  words("Bora Bora", "Bora Bora"),
  words("Zurich", "Zurich"),
  words("Surprise", "Chance"),
  words("Chicago", "Chicago"),
  words("Los Angeles", "Los Angeles"),
  words("New York", "New York"),
  words("Tour du monde", "World tour"),
  words("Hawaï", "Hawaii"),
  words("Busan", "Busan"),
  words("Séoul", "Seoul"),
  words("Surprise", "Chance"),
  words("Osaka", "Osaka"),
  words("Impôts", "Taxes"),
  words("Tokyo", "Tokyo"),
] as const;
const LEVEL_NAMES = [
  words("Terrain", "Land"),
  words("1 maison", "1 house"),
  words("2 maisons", "2 houses"),
  words("3 maisons", "3 houses"),
  words("Hôtel", "Hotel"),
  words("Monument", "Landmark"),
] as const;
const LEGACY_TILE_NAMES = [
  words("Départ", "Start"),
  words("Roubaix", "Roubaix"),
  words("Saint-Étienne", "Saint-Étienne"),
  words("Surprise", "Chance"),
  words("Grenade", "Granada"),
  words("Côte d’Azur", "French Riviera"),
  words("Valence", "Valencia"),
  words("Séville", "Seville"),
  words("Île paisible", "Island"),
  words("Porto", "Porto"),
  words("Lisbonne", "Lisbon"),
  words("Rome", "Rome"),
  words("Chypre", "Cyprus"),
  words("Milan", "Milan"),
  words("Surprise", "Chance"),
  words("Berlin", "Berlin"),
  words("Championnat", "Championship"),
  words("Prague", "Prague"),
  words("Vienne", "Vienna"),
  words("Surprise", "Chance"),
  words("Londres", "London"),
  words("Dubaï", "Dubai"),
  words("Montréal", "Montréal"),
  words("New York", "New York"),
  words("Grand voyage", "World tour"),
  words("Sydney", "Sydney"),
  words("Singapour", "Singapore"),
  words("Séoul", "Seoul"),
  words("Bali", "Bali"),
  words("Impôts", "Taxes"),
  words("Osaka", "Osaka"),
  words("Tokyo", "Tokyo"),
] as const;
type BoardConfig = Pick<GameConfig, "boardRule">;
export function tileName(index: number, config?: BoardConfig): string {
  const legacy = config !== undefined && boardRule(config) === "legacy";
  const name = (legacy ? LEGACY_TILE_NAMES : TILE_NAMES)[index];
  return name ? translate(...name) : "";
}
export function levelName(level: number): string {
  const name = LEVEL_NAMES[level];
  return name ? translate(...name) : "";
}
export function tileColor(index: number, config?: BoardConfig) {
  const tile = getBoard(config)[index];
  return tile.kind === "city"
    ? REGION_COLORS[tile.country]
    : tile.kind === "resort"
      ? "#52aab8"
      : tile.kind === "chance"
        ? "#e7b24c"
        : "#78bda7";
}
/** Land price under the match's frozen rules; new rooms use the reference grid. */
export function tilePrice(
  index: number,
  state: Pick<PublicState, "config"> | null = null,
) {
  const tile = getBoard(state?.config)[index];
  return tile.kind === "city"
    ? getTileLandPrice(
        tile.index,
        state ? economyRule(state.config) : "reference",
        state ? boardRule(state.config) : "country",
      )
    : tile.kind === "resort"
      ? ECONOMY.resortPrice
      : null;
}
export function tilePosition(index: number): [number, number] {
  const step = 1.08;
  if (index <= 8) return [(index - 4) * step, 4 * step];
  if (index <= 16) return [4 * step, (12 - index) * step];
  if (index <= 24) return [(20 - index) * step, -4 * step];
  return [-4 * step, (index - 28) * step];
}
export function pawnOffset(seat: Seat): [number, number] {
  return [seat % 2 === 0 ? -0.19 : 0.19, seat < 2 ? -0.18 : 0.18];
}
const formatters = new Map<string, Intl.NumberFormat>();
/**
 * Making a formatter costs some fifty times more than using it, and every
 * amount on screen is written again whenever the match is drawn: each is kept.
 */
function digits(
  value: number,
  locale: string,
  limit: "maximumFractionDigits" | "maximumSignificantDigits",
  count: number,
) {
  const key = `${locale} ${limit} ${count}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { [limit]: count });
    formatters.set(key, formatter);
  }
  return formatter.format(value);
}
/** Exact amount with grouped digits (1 800 000), for balances players track. */
export function fullMoney(value: number) {
  const locale = getLocale() === "fr" ? "fr-FR" : localeTag();
  return digits(value, locale, "maximumFractionDigits", 0);
}
/** At most three digits (12,5 M, 891 k): a fortune on a phone's small pieces. */
export function shortMoney(value: number) {
  const millions = Math.abs(value) >= 999_500;
  const scaled = value / (millions ? 1_000_000 : 1000);
  if (Math.abs(value) < 1000) return money(value);
  const locale = localeTag();
  return `${digits(scaled, locale, "maximumSignificantDigits", 3)}\u00a0${millions ? "M" : "k"}`;
}
/** Compact amount (1,2 M, 80 k). The unit never starts a line on its own. */
export function money(value: number) {
  const locale = localeTag();
  const compact = (scaled: number, fraction: number) =>
    digits(scaled, locale, "maximumFractionDigits", fraction);
  if (Math.abs(value) >= 1_000_000)
    return `${compact(value / 1_000_000, 2)}\u00a0M`;
  if (Math.abs(value) >= 1000) return `${compact(value / 1000, 1)}\u00a0k`;
  return compact(value, 3);
}
/** An amount to compare at a glance: 7,4 M, 645 k. */
export function roundMoney(value: number) {
  const step = Math.abs(value) >= 999_500 ? 100_000 : 1000;
  return money(Math.round(value / step) * step);
}
