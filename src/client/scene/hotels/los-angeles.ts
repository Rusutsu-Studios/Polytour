import type { Model } from "../model.js";
import { block } from "../models.js";
import { hotelModel, PLINTH_TOP } from "./plinth.js";

/** Placeholder: this city's own building is still to be modelled. */
export function losAngeles(): Model {
  return hotelModel([block(0.3, 0.4, 0.22, PLINTH_TOP)], []);
}
