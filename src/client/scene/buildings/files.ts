import { loadReflections } from "../pawns/files.js";
import buildingsUrl from "./buildings.bin?url";
import { type Building, type Buildings, readBuildings } from "./buildings.js";
import type { BuildingName } from "./cities.js";

let buildings: Buildings | undefined;
let coming: Promise<void> | undefined;

async function fetchBuildings() {
  const answer = await fetch(buildingsUrl);
  if (!answer.ok)
    throw new Error(`The buildings did not load: ${answer.status}`);
  buildings = await readBuildings(await answer.arrayBuffer());
}

/**
 * The buildings and their light, once per page: the board and the city cards wait
 * for both. What failed is asked for again by the next one that needs it.
 */
export async function loadBuildings() {
  coming ??= fetchBuildings().catch((error) => {
    coming = undefined;
    throw error;
  });
  await Promise.all([coming, loadReflections()]);
}

export function buildingOf(name: BuildingName): Building {
  if (!buildings) throw new Error("The board opened before its buildings.");
  return buildings[name];
}
