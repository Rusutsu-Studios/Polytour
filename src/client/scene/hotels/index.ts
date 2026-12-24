import type { Model } from "../model.js";
import { berlin } from "./berlin.js";
import { busan } from "./busan.js";
import { chicago } from "./chicago.js";
import type { HotelCity } from "./cities.js";
import { faro } from "./faro.js";
import { geneva } from "./geneva.js";
import { hamburg } from "./hamburg.js";
import { lisbon } from "./lisbon.js";
import { losAngeles } from "./los-angeles.js";
import { lyon } from "./lyon.js";
import { marseille } from "./marseille.js";
import { milan } from "./milan.js";
import { naples } from "./naples.js";
import { newYork } from "./new-york.js";
import { osaka } from "./osaka.js";
import { paris } from "./paris.js";
import { porto } from "./porto.js";
import { rome } from "./rome.js";
import { seoul } from "./seoul.js";
import { tokyo } from "./tokyo.js";
import { zurich } from "./zurich.js";

// Each city's Hotel is a building of its own, on the base of plinth.ts. This
// file brings three.js along: the interface may only load it lazily.
export const HOTELS: Record<HotelCity, () => Model> = {
  lyon,
  marseille,
  paris,
  naples,
  milan,
  rome,
  faro,
  porto,
  lisbon,
  hamburg,
  berlin,
  geneva,
  zurich,
  chicago,
  "los-angeles": losAngeles,
  "new-york": newYork,
  busan,
  seoul,
  osaka,
  tokyo,
};
