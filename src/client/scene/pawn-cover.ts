import {
  CAMERA_OFFSET,
  CORNER_NAME,
  isCorner,
  LOT_DEPTH,
  nameLineZ,
  priceBandZ,
  tileCenter,
  tilePoint,
  type Vec2,
} from "./board-layout.js";
import { type PawnPlace, pawnScale, pawnSpot } from "./pawn-places.js";

// What a pawn hides. A waiting pawn is see-through, and more so where it stands
// before something to read.

/**
 * The body of a piece before scaling: heights and half width. The low ones are
 * wider and the tall ones thinner; this is what the twelve cover on average.
 */
const BODY = { from: 0.1, to: 0.8, half: 0.13, steps: 8 } as const;
/**
 * The edge of a piece over one digit does not count: this share of the body does,
 * less of it over the name of a corner, a line lower than a pawn is tall.
 */
const HIDING = { print: 0.2, name: 0.08 } as const;
/** A pawn seen from low down reaches over this many spaces beside its own. */
const REACH = 3;
/** Height of the camera over the board, as an angle, before any tilt. */
const ELEVATION = Math.atan2(
  CAMERA_OFFSET[1],
  Math.hypot(CAMERA_OFFSET[0], CAMERA_OFFSET[2]),
);

/** Something printed on a space: its middle and half its size, tile-local. */
type Print = { readonly at: Vec2; readonly half: Vec2 };
/** The word on Start's arrow, then the salary under the bank. */
const START_PRINTS: readonly Print[] = [
  { at: [-0.15 * LOT_DEPTH, -0.26 * LOT_DEPTH], half: [0.42, 0.09] },
  { at: [-0.24 * LOT_DEPTH, 0], half: [0.28, 0.08] },
];
/** Half the room the letters take on the upright name of a corner. */
const CORNER_LETTERS: Vec2 = [0.68, 0.1];

function prints(tile: number): readonly Print[] {
  if (tile === 0) return START_PRINTS;
  if (isCorner(tile)) return [];
  return [
    // The amount, or the name of a Surprise space.
    { at: [0, priceBandZ(tile)], half: [0.42, 0.15] },
    { at: [0, nameLineZ(tile)], half: [0.4, 0.1] },
  ];
}

/** Whether a point of the board lies on something printed on a space. */
function isPrinted(tile: number, [x, z]: Vec2) {
  const [middleX, middleZ] = tileCenter(tile);
  const [alongX, alongZ] = tilePoint(tile, 1, 0);
  const along =
    (x - middleX) * (alongX - middleX) + (z - middleZ) * (alongZ - middleZ);
  const [inwardX, inwardZ] = tilePoint(tile, 0, 1);
  const inward =
    (x - middleX) * (inwardX - middleX) + (z - middleZ) * (inwardZ - middleZ);
  return prints(tile).some(
    ({ at, half }) =>
      Math.abs(along - at[0]) < half[0] && Math.abs(inward - at[1]) < half[1],
  );
}

/**
 * Whether a pawn stands before a printed name or amount, or before the name of
 * a corner, as the camera sees the board turned by `yaw` and tilted by `pitch`.
 */
export function hidesPrint(
  index: number,
  place: PawnPlace,
  yaw = 0,
  pitch = 0,
): boolean {
  const [x, z] = pawnSpot(index, place);
  const scale = pawnScale(place.count);
  const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
  const elevation = ELEVATION + pitch;
  const near = Array.from(
    { length: REACH * 2 + 1 },
    (_, step) => (index + step - REACH + 32) % 32,
  );
  // The upright names, from the feet of the pawn: to the right, then up.
  const names = near
    .filter((tile) => isCorner(tile) && tile !== 0)
    .map((tile): Vec2 => {
      const [cornerX, cornerZ] = tileCenter(tile);
      const [dx, dz] = [cornerX - x, cornerZ - z];
      const [viewX, viewZ] = [dx * cos + dz * sin, dz * cos - dx * sin];
      return [
        (viewX - viewZ) / Math.SQRT2,
        (-(viewX + viewZ) / Math.SQRT2) * Math.sin(elevation) +
          CORNER_NAME.lift * Math.cos(elevation) -
          CORNER_NAME.drop[tile],
      ];
    });
  let onPrint = 0;
  let onName = 0;
  for (let step = 0; step <= BODY.steps; step++) {
    const high =
      (BODY.from + ((BODY.to - BODY.from) * step) / BODY.steps) * scale;
    // The camera looks along a diagonal: a point covers the ground behind it.
    const behind = high / Math.tan(elevation) / Math.SQRT2;
    const up = high * Math.cos(elevation);
    for (const across of [-1, 0, 1]) {
      const right = across * BODY.half * scale;
      const [viewX, viewZ] = [
        right / Math.SQRT2 - behind,
        -right / Math.SQRT2 - behind,
      ];
      const ground: Vec2 = [
        x + viewX * cos - viewZ * sin,
        z + viewX * sin + viewZ * cos,
      ];
      onPrint += Number(near.some((tile) => isPrinted(tile, ground)));
      onName += Number(
        names.some(
          ([nameX, nameY]) =>
            Math.abs(right - nameX) < CORNER_LETTERS[0] &&
            Math.abs(up - nameY) < CORNER_LETTERS[1],
        ),
      );
    }
  }
  const all = 3 * (BODY.steps + 1);
  // Seen from lower down, a pawn covers more ground: less of it hides as much.
  const reach = Math.max(1, Math.tan(ELEVATION) / Math.tan(elevation));
  return onPrint / all > HIDING.print / reach || onName / all > HIDING.name;
}
