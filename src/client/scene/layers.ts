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
  lots: -5,
  rim: -4,
  middle: -3,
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
