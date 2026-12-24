import type * as THREE from "three";
import { reflectionsImage } from "./files.js";
import { lacquer, reflectionsTexture } from "./lacquer.js";
import type { Metal } from "./paint.js";

let reflections: THREE.Texture | undefined;
const looks = new Map<string, THREE.ShaderMaterial>();

/**
 * The lacquer of a piece, `opacity` strong. Every pawn that looks the same shares
 * one, kept for good: a turn that passes never builds a shader again.
 */
export function gloss(metal: Metal, opacity = 1) {
  const look = `${metal} ${opacity}`;
  let material = looks.get(look);
  if (!material) {
    reflections ??= reflectionsTexture(reflectionsImage());
    material = lacquer(reflections, metal, opacity);
    looks.set(look, material);
  }
  return material;
}
