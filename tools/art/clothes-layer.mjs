/**
 * Cuts one piece of clothing out of a generated notice scene and saves it as a
 * grey layer that the game tints in any player's colour (docs/CARD_ART.md).
 *
 *   node tools/art/clothes-layer.mjs out.webp source.webp other.webp [...]
 *   node tools/art/clothes-layer.mjs out.webp source.webp --blue [--ribbon]
 *
 * With several images, the clothes are what changes between the scene and its
 * other colours. With `--blue`, they are the only royal blue in the scene.
 * `--ribbon` is for satin: one piece whose reflections are too pale to pass for
 * blue. It takes everything the piece encloses, and nothing outside it.
 */
import { createRequire } from "node:module";

// Wrangler already brings sharp: this offline tool adds no dependency.
const wrangler = createRequire(
  createRequire(import.meta.url).resolve("wrangler/package.json"),
);
const sharp = createRequire(wrangler.resolve("miniflare"))("sharp");

const [out, source, ...rest] = process.argv.slice(2);
const blue = rest.includes("--blue");
const ribbon = rest.includes("--ribbon");
const others = rest.filter((file) => !file.startsWith("--"));
if (!out || !source || (!blue && !others.length))
  throw new Error("Usage: clothes-layer.mjs out.webp source.webp other.webp");

const read = (file) =>
  sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const scene = await read(source);
const { width, height } = scene.info;
const compared = await Promise.all(others.map(read));
const size = width * height;
const at = (image, pixel, channel) => image.data[pixel * 3 + channel];

const ramp = (value, from, to) =>
  Math.min(1, Math.max(0, (value - from) / (to - from)));

/** How surely each pixel belongs to the clothes, from 0 to 1. */
const sure = new Float32Array(size);
/** What lies in front of the clothes and keeps its own colour, from 0 to 1. */
const front = new Float32Array(size);
for (let pixel = 0; pixel < size; pixel++) {
  if (blue) {
    const [r, g, b] = [0, 1, 2].map((channel) => at(scene, pixel, channel));
    // Bright reflections stand out by how much blue they hold, and folds in the
    // shade by its share.
    const extra = b - Math.max(r, g);
    sure[pixel] = Math.max(
      ramp(extra, 40, 85),
      ramp(extra / Math.max(1, b), 0.36, 0.5) * ramp(b, 25, 50),
    );
    front[pixel] = ramp(r - b, -60, -20) * ramp(r, 90, 140);
    continue;
  }
  let difference = 0;
  for (const image of compared)
    for (let channel = 0; channel < 3; channel++)
      difference = Math.max(
        difference,
        Math.abs(at(scene, pixel, channel) - at(image, pixel, channel)),
      );
  sure[pixel] = Math.min(1, Math.max(0, (difference - 60) / 30));
}

/** The largest or smallest value around each pixel. */
function spread(values, radius, pick) {
  const pass = (from, step, count, stride, lines) => {
    const to = new Float32Array(size);
    for (let line = 0; line < lines; line++)
      for (let index = 0; index < count; index++) {
        let value = from[line * stride + index * step];
        for (let near = -radius; near <= radius; near++) {
          const place = index + near;
          if (place >= 0 && place < count)
            value = pick(value, from[line * stride + place * step]);
        }
        to[line * stride + index * step] = value;
      }
    return to;
  };
  const rows = pass(values, 1, width, width, height);
  return pass(rows, width, height, 1, width);
}
// Redrawn outlines elsewhere are a few pixels thin: opening removes them. Then
// closing fills the seams and buttons inside the clothes.
const solid = spread(spread(sure, 3, Math.min), 5, Math.max);
const filled = spread(spread(solid, 9, Math.max), 9, Math.min);
const inside = spread(spread(filled, 2, Math.min), 0, Math.max);

/** The pixels joined to the first ones without crossing a closed one. */
function flood(starts, open) {
  const reached = new Uint8Array(size);
  const queue = starts.filter((pixel) => open(pixel));
  for (const pixel of queue) reached[pixel] = 1;
  while (queue.length) {
    const pixel = queue.pop();
    const x = pixel % width;
    for (const near of [
      x > 0 ? pixel - 1 : -1,
      x < width - 1 ? pixel + 1 : -1,
      pixel - width,
      pixel + width,
    ])
      if (near >= 0 && near < size && !reached[near] && open(near)) {
        reached[near] = 1;
        queue.push(near);
      }
  }
  return reached;
}
if (ribbon) {
  // A pale sky holds a little blue too, but never as much as satin.
  const satin = flood(
    [...sure.keys()].filter((pixel) => solid[pixel] > 0.95),
    (pixel) => solid[pixel] > 0.5,
  );
  const border = [...sure.keys()].filter((pixel) => {
    const [x, y] = [pixel % width, Math.floor(pixel / width)];
    return x === 0 || y === 0 || x === width - 1 || y === height - 1;
  });
  const outside = flood(border, (pixel) => !satin[pixel]);
  // Only the last two pixels before the background keep their soft edge.
  const edge = spread(Float32Array.from(outside), 2, Math.max);
  for (let pixel = 0; pixel < size; pixel++) {
    if (outside[pixel]) solid[pixel] = 0;
    if (edge[pixel]) continue;
    sure[pixel] = solid[pixel] = inside[pixel] = 1;
    front[pixel] = 0;
  }
}

const channel = blue ? 2 : 0;
const tones = [];
for (let pixel = 0; pixel < size; pixel++)
  if (inside[pixel] > 0.9 && sure[pixel] > 0.9)
    tones.push(at(scene, pixel, channel));
tones.sort((a, b) => a - b);
const cloth = tones[Math.floor(tones.length / 2)];

const layer = Buffer.alloc(size * 4);
for (let pixel = 0; pixel < size; pixel++) {
  // 200 is the plain cloth: folds stay darker and highlights lighter.
  const tone = Math.min(255, (at(scene, pixel, channel) / cloth) * 200);
  const alpha =
    Math.min(solid[pixel], Math.max(sure[pixel], inside[pixel])) *
    (1 - front[pixel]);
  layer.fill(tone, pixel * 4, pixel * 4 + 3);
  layer[pixel * 4 + 3] = Math.round(alpha * 255);
}
const saved = await sharp(layer, { raw: { width, height, channels: 4 } })
  .webp({ quality: 88, alphaQuality: 90, effort: 6 })
  .toFile(out);
console.log(`${out}: ${saved.size} bytes, cloth tone ${cloth}`);
