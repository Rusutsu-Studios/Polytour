import type * as THREE from "three";
import { reflectionsImage } from "./files.js";
import { lacquer, reflectionsTexture } from "./lacquer.js";
import type { Metal } from "./paint.js";

let texture: THREE.Texture | undefined;
/** The picture of the gloss as one texture, shared with the buildings. */
export function reflections() {
  texture ??= reflectionsTexture(reflectionsImage());
  return texture;
}

const looks = new Map<string, THREE.ShaderMaterial>();

/**
 * The lacquer of a piece, `opacity` strong. Every pawn that looks the same shares
 * one, kept for good: a turn that passes never builds a shader again.
 */
export function gloss(metal: Metal, opacity = 1) {
  const look = `${metal} ${opacity}`;
  let material = looks.get(look);
  if (!material) {
    material = lacquer(reflections(), metal, opacity);
    looks.set(look, material);
  }
  return material;
}
