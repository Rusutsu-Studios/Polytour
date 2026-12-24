/**
 * Reads a picture without a browser, for the unit tests and tools/buildings: only the
 * plain kind `reflections.png` is, eight bits for each of red, green, blue and alpha.
 */
export async function readPng(file: ArrayBuffer) {
  const view = new DataView(file);
  const parts: ArrayBuffer[] = [];
  let [width, height] = [0, 0];
  // A signature of eight bytes, then the chunks: length, name, content, checksum.
  for (let at = 8; at < file.byteLength; ) {
    const length = view.getUint32(at);
    const name = new TextDecoder().decode(file.slice(at + 4, at + 8));
    if (name === "IHDR") {
      width = view.getUint32(at + 8);
      height = view.getUint32(at + 12);
      if (view.getUint32(at + 16) !== 0x08060000 || view.getUint8(at + 20))
        throw new Error("Only plain RGBA pictures can be read here.");
    }
    if (name === "IDAT") parts.push(file.slice(at + 8, at + 8 + length));
    at += length + 12;
  }
  const stream = new Blob(parts)
    .stream()
    .pipeThrough(new DecompressionStream("deflate"));
  const lines = new Uint8Array(await new Response(stream).arrayBuffer());
  const pixels = new Uint8Array(width * height * 4);
  const row = width * 4;
  for (let y = 0; y < height; y++) {
    const from = y * (row + 1);
    // Every line says how it differs from its neighbours.
    const filter = lines[from];
    for (let x = 0; x < row; x++) {
      const to = y * row + x;
      const left = x < 4 ? 0 : pixels[to - 4];
      const above = y ? pixels[to - row] : 0;
      const corner = y && x >= 4 ? pixels[to - row - 4] : 0;
      const guess = [
        0,
        left,
        above,
        (left + above) >> 1,
        nearest(left, above, corner),
      ][filter];
      pixels[to] = lines[from + 1 + x] + guess;
    }
  }
  return { width, height, pixels };
}

/** The neighbour closest to left + above - corner. */
function nearest(left: number, above: number, corner: number) {
  const [a, b, c] = [
    Math.abs(above - corner),
    Math.abs(left - corner),
    Math.abs(left + above - 2 * corner),
  ];
  if (a <= b && a <= c) return left;
  return b <= c ? above : corner;
}
