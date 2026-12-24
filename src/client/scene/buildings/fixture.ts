import * as THREE from "three";
import reflections from "../pawns/reflections.png?inline";
import inline from "./buildings.bin?inline";
import { type Building, readBuildings } from "./buildings.js";
import { SLOTS, type Slot } from "./paint.js";
import { readLight } from "./picture.js";
import { readPng } from "./png.js";

const fileOf = (address: string) =>
  Uint8Array.from(atob(address.slice(address.indexOf(",") + 1)), (byte) =>
    byte.charCodeAt(0),
  ).buffer;

/** The buildings for a unit test, which has no server to fetch them from. */
export const testBuildings = () => readBuildings(fileOf(inline));

/** The light that falls on them. */
export async function testLight() {
  const { width, height, pixels } = await readPng(fileOf(reflections));
  return readLight(pixels, width, height);
}

export type Block = {
  readonly slot: Slot;
  readonly size: readonly [number, number, number];
  readonly at: readonly [number, number, number];
};

/** A plain building made of blocks, in full light. */
export function blocks(list: readonly Block[]): Building {
  const position: number[] = [];
  const normal: number[] = [];
  const slot: number[] = [];
  const index: number[] = [];
  for (const block of list) {
    const box = new THREE.BoxGeometry(...block.size).translate(...block.at);
    const first = slot.length;
    const points = box.getAttribute("position");
    position.push(...points.array);
    normal.push(...box.getAttribute("normal").array);
    for (let corner = 0; corner < points.count; corner++)
      slot.push(SLOTS.indexOf(block.slot));
    for (const corner of box.index?.array ?? []) index.push(first + corner);
  }
  return {
    position: Float32Array.from(position),
    normal: Float32Array.from(normal),
    open: new Float32Array(slot.length).fill(1),
    slot: Uint8Array.from(slot),
    index: Uint16Array.from(index),
  };
}

/** One small block of each finish, side by side across the view of the board. */
export const FINISHES = [
  { slot: "wall", x: -0.3 },
  { slot: "own", x: -0.1 },
  { slot: "gold", x: 0.1 },
  { slot: "glass", x: 0.3 },
] as const;
export const finishes = () =>
  blocks(
    FINISHES.map(({ slot, x }) => ({
      slot,
      size: [0.16, 0.16, 0.16],
      at: [x, 0.08, -x],
    })),
  );
