/**
 * Cuts the clothes out of a generated notice scene and saves them as a grey
 * layer that the game tints in any player's colour (docs/CARD_ART.md).
 *
 *   node tools/art/clothes-layer.mjs out.webp source.png
 *
 * The clothes, or the ribbon of the cup, are the only royal blue in the scene.
 */
import { createRequire } from "node:module";

// Wrangler already brings sharp: this offline tool adds no dependency.
const wrangler = createRequire(
  createRequire(import.meta.url).resolve("wrangler/package.json"),
);
const sharp = createRequire(wrangler.resolve("miniflare"))("sharp");

const [out, source] = process.argv.slice(2);
if (!out || !source)
  throw new Error("Usage: clothes-layer.mjs out.webp source.png");

/** How much more blue than red or green the cloth holds, and its share of it. */
const EXTRA = 60;
const SHARE = 0.4;
/** A smaller blue patch is no piece of clothing. */
const SPECK = 300;
/** The soft edge of the cloth, and how far around to look for what it mixes. */
const EDGE = 3;
const AROUND = 7;

const { data, info } = await sharp(source)
  .removeAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const { width, height } = info;
const size = width * height;
const color = (pixel) => [0, 1, 2].map((part) => data[pixel * 3 + part]);

const CLOTH = 1;
const SOFT = 2;
const kind = new Uint8Array(size);
for (let pixel = 0; pixel < size; pixel++) {
  const [r, g, b] = color(pixel);
  const extra = b - Math.max(r, g);
  if (extra > EXTRA && extra > b * SHARE) kind[pixel] = CLOTH;
}

/** Calls back with every pixel up to `radius` away, and its distance squared. */
function near(pixel, radius, visit) {
  const x = pixel % width;
  const y = (pixel - x) / width;
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      const far = dx * dx + dy * dy;
      if (far > radius * radius) continue;
      const [atX, atY] = [x + dx, y + dy];
      if (atX >= 0 && atY >= 0 && atX < width && atY < height)
        visit(atY * width + atX, far);
    }
}

// Patches of the same blue that are too small are left alone.
const seen = new Uint8Array(size);
for (let start = 0; start < size; start++) {
  if (kind[start] !== CLOTH || seen[start]) continue;
  const patch = [start];
  seen[start] = 1;
  for (const pixel of patch)
    near(pixel, 1, (next) => {
      if (kind[next] !== CLOTH || seen[next]) return;
      seen[next] = 1;
      patch.push(next);
    });
  if (patch.length < SPECK) for (const pixel of patch) kind[pixel] = 0;
}

const cloth = [];
const tones = [];
for (let pixel = 0; pixel < size; pixel++)
  if (kind[pixel] === CLOTH) {
    cloth.push(pixel);
    tones.push(data[pixel * 3 + 2]);
  }
if (!cloth.length) throw new Error(`${source} shows nothing in royal blue`);
const plain = tones.sort((a, b) => a - b)[Math.floor(tones.length / 2)];
const soft = [];
for (const pixel of cloth)
  near(pixel, EDGE, (next) => {
    if (kind[next]) return;
    kind[next] = SOFT;
    soft.push(next);
  });

const layer = Buffer.alloc(size * 4);
const paint = (pixel, blue, alpha) => {
  // 200 is the plain cloth: folds stay darker.
  const tone = Math.min(255, (blue / plain) * 200);
  layer.fill(tone, pixel * 4, pixel * 4 + 3);
  layer[pixel * 4 + 3] = Math.round(alpha * 255);
};
for (const pixel of cloth) paint(pixel, data[pixel * 3 + 2], 1);
// On its edge the cloth mixes with what lies behind or before it. A layer that is
// only as strong as that mix would leave a blue line around the new colour, so
// it covers all that holds more than a trace of blue.
for (const pixel of soft) {
  const inside = [0, 0, 0, 0];
  const outside = [0, 0, 0, 0];
  near(pixel, AROUND, (next, far) => {
    if (kind[next] === SOFT) return;
    const sum = kind[next] === CLOTH ? inside : outside;
    const weight = Math.exp(-far / 8);
    for (const [part, value] of color(next).entries())
      sum[part] += value * weight;
    sum[3] += weight;
  });
  const mean = (sum) => sum.slice(0, 3).map((value) => value / sum[3]);
  const blue = mean(inside);
  if (!outside[3]) {
    paint(pixel, blue[2], 1);
    continue;
  }
  const other = mean(outside);
  let along = 0;
  let length = 0;
  for (const [part, value] of color(pixel).entries()) {
    along += (value - other[part]) * (blue[part] - other[part]);
    length += (blue[part] - other[part]) ** 2;
  }
  const mix = along / Math.max(1, length);
  paint(pixel, blue[2], Math.min(1, Math.max(0, (mix - 0.08) / 0.3)));
}

const saved = await sharp(layer, { raw: { width, height, channels: 4 } })
  .webp({ quality: 88, alphaQuality: 95, effort: 6 })
  .toFile(out);
console.log(`${out}: ${saved.size} bytes, cloth tone ${plain}`);
