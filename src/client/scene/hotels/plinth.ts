import type * as THREE from "three";
import { bake, type Part } from "../bake.js";
import type { Model } from "../model.js";
import { box, GOLD } from "../models.js";

// What the Hotels of all cities share: the base that says "Hotel" and the room
// each building may take. A city's frame has the lot at y = 0, its front toward
// +z, and its own shapes standing on PLINTH_TOP.

/** Where a city's own shapes start. */
export const PLINTH_TOP = 0.05;

export const HOTEL_LIMITS = {
  /** Half the width of a building. */
  reach: 0.45,
  /** Further back stand the festival garland and the championship pole. */
  back: -0.19,
  front: 0.28,
  /** Lowest and highest top. Above 0.5, keep only thin parts. */
  top: [0.36, 0.79],
  /** Body and trim together. */
  triangles: 900,
  /** Smallest part of the visible building in its owner's colour. */
  owner: 0.3,
  /** The same, counting only what stands above the shared base. */
  raisedOwner: 0.06,
  /** Largest silhouette, in square units: about that of the grand hotel. */
  area: 0.4,
} as const;

/**
 * A city's Hotel: its own shapes on the shared base. `body` keeps its colours;
 * `trim` is multiplied by the owner's colour, so paint it in white to light grey.
 */
export function hotelModel(
  body: readonly Part[],
  trim: readonly Part[],
): Model {
  return {
    body: bake([
      {
        geometry: box(0.8, 0.008, 0.32),
        color: GOLD,
        position: [0, 0.034, 0],
      },
      ...body,
    ]),
    trim: bake([
      {
        geometry: box(0.84, 0.03, 0.36),
        color: "#c8c8c8",
        position: [0, 0.015, 0],
      },
      {
        geometry: box(0.77, PLINTH_TOP - 0.038, 0.29),
        color: "#e4e4e4",
        position: [0, (PLINTH_TOP + 0.038) / 2, 0],
      },
      ...trim,
    ]),
  };
}

/** Gives each face its own flat shade: for shapes of three to eight sides. */
export function facet(geometry: THREE.BufferGeometry) {
  if (!geometry.index) {
    geometry.computeVertexNormals();
    return geometry;
  }
  const flat = geometry.toNonIndexed();
  geometry.dispose();
  flat.computeVertexNormals();
  return flat;
}
