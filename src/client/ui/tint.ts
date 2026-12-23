/** Turns a grey clothing layer, where plain cloth is 200, into one colour. */
export function tintMatrix(color: string) {
  const row = (start: number) =>
    ((Number.parseInt(color.slice(start, start + 2), 16) / 200) * 1.1).toFixed(
      3,
    );
  return `${row(1)} 0 0 0 0 ${row(3)} 0 0 0 0 ${row(5)} 0 0 0 0 0 0 0 1 0`;
}
