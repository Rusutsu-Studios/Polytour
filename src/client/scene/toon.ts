import * as THREE from "three";

// The light of an illustration: a face takes one of three flat shades, by how far
// it turns toward the sun, instead of a smooth gradient. BoardScene lights the
// board with these values, every toy takes its shades from SHADES, and
// buildings/picture.ts draws the plants of the city cards with the same ones.

/** Reaches every face alike, so whatever faces away from the sun is one flat tone. */
export const AMBIENT = { color: "#fffdfa", intensity: 1.56 } as const;

/** Where it stands in the sky never changes: the board turns under it. */
export const SUN = {
  color: "#fff4dc",
  intensity: 1.655,
  position: [-6, 11, 4],
} as const;

/**
 * Share of the sun a face takes, from the first `facing` on: the cosine of its
 * angle to the sun. Upright walls never pass 0.55, so the lightest shade belongs
 * to roofs and terraces however the board is turned.
 */
export const STEPS = [
  { facing: -1, light: 0 },
  { facing: -0.2, light: 0.7 },
  { facing: 0.62, light: 1 },
] as const;
/** Half the width of the change between two shades: it keeps their edge smooth. */
const EDGE = 0.04;

export function sunlight(facing: number) {
  let light: number = STEPS[0].light;
  for (const step of STEPS.slice(1))
    light +=
      (step.light - light) *
      THREE.MathUtils.smoothstep(
        facing,
        step.facing - EDGE,
        step.facing + EDGE,
      );
  return light;
}

const TEXELS = 64;

function shades() {
  const data = new Uint8Array(TEXELS);
  for (let texel = 0; texel < TEXELS; texel++)
    data[texel] = Math.round(sunlight(((texel + 0.5) / TEXELS) * 2 - 1) * 255);
  const texture = new THREE.DataTexture(data, TEXELS, 1, THREE.RedFormat);
  // Interpolated: hard texels would leave stairs along a round shape's shade.
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** `sunlight` as the gradientMap of every meshToonMaterial, shared by all. */
export const SHADES = shades();
