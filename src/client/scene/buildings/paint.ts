import * as THREE from "three";
import { METALS, type Metal } from "../pawns/paint.js";
import type { Building } from "./buildings.js";

// What each part of a building is painted with: natural colours with a soft light, the
// roofs and flags in the owner's colour, and a few trims in gold. The board, the city
// cards and tools/buildings share this palette.

/** The parts of a building, in the order `buildings.bin` numbers them. */
export const SLOTS = [
  "own",
  "deep",
  "wall",
  "marble",
  "stone",
  "sand",
  "brick",
  "wood",
  "dark",
  "night",
  "basalt",
  "glass",
  "gold",
  "leaf",
  "pine",
  "bloom",
  "water",
  "foam",
  "patina",
  "steel",
  "road",
  "iron",
  "lamp",
  "spray",
] as const;
export type Slot = (typeof SLOTS)[number];

/** Colour, then how much it shines: matte walls, satin roofs, glass. */
const PAINTS: Readonly<
  Record<Exclude<Slot, "own" | "deep" | "gold">, readonly [string, number]>
> = {
  wall: ["#fff3e2", 0.12],
  marble: ["#f3cfc3", 0.14],
  stone: ["#dccbb2", 0.1],
  sand: ["#efc98c", 0.12],
  brick: ["#c2583c", 0.14],
  wood: ["#8d5a3a", 0.2],
  dark: ["#33283d", 0.2],
  night: ["#41547a", 0.6],
  basalt: ["#8b7672", 0.12],
  glass: ["#3f7fb0", 0.9],
  leaf: ["#6fb23c", 0.12],
  pine: ["#33804a", 0.12],
  bloom: ["#ff9fc0", 0.2],
  water: ["#35b9e4", 0.9],
  foam: ["#eafaff", 0.5],
  patina: ["#5fb79b", 0.35],
  steel: ["#b4c2d0", 0.7],
  road: ["#7a7c88", 0.1],
  iron: ["#b98662", 0.25],
  lamp: ["#ffdf84", 0.6],
  spray: ["#f4fdff", 0.4],
};
const OWNER_GLOSS = 0.35;
/** The second shade of the owner's colour: doors, ridges, awnings. */
const DEEP = 0.72;
/** A jet of water takes the blue of its lake at its foot, over this height. */
const LAKE = new THREE.Color("#8fd6ef");
const SPRAY = { foot: 0.06, height: 0.46 } as const;

/** Hollows turn a little violet instead of grey. */
const VIOLET = new THREE.Color("#6d5a86").multiplyScalar(2.2);
const DARKEST = 0.36;

export type Paint = {
  /** Linear colour of each corner. An owner's part is white, to be multiplied. */
  readonly color: Float32Array;
  /**
   * Three shares for each corner: whether it takes the owner's colour, whether it is
   * metal, and how much it shines.
   */
  readonly look: Float32Array;
};

/** Paints a building, darker in its hollows, before anyone owns it. */
export function paint({ position, open, slot }: Building): Paint {
  const color = new Float32Array(slot.length * 3);
  const look = new Float32Array(slot.length * 3);
  const mixed = new THREE.Color();
  const table = SLOTS.map((name) => {
    const own = name === "own" || name === "deep";
    const metal = name === "gold";
    const [flat, gloss] =
      own || metal ? ["#ffffff", metal ? 1 : OWNER_GLOSS] : PAINTS[name];
    const base = new THREE.Color(flat as string);
    if (name === "deep") base.multiplyScalar(DEEP);
    return { name, base, own, metal, gloss: gloss as number };
  });
  for (let corner = 0; corner < slot.length; corner++) {
    const { name, base, own, metal, gloss } = table[slot[corner]];
    mixed.copy(base);
    if (name === "spray") {
      const rise = (position[corner * 3 + 1] - SPRAY.foot) / SPRAY.height;
      mixed.copy(LAKE).lerp(base, THREE.MathUtils.clamp(rise, 0, 1));
    }
    const free = Math.min(1, open[corner] * 1.12);
    const light = DARKEST + (1 - DARKEST) * free;
    const tint = (1 - light) * 0.35;
    color[corner * 3] = mixed.r * light * (1 - tint + tint * VIOLET.r);
    color[corner * 3 + 1] = mixed.g * light * (1 - tint + tint * VIOLET.g);
    color[corner * 3 + 2] = mixed.b * light * (1 - tint + tint * VIOLET.b);
    look.set([own ? 1 : 0, metal ? 1 : 0, gloss * free], corner * 3);
  }
  return { color, look };
}

/** What multiplies the colour of the metal parts. */
export const metalColor = (metal: Metal) =>
  new THREE.Color(METALS[metal].color);
/** A metal sends back its own reflection, and some of the light a paint would. */
export const METAL_SHARES = { mirror: 0.62, paint: 0.55 } as const;
/** A shine is spread out where a face turns within a few pixels: it would sparkle. */
export const CALM = 6;
