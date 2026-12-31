/**
 * Frames generated pictures like every other card (docs/CARD_ART.md): the
 * subject alone, centred, always as large, on a transparent square.
 *
 *   node tools/art/card-cut.mjs out-dir name=source.png [name=source.png ...]
 *
 * A source has a transparent background. The game draws the colour of the card
 * itself, so a card shows it at once and stays sharp at any size.
 */
import { createRequire } from "node:module";

// Wrangler already brings sharp: this offline tool adds no dependency.
const wrangler = createRequire(
  createRequire(import.meta.url).resolve("wrangler/package.json"),
);
const sharp = createRequire(wrangler.resolve("miniflare"))("sharp");

/** Exported size, and the part of it the longest side of a subject fills. */
const SIZE = 480;
const LONGEST = Math.round(SIZE * 0.86);
/** Generated pictures are almost opaque or almost clear: make them truly so. */
const CLEAR = 3;
const OPAQUE = 250;

const [out, ...cards] = process.argv.slice(2);
if (!out || !cards.length)
  throw new Error("Usage: card-cut.mjs out-dir name=source.png ...");

async function cut(name, source) {
  const { data, info } = await sharp(source)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  let [left, top, right, bottom] = [width, height, 0, 0];
  let clear = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4 + 3;
      if (data[at] <= CLEAR) {
        data[at] = 0;
        clear++;
        continue;
      }
      if (data[at] >= OPAQUE) data[at] = 255;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (clear < (width * height) / 10)
    throw new Error(`${name}: ${source} has no transparent background`);
  const framed = await sharp(data, { raw: info })
    .extract({
      left,
      top,
      width: right - left + 1,
      height: bottom - top + 1,
    })
    .resize({ width: LONGEST, height: LONGEST, fit: "inside" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const x = Math.round((SIZE - framed.info.width) / 2);
  const y = Math.round((SIZE - framed.info.height) / 2);
  const saved = await sharp(framed.data)
    .extend({
      left: x,
      right: SIZE - framed.info.width - x,
      top: y,
      bottom: SIZE - framed.info.height - y,
      background: "#0000",
    })
    .webp({ quality: 84, alphaQuality: 90, effort: 6 })
    .toFile(`${out}/${name}.webp`);
  return `${name} ${Math.round(saved.size / 1024)} kB`;
}

console.log(
  (
    await Promise.all(
      cards.map((card) => {
        const split = card.indexOf("=");
        return cut(card.slice(0, split), card.slice(split + 1));
      }),
    )
  ).join("\n"),
);
