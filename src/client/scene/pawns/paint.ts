import * as THREE from "three";

// What each part of a piece is painted with: gloss lacquer in the player's colour,
// and trims in gold. The board and the portraits of tools/pawns share this palette.

/** The parts of a piece, in the order `pieces.bin` numbers them. */
export const SLOTS = ["own", "deep", "ivory", "gold", "dark", "glass"] as const;
export type Slot = (typeof SLOTS)[number];

/** Gold would vanish on yellow: that player's trims are copper. */
export type Metal = "gold" | "copper";
export const METALS: Readonly<
  Record<Metal, { color: string; glow: string; strength: number }>
> = {
  gold: { color: "#ffcf55", glow: "#c07800", strength: 0.16 },
  copper: { color: "#e0713a", glow: "#a03208", strength: 0.12 },
};

const hsl = { h: 0, s: 0, l: 0 };

export function metalFor(owner: string): Metal {
  const { h, s } = new THREE.Color(owner).getHSL(hsl, THREE.SRGBColorSpace);
  return h > 0.12 && h < 0.17 && s > 0.8 ? "copper" : "gold";
}

export function slotColor(slot: Slot, owner: string) {
  switch (slot) {
    case "own":
      return new THREE.Color(owner);
    case "deep": {
      const color = new THREE.Color(owner);
      const { h, s, l } = color.getHSL(hsl);
      return color.setHSL(h, s, l * 0.72);
    }
    case "ivory":
      return new THREE.Color("#fff4dd");
    case "gold":
      return new THREE.Color(METALS[metalFor(owner)].color);
    case "dark":
      return new THREE.Color("#231f33");
    case "glass":
      return new THREE.Color("#1f3f63");
    default: {
      const unknown: never = slot;
      throw new Error(`Unknown part: ${unknown}`);
    }
  }
}

/** How much light is left in a hollow, from 0 (deep inside) to 1 (in the open). */
export const hollow = (open: number) => 0.24 + 0.76 * open;
