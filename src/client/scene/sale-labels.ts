/** Tile depths of a price tag: toward the building, or over the printed rent. */
const INNER = 0.3;
const OUTER = -0.35;

/**
 * Where each price tag stands on its lot. Two tags are wider than two lots, so
 * neighbours take turns: one near the building, the next near the edge.
 */
export function saleLabelDepths(
  targets: readonly number[],
): ReadonlyMap<number, number> {
  const depths = new Map<number, number>();
  for (const tile of [...targets].sort((a, b) => a - b))
    depths.set(tile, depths.get(tile - 1) === INNER ? OUTER : INNER);
  return depths;
}
