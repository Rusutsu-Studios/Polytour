const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
};

/** The dots of a die on a 44 by 44 square. */
export default function DiePips({
  value,
  fill,
}: {
  value: number;
  fill: string;
}) {
  return PIPS[value]?.map(([column, row]) => (
    <circle
      key={`${column}-${row}`}
      cx={10 + column * 12}
      cy={10 + row * 12}
      r="4.2"
      fill={fill}
    />
  ));
}
