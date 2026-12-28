import * as THREE from "three";
import { isHandheld, onTelevision } from "../display.js";

// What keeps the flat things of the board apart, on every graphics card.
//
// A print lies 0.0015 units over the lot, a tenth of a pixel. That is enough as
// long as the card keeps the depth of the four samples of each pixel. The cards of
// televisions and phones paint small squares one after the other, and can be
// interrupted in the middle of a picture: they then keep one depth for the whole
// pixel. A print painted after that loses three samples out of four to the ground
// under it, and a whole row of spaces turns pale for one picture. A finer depth, or
// closer camera planes, changes nothing: the distance has to be counted in pixels.

/**
 * Moves a surface away from the eye by `steps`, or closer when negative. One step is
 * what its depth changes across one pixel, at any zoom and from any side. Only the
 * comparison of depths knows it: nothing moves on screen.
 */
const depthSteps = (steps: number) =>
  ({
    polygonOffset: true,
    polygonOffsetFactor: steps,
    polygonOffsetUnits: steps,
  }) as const;

/**
 * A ground that carries flat things. It steps back, rather than they forward: they
 * would cover the feet of the pawns and the houses. Nothing may lie close under it,
 * or it would come through on a small board, where one step is a long way.
 */
export const GROUND = depthSteps(1);
/** A flat thing on anything else: the dots of a die, the names on the sides. */
export const PRINT = depthSteps(-1);

/**
 * The board is painted from the ground up, before all that stands on it. This
 * changes nothing to a good picture, where depth settles what hides what. In one
 * that was interrupted, each thing still comes over what carries it.
 */
export const PAINT = {
  /**
   * Painted first, without the depth test, so that the base turns the test on. A card
   * that was interrupted while it painted the shadows can come back with the test off,
   * and nobody knows: in that picture the dice lose their dots and the houses sink.
   * To say off and on again is not enough. Some browsers keep what they last told the
   * card, and only tell it what is different when they paint.
   */
  test: -7,
  base: -6,
  /** The shadows on the table around the board, on a television: see `laid`. */
  table: -5.5,
  lots: -5,
  rim: -4,
  middle: -3,
  /** The shadows on a middle that is a print, on a television. */
  middleShadows: -2.5,
  prints: -2,
  /** The dots of a die, painted right after the things that stand on the board. */
  dots: 1,
  /** The base on a computer: see `basePaint`. */
  baseLast: 3,
} as const;

/**
 * When the base of the board is painted. It lies under everything, and the lots and the
 * lawn hide its whole top. A computer paints it last: the card already knows what is
 * hidden, and computes the light of the edge that shows alone.
 *
 * On the seam of the edge, the base and its rim are at the same depth. The rim shows
 * there, since it was painted over the base: painted last, the base has to be nearer.
 *
 * A television, a phone or a tablet paints it first. Their cards find what is hidden by
 * themselves, so they would gain little, and they are the ones that get interrupted: if
 * one lost its depth test on the way, a base painted last would cover the whole board.
 */
export const basePaint = () =>
  onTelevision() || isHandheld()
    ? { order: PAINT.base, depth: THREE.LessEqualDepth }
    : { order: PAINT.baseLast, depth: THREE.LessDepth };

/**
 * What a television paints after the ground and before the rest, from the back to the
 * front. Its card can lose the depth of a picture at any moment, even between two
 * triangles: whatever comes next is painted over all that is there, as if it stood in
 * front. So the last one painted has to be the one in front. In a good picture this
 * changes nothing, and on a computer or a phone nothing is asked: a card that is not
 * interrupted would only paint more, to hide it again.
 *
 * Each place on the board has its own list below: only what can hide each other from the
 * default side of the board has to be in order. painter.ts puts the pieces of one mesh in
 * order, and their triangles.
 */
const STANDING = {
  /** The marks that lie on a space, with what is printed there. */
  glow: -1.95,
  marks: -1.9,
  cards: -1.8,
  coins: -1.7,
  bars: -1.6,
  notes: -1.5,
  /** A garland hangs behind the buildings of its city. */
  masts: -1.4,
  flags: -1.3,
  cords: -1.2,
  pole: -1.1,
  buildings: -1,
  stadiumFloor: 0.1,
  stands: 0.2,
  pitch: 0.25,
  stadiumGlass: 0.3,
  accents: 0.4,
  stadium: 0.5,
  lights: 0.6,
  pennants: 0.7,
  trophy: 0.8,
  airport: 0.1,
  airportGlass: 0.2,
  airportFrame: 0.3,
  jet: 0.4,
  puffs: 0.5,
} as const;
export const standing = (
  thing: keyof typeof STANDING,
  otherwise = 0,
): number => (onTelevision() ? STANDING[thing] : otherwise);

/**
 * A see-through layer that lies on the ground, on a television. three.js paints what is
 * see-through after all that is solid: with its depth lost, a shadow on the table would
 * then cover the whole board. Told that it is solid, but mixed with what is there in the
 * same way, it gets its place in the order above.
 */
export const LAID = {
  transparent: false,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;
export const laid = () => (onTelevision() ? LAID : {});

/**
 * The body of a space, one unit wide. Its print is its top: another one under it
 * would come through. Its sides must reach the print, or what is behind it would.
 */
export function lotGeometry() {
  const geometry = new THREE.BoxGeometry();
  const normal = geometry.getAttribute("normal");
  geometry.setIndex(
    Array.from(geometry.index?.array ?? []).filter(
      (corner) => normal.getY(corner) <= 0,
    ),
  );
  geometry.clearGroups();
  return geometry;
}
