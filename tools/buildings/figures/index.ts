import type { BuildingName } from "../../../src/client/scene/buildings/cities.js";
import type { Kit } from "../kit.ts";
import { hut } from "./beach.ts";
import { lyon, marseille, paris } from "./france.ts";
import { berlin, hamburg } from "./germany.ts";
import { claim, HOUSES } from "./houses.ts";
import { naples, rome } from "./italy.ts";
import { osaka, tokyo } from "./japan.ts";
import { busan, seoul } from "./korea.ts";
import { milan } from "./milan.ts";
import { grandHotel, landmark } from "./older.ts";
import { faro, lisbon, porto } from "./portugal.ts";
import { geneva, zurich } from "./switzerland.ts";
import { chicago, losAngeles, newYork } from "./usa.ts";

/** What builds each building of the game. */
export const FIGURES: Readonly<Record<BuildingName, (kit: Kit) => void>> = {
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
  ...HOUSES,
  claim,
  hut,
  hotel: grandHotel,
  landmark,
};
