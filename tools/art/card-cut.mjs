/**
 * Cuts the subject of a generated card picture out of its plain background and
 * frames it like every other card (docs/CARD_ART.md).
 *
 *   node tools/art/card-cut.mjs out-dir name=source.png [name=source.png ...]
 *
 * The background is one flat colour with a paler disc. The game draws both
 * itself, so a card shows its colour at once and stays sharp at any size. The
 * colours found are printed; `src/client/ui/CardArt.tsx` holds the ones to draw.
 */
import { createRequire } from "node:module";

// Wrangler already brings sharp: this offline tool adds no dependency.
const wrangler = createRequire(
  createRequire(import.meta.url).resolve("wrangler/package.json"),
);
const sharp = createRequire(wrangler.resolve("miniflare"))("sharp");

/** Exported size, and the part of it the longest side of a subject fills. */
const SIZE = 480;
const FILL = 0.86;
/** How far a background pixel may be from its flat colour. */
const NOISE = 20;
/** A hole in the subject is at least this wide, and as even as the background. */
const HOLE = 700;
const EVEN = 7;

const [out, ...cards] = process.argv.slice(2);
if (!out || !cards.length)
  throw new Error("Usage: card-cut.mjs out-dir name=source.png ...");

const median = (values) =>
  values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const hex = (color) =>
  `#${color.map((part) => part.toString(16).padStart(2, "0")).join("")}`;

async function cut(name, source) {
  const { data, info } = await sharp(source)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const size = width * height;
  const pixel = (index) => [0, 1, 2].map((part) => data[index * 3 + part]);

  // The flat colour fills the corners; the disc is the same colour, paler.
  const border = [];
  for (let x = 0; x < width; x += 4)
    for (const y of [2, 6, height - 7, height - 3])
      border.push(pixel(y * width + x));
  const flat = [0, 1, 2].map((part) => median(border.map((c) => c[part])));
  const away = (color, from, to = from) => {
    // Distance to the segment between two background colours.
    let along = 0;
    let length = 0;
    for (let part = 0; part < 3; part++) {
      along += (color[part] - from[part]) * (to[part] - from[part]);
      length += (to[part] - from[part]) ** 2;
    }
    const ratio = length ? Math.min(1, Math.max(0, along / length)) : 0;
    let distance = 0;
    for (let part = 0; part < 3; part++)
      distance +=
        (color[part] - from[part] - ratio * (to[part] - from[part])) ** 2;
    return Math.sqrt(distance);
  };
  // Walking in from each side, the disc is the first colour that lasts.
  const pale = [];
  for (let line = 0.3; line < 0.75; line += 0.02)
    for (const [start, step] of [
      [Math.round(line * height) * width, 1],
      [Math.round(line * height) * width + width - 1, -1],
      [Math.round(line * width), width],
      [Math.round(line * width) + (height - 1) * width, -width],
    ])
      for (let at = start, walked = 0; walked < width * 0.3; walked++) {
        at += step;
        const color = pixel(at);
        if (away(color, flat) < NOISE * 0.7) continue;
        const ahead = pixel(at + step * 9);
        const further = pixel(at + step * 18);
        if (away(ahead, further) < 9 && Math.min(...ahead) >= Math.min(...flat))
          pale.push(ahead);
        break;
      }
  const disc = pale.length
    ? [0, 1, 2].map((part) => median(pale.map((c) => c[part])))
    : flat;
  const near = new Uint8Array(size);
  for (let index = 0; index < size; index++)
    near[index] = away(pixel(index), flat, disc) < NOISE ? 1 : 0;

  // Background: patches that reach the border, and wide holes in the subject.
  const alpha = Buffer.alloc(size, 255);
  const seen = new Uint8Array(size);
  const queue = new Int32Array(size);
  for (let start = 0; start < size; start++) {
    if (!near[start] || seen[start]) continue;
    let end = 1;
    let edge = false;
    let uneven = 0;
    queue[0] = start;
    seen[start] = 1;
    for (let head = 0; head < end; head++) {
      const at = queue[head];
      const x = at % width;
      const y = (at - x) / width;
      uneven += away(pixel(at), flat, disc);
      if (!x || !y || x === width - 1 || y === height - 1) edge = true;
      for (const next of [
        x ? at - 1 : -1,
        x < width - 1 ? at + 1 : -1,
        y ? at - width : -1,
        y < height - 1 ? at + width : -1,
      ])
        if (next >= 0 && near[next] && !seen[next]) {
          seen[next] = 1;
          queue[end++] = next;
        }
    }
    if (edge || (end > HOLE && uneven / end < EVEN))
      for (let head = 0; head < end; head++) alpha[queue[head]] = 0;
  }

  // Specks left by the noise of the background are not part of the subject.
  seen.fill(0);
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let start = 0; start < size; start++) {
    if (!alpha[start] || seen[start]) continue;
    let end = 1;
    queue[0] = start;
    seen[start] = 1;
    for (let head = 0; head < end; head++) {
      const at = queue[head];
      const x = at % width;
      for (const next of [
        x ? at - 1 : -1,
        x < width - 1 ? at + 1 : -1,
        at - width,
        at + width,
      ])
        if (next >= 0 && next < size && alpha[next] && !seen[next]) {
          seen[next] = 1;
          queue[end++] = next;
        }
    }
    for (let head = 0; head < end; head++) {
      const at = queue[head];
      if (end < 60) {
        alpha[at] = 0;
        continue;
      }
      const x = at % width;
      const y = (at - x) / width;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }

  const cropped = {
    left,
    top,
    width: right - left + 1,
    height: bottom - top + 1,
  };
  const subject = await sharp(data, { raw: info })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();
  const longest = Math.round(SIZE * FILL);
  const framed = await sharp(subject)
    .extract(cropped)
    .resize({ width: longest, height: longest, fit: "inside" })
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
  return `${name} ${hex(flat)} ${hex(disc)} ${Math.round(saved.size / 1024)} kB`;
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
