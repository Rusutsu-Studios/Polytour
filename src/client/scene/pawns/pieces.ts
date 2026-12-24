import * as THREE from "three";
import type { PawnId } from "../../../shared/board/index.js";
import { hollow, SLOTS, slotColor } from "./paint.js";

/** One piece as sculpted, before a player's colour: see tools/pawns. */
export type Piece = {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** How open each point is, from 0 to 1. */
  readonly open: Float32Array;
  /** The part each point belongs to, in SLOTS. */
  readonly slot: Uint8Array;
  readonly index: Uint16Array;
};
export type Pieces = Readonly<Record<PawnId, Piece>>;

/** Steps of `pieces.bin` in one unit of the board. */
export const STEPS = 20_000;
/** Where a piece lies in the file, in the order of its heading. */
export type Heading = readonly (readonly [
  id: PawnId,
  points: number,
  corners: number,
])[];

/**
 * Reads the file tools/pawns writes: the length of its heading, the heading, then
 * for each piece its positions, corners, normals, openness and parts.
 */
export function readPieces(file: ArrayBuffer): Pieces {
  const length = new DataView(file).getUint32(0, true);
  const heading: Heading = JSON.parse(
    new TextDecoder().decode(new Uint8Array(file, 4, length)),
  );
  let at = 4 + length;
  const pieces: Partial<Record<PawnId, Piece>> = {};
  for (const [id, points, corners] of heading) {
    const take = (bytes: number) => {
      at += bytes;
      return file.slice(at - bytes, at);
    };
    const position = new Int16Array(take(points * 6));
    const index = new Uint16Array(take(corners * 2));
    const normal = new Int8Array(take(points * 3));
    const open = new Uint8Array(take(points));
    const slot = new Uint8Array(take(points));
    pieces[id] = {
      position: Float32Array.from(position, (step) => step / STEPS),
      normal: Float32Array.from(normal, (step) => step / 127),
      open: Float32Array.from(open, (step) => step / 255),
      slot,
      index,
    };
  }
  return pieces as Pieces;
}

/**
 * A piece in its player's colour, as one mesh. `color` is the paint, darker in the
 * hollows; where `metal` is 1 the gold comes from the reflections instead, and
 * `color` only tells how much light reaches it.
 */
export function pieceGeometry(piece: Piece, owner: string) {
  const paints = SLOTS.map((slot) => slotColor(slot, owner));
  const metal = SLOTS.indexOf("gold");
  const color = new Float32Array(piece.position.length);
  const metals = new Float32Array(piece.slot.length);
  for (const [point, slot] of piece.slot.entries()) {
    const light = hollow(piece.open[point]);
    if (slot === metal) {
      metals[point] = 1;
      color.fill(light, point * 3, point * 3 + 3);
    } else {
      const { r, g, b } = paints[slot];
      color.set([r * light, g * light, b * light], point * 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(piece.position, 3),
  );
  geometry.setAttribute("normal", new THREE.BufferAttribute(piece.normal, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  geometry.setAttribute("metal", new THREE.BufferAttribute(metals, 1));
  geometry.setIndex(new THREE.BufferAttribute(piece.index, 1));
  return geometry;
}
