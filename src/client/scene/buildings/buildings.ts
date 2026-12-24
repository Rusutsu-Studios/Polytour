import type { BuildingName } from "./cities.js";

/** One building as sculpted, before an owner's colour: see tools/buildings. */
export type Building = {
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** How open each corner is, from 0 to 1. */
  readonly open: Float32Array;
  /** The part each corner belongs to, in SLOTS of paint.ts. */
  readonly slot: Uint8Array;
  readonly index: Uint16Array;
};
export type Buildings = Readonly<Record<BuildingName, Building>>;

/** Steps of `buildings.bin` in one unit of the board. */
export const STEPS = 2500;
/** Steps of a normal's figures, and of the soft shadows, in one. */
export const SHADES = 63;
/** Which buildings the file holds, in order. */
export type Heading = readonly (readonly [
  name: BuildingName,
  corners: number,
  /** Corners of all triangles. */
  uses: number,
])[];

/** Whole numbers on both sides of zero as 0, 1, 2...: small ones stay small. */
export const fold = (value: number) => (value < 0 ? -2 * value - 1 : 2 * value);
const unfold = (value: number) => (value & 1 ? -(value + 1) / 2 : value / 2);

async function unpack(file: ArrayBuffer) {
  const stream = new Blob([file])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Reads the file tools/buildings writes: gzip around the length of its heading, the
 * heading, then for each building its positions, normals, openness, parts and
 * triangles. Every kind of figure has a row of its own and holds the change from the
 * figure before, one byte wide or two, all the low bytes first: rows of small, similar
 * bytes pack into about a third.
 */
export async function readBuildings(file: ArrayBuffer): Promise<Buildings> {
  const bytes = await unpack(file);
  const length = new DataView(bytes.buffer).getUint32(0, true);
  const heading: Heading = JSON.parse(
    new TextDecoder().decode(bytes.subarray(4, 4 + length)),
  );
  let at = 4 + length;
  const buildings: Partial<Record<BuildingName, Building>> = {};
  for (const [name, corners, uses] of heading) {
    /** Undoes one row, or a pair of them, into every `step`-th place of a list. */
    const row = (
      into: { [place: number]: number },
      count: number,
      { first = 0, step = 1, wide = false, signed = false, share = 1 } = {},
    ) => {
      const spare = wide ? 16 : 24;
      let value = 0;
      for (let place = 0; place < count; place++) {
        const low = bytes[at + place];
        const high = wide ? bytes[at + count + place] << 8 : 0;
        // Back into range from the other end, as the change was written.
        const sum = (value + unfold(low | high)) << spare;
        value = signed ? sum >> spare : sum >>> spare;
        into[first + place * step] = value / share;
      }
      at += wide ? count * 2 : count;
    };
    const position = new Float32Array(corners * 3);
    const normal = new Float32Array(corners * 3);
    const open = new Float32Array(corners);
    const slot = new Uint8Array(corners);
    const index = new Uint16Array(uses);
    for (const first of [0, 1, 2])
      row(position, corners, {
        first,
        step: 3,
        wide: true,
        signed: true,
        share: STEPS,
      });
    for (const first of [0, 1, 2])
      row(normal, corners, { first, step: 3, signed: true, share: SHADES });
    row(open, corners, { share: SHADES });
    row(slot, corners);
    row(index, uses, { wide: true });
    buildings[name] = { position, normal, open, slot, index };
  }
  return buildings as Buildings;
}
