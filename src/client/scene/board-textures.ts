import * as THREE from "three";
import { type BoardRule, ECONOMY, getBoard } from "../../shared/board/index.js";
import type { KeepCard, Seat } from "../../shared/engine/index.js";
import type { Locale } from "../i18n.js";
import {
  PLAYER_COLORS,
  PLAYER_INKS,
  PLAYER_TEXTS,
  tileColor,
  tileName,
} from "../ui/board-display.js";
import { CARD_GROUND, cardSubject, SURPRISE_CARDS } from "../ui/CardArt.js";
import {
  BUILDING_BAND,
  LAWN_HALF,
  LOT_DEPTH,
  LOT_WIDTH,
  PAWN_BAND,
  PRICE_BAND,
  STAR,
  START_BANK_PRINT,
  screenTop,
} from "./board-layout.js";
import type { SurprisePictures } from "./surprise-pictures.js";
import {
  AVENUE_HALF_WIDTH,
  AVENUE_START,
  avenuePoint,
  CAROUSEL,
  cornerDirection,
  FERRIS_WHEEL,
  FLOWER_BEDS,
  HELIPAD,
  lawnPoint,
  PLAZA_RADIUS,
  PLOT_DEPTH,
  PLOT_INSET,
  PLOT_WIDTH,
  POND,
  RING_HALF_WIDTH,
  RING_RADIUS,
  TOWN_HALF,
  TOWN_SCALE,
  TURNING_CIRCLE,
  TURNING_CIRCLE_PAVED,
  townPlots,
} from "./town-layout.js";
import { sendEarly } from "./uploads.js";

// Printed board art, painted once per change into canvas textures. Every
// canvas keeps one density on both axes so letters are never stretched.

export const PIXELS_PER_UNIT = 300;
export const INK = "#1d3a46";
export const PAPER = "#fdfaf3";
const DISPLAY_FONT =
  "'Segoe UI Black', 'Arial Black', 'Segoe UI', system-ui, sans-serif";
const LABEL_FONT = "'Segoe UI', 'Trebuchet MS', system-ui, sans-serif";

type Context = CanvasRenderingContext2D;

export function canvasTexture(
  width: number,
  height: number,
  paint: (context: Context) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context) {
    context.textAlign = "center";
    context.textBaseline = "middle";
    paint(context);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  sendEarly(texture);
  return texture;
}

const mixA = new THREE.Color();
const mixB = new THREE.Color();
export function mix(color: string, other: string, amount: number) {
  return `#${mixA.set(color).lerp(mixB.set(other), amount).getHexString()}`;
}
/** Road markings stay close to the asphalt so they never compete with the tiles. */
const ASPHALT = "#86929a";
const ROAD_PAINT = mix(ASPHALT, "#eef1ea", 0.9);

/** Board prints use the compact amounts of a printed board: 350K, 1,2M. */
export function boardAmount(value: number, locale: Locale) {
  const format = (amount: number, digits: number) =>
    new Intl.NumberFormat(locale === "fr" ? "fr-CH" : "en-GB", {
      maximumFractionDigits: digits,
    }).format(amount);
  if (Math.abs(value) >= 1_000_000) return `${format(value / 1_000_000, 2)}M`;
  if (Math.abs(value) >= 1000) return `${format(value / 1000, 1)}K`;
  return format(value, 0);
}

/** Digits of a rent due, and of the price of a free lot, in print pixels. */
export const RENT_SIZE = 124;
/** Rents are printed in ivory on their owner's colour. */
const PRICE_SIZE = 96;
/** The unit after a printed amount is smaller, which leaves room for digits. */
const UNIT_SCALE = 0.68;

/** An amount in large digits followed by its smaller unit, centred on x. */
function figureText(
  context: Context,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
) {
  const unit = /[KM]$/.exec(text)?.[0] ?? "";
  const digits = unit ? text.slice(0, -1) : text;
  const font = (scale: number) => `900 ${scale}px ${DISPLAY_FONT}`;
  const measure = (value: string, scale: number) => {
    context.font = font(scale);
    return context.measureText(value).width;
  };
  const widthAt = (scale: number) =>
    measure(digits, scale) + (unit ? measure(unit, scale * UNIT_SCALE) : 0);
  const scale = Math.min(size, (size * maxWidth) / widthAt(size));
  const left = x - widthAt(scale) / 2;
  context.save();
  context.textAlign = "left";
  // Digits and unit share one baseline.
  context.textBaseline = "alphabetic";
  const baseline = y + scale * 0.355;
  const split = left + measure(digits, scale);
  context.fillText(digits, left, baseline);
  if (unit) {
    context.font = font(scale * UNIT_SCALE);
    context.fillText(unit, split, baseline);
  }
  context.restore();
}

/** Largest font size up to `size` that fits `text` within `maxWidth`. */
function fitText(
  context: Context,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  size: number,
  weight: number,
  family: string,
  minimum = size * 0.55,
) {
  let current = size;
  context.font = `${weight} ${current}px ${family}`;
  while (current > minimum && context.measureText(text).width > maxWidth) {
    current -= 2;
    context.font = `${weight} ${current}px ${family}`;
  }
  context.fillText(text, x, y, maxWidth);
}

/** Vivid pennant colors for festival garlands. */
export const FESTIVAL_COLORS = [
  "#ff4a3d",
  "#ffcf26",
  "#1fa8ff",
  "#6fd13a",
  "#ff5fc4",
  "#ff8f1f",
] as const;

/** Seeded noise, so a lot repaints identically whenever its print changes. */
export function noise(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Fine grain over a smooth surface: concrete, stucco, sand or plaster. */
function speckle(
  context: Context,
  seed: number,
  width: number,
  height: number,
  light: string,
  dark: string,
  y = 0,
) {
  const next = noise(seed);
  const count = Math.round(width * height * 0.005);
  for (let grain = 0; grain < count; grain++) {
    context.fillStyle = next() < 0.5 ? light : dark;
    const size = 1 + next() * 2.4;
    context.fillRect(next() * width, y + next() * height, size, size);
  }
}

/** Light smooth concrete: the price strips and the special squares. */
const CONCRETE = "#eeecf0";
/** The pavement in front of the lots, a shade darker than the price strips. */
const PAVEMENT = "#d3cdd9";

function paintConcrete(
  context: Context,
  seed: number,
  width: number,
  height: number,
  y = 0,
  base = CONCRETE,
) {
  context.fillStyle = base;
  context.fillRect(0, y, width, height);
  const [light, dark] = [mix(base, "#ffffff", 0.75), mix(base, INK, 0.07)];
  speckle(context, seed, width, height, light, dark, y);
}

type Point = readonly [number, number];

/** A raised paving stone: lit along its top edge, shaded along its lower one. */
function stone(context: Context, path: () => void, face: string) {
  context.save();
  context.fillStyle = mix(face, INK, 0.09);
  context.translate(1.5, 2);
  path();
  context.fill();
  context.fillStyle = mix(face, "#ffffff", 0.32);
  context.translate(-2.5, -3);
  path();
  context.fill();
  context.restore();
  context.fillStyle = face;
  path();
  context.fill();
}

function rect(
  context: Context,
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 3,
) {
  return () => {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
  };
}

function polygon(context: Context, points: readonly Point[]) {
  return () => {
    context.beginPath();
    for (const [x, y] of points) context.lineTo(x, y);
    context.closePath();
  };
}

/**
 * The joints between stones: only a little deeper than the stones, so the
 * pattern stays a texture and never competes with names and prices. Pavements
 * in the lightest colors (orange, yellow, teal, pink) pass a `depth` so their
 * joints read as clearly as the others.
 */
function joint(color: string, depth = 0) {
  return mix(mix(PAPER, color, 0.64 + depth), INK, 0.05 + depth / 2);
}

/** One stone's face in the country's color, varied from stone to stone. */
function face(color: string, next: () => number, light = 0.44, spread = 0.05) {
  return mix(PAPER, color, light + next() * spread);
}

type Pavement = (
  context: Context,
  color: string,
  width: number,
  height: number,
  next: () => number,
) => void;

/**
 * Smooth concrete slabs: flat faces with a fine grain and thin saw-cut joints,
 * offset by `stagger` from one row to the next.
 */
function concreteSlabs(
  slabWidth: number,
  slabHeight: number,
  stagger: number,
): Pavement {
  return (context, color, width, height, next) => {
    const base = mix(PAPER, color, 0.52);
    context.fillStyle = base;
    context.fillRect(0, 0, width, height);
    speckle(
      context,
      Math.floor(next() * 0xffffffff),
      width,
      height,
      mix(base, "#ffffff", 0.24),
      mix(base, INK, 0.08),
    );
    const cut = mix(base, INK, 0.2);
    const lip = mix(base, "#ffffff", 0.45);
    for (let row = 0; row * slabHeight < height; row++) {
      const y = row * slabHeight;
      for (let x = row % 2 ? -stagger : 0; x < width; x += slabWidth) {
        // Each slab is poured a shade apart, as real concrete is.
        context.fillStyle = next() < 0.5 ? "#ffffff12" : "#1d3a460c";
        context.fillRect(x, y, slabWidth, slabHeight);
        context.fillStyle = cut;
        context.fillRect(x - 1, y, 2.5, slabHeight);
        context.fillStyle = lip;
        context.fillRect(x + 1.5, y, 1.5, slabHeight);
      }
      context.fillStyle = cut;
      context.fillRect(0, y - 1, width, 2.5);
      context.fillStyle = lip;
      context.fillRect(0, y + 1.5, width, 1.5);
    }
  };
}

const lawn: Pavement = (context, color, width, height, next) => {
  const base = mix(PAPER, color, 0.56);
  context.fillStyle = base;
  context.fillRect(0, 0, width, height);
  context.fillStyle = mix(base, "#ffffff", 0.08);
  for (let y = 0; y < height; y += 64) context.fillRect(0, y, width, 32);
  context.lineWidth = 2;
  context.lineCap = "round";
  const blades = Math.round((width * height) / 240);
  for (let blade = 0; blade < blades; blade++) {
    const [x, y, length] = [next() * width, next() * height, 4 + next() * 5];
    context.strokeStyle =
      next() < 0.6 ? mix(base, INK, 0.085) : mix(base, "#ffffff", 0.22);
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + (next() - 0.5) * 4, y - length);
    context.stroke();
  }
};

const flagstones: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  for (let y = 0; y < height; ) {
    const row = 44 + Math.round(next() * 22);
    for (let x = -Math.round(next() * 50); x < width; ) {
      const length = 56 + Math.round(next() * 60);
      stone(
        context,
        rect(context, x + 2.5, y + 2.5, length - 5, row - 5, 5),
        face(color, next),
      );
      x += length;
    }
    y += row;
  }
};

const mosaic: Pavement = (context, color, width, height) => {
  context.fillStyle = joint(color);
  context.fillRect(0, 0, width, height);
  const [light, dark] = [mix(PAPER, color, 0.4), mix(PAPER, color, 0.62)];
  for (let y = 0; y < height; y += 16)
    for (let x = 0; x < width; x += 16) {
      const wave = (y + 208 + Math.sin((x + 8) / 34) * 20) % 80;
      context.fillStyle = wave < 22 ? dark : light;
      context.fillRect(x + 1.5, y + 1.5, 13, 13);
    }
};

const crazyPaving: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  const cell = 74;
  const corners: Point[][] = [];
  for (let row = 0; row * cell <= height + cell; row++)
    corners.push(
      Array.from({ length: Math.ceil(width / cell) + 2 }, (_, column) => [
        (column - 0.5) * cell + (next() - 0.5) * 36,
        (row - 0.5) * cell + (next() - 0.5) * 36,
      ]),
    );
  for (let row = 0; row + 1 < corners.length; row++)
    for (let column = 0; column + 1 < corners[row].length; column++) {
      const quad = [
        corners[row][column],
        corners[row][column + 1],
        corners[row + 1][column + 1],
        corners[row + 1][column],
      ];
      const cx = quad.reduce((sum, [x]) => sum + x, 0) / 4;
      const cy = quad.reduce((sum, [, y]) => sum + y, 0) / 4;
      // Each stone shrinks toward its middle, leaving an even joint.
      const inset = quad.map(([x, y]): Point => {
        const distance = Math.hypot(cx - x, cy - y) || 1;
        return [x + ((cx - x) * 4) / distance, y + ((cy - y) * 4) / distance];
      });
      stone(context, polygon(context, inset), face(color, next));
    }
};

const slate: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  for (let row = 0; row * 70 < height; row++)
    for (let x = row % 2 ? -52 : 0; x < width; x += 104)
      stone(
        context,
        rect(context, x + 2.5, row * 70 + 2.5, 99, 65, 4),
        face(color, next, 0.46, 0.04),
      );
};

const deck: Pavement = (context, color, width, height, next) => {
  context.fillStyle = joint(color, 0.12);
  context.fillRect(0, 0, width, height);
  context.lineWidth = 1.2;
  for (let row = 0; row * 40 < height; row++) {
    const butt = 60 + next() * (width - 120);
    for (const [from, to] of [
      [0, butt],
      [butt, width],
    ]) {
      const plank = face(color, next, 0.44);
      stone(
        context,
        rect(context, from + 2.5, row * 40 + 3, to - from - 5, 34, 3),
        plank,
      );
      context.strokeStyle = mix(plank, INK, 0.055);
      for (const offset of [12, 25]) {
        const y = row * 40 + offset + next() * 3;
        context.beginPath();
        context.moveTo(from + 6, y);
        context.bezierCurveTo(
          from + (to - from) * 0.35,
          y - 2,
          from + (to - from) * 0.65,
          y + 2,
          to - 6,
          y,
        );
        context.stroke();
      }
    }
  }
};

// Each country paves its cities its own way, in its own color, as on the
// reference boards: a lawn, flagstones, a wave mosaic, square concrete slabs
// for Germany, long concrete slabs for Switzerland, crazy paving,
// slate and a timber deck.
const COUNTRY_PAVEMENTS: readonly Pavement[] = [
  lawn,
  flagstones,
  mosaic,
  concreteSlabs(100, 100, 0),
  concreteSlabs(150, 74, 75),
  crazyPaving,
  slate,
  deck,
];

/**
 * The pavement in front of a lot, where the pawns stand: wide slabs in one
 * neutral stone all around the board. It never takes the owner's colour, so
 * every pawn stands out on it, even in front of its own city.
 */
function paintPavement(
  context: Context,
  index: number,
  width: number,
  height: number,
  y: number,
) {
  paintConcrete(context, index + 211, width, height, y, PAVEMENT);
  // A kerb along the lot, then one joint in the middle of it.
  context.fillStyle = "#1d3a4640";
  context.fillRect(0, y - 2, width, 4);
  context.fillStyle = "#ffffffb3";
  context.fillRect(0, y + 2, width, 4);
  context.fillStyle = "#1d3a4617";
  context.fillRect(width / 2 - 1.5, y + 6, 3, height - 6);
  context.fillStyle = "#1d3a461a";
  context.fillRect(0, y + height - 6, width, 6);
}

/** Under the sheets and cards that lie on the concrete of a space. */
const PRINT_SHADOW = "#1d3a4624";

/** A tax form with a red stamp, lying on the concrete of the tax office. */
function taxForm(context: Context, x: number, y: number, size: number) {
  const [width, height, fold] = [size * 0.72, size * 0.92, size * 0.17];
  context.save();
  context.translate(x, y);
  context.rotate(-0.14);
  context.fillStyle = PRINT_SHADOW;
  context.fillRect(-width / 2 + 7, -height / 2 + 9, width, height);
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.moveTo(-width / 2, -height / 2);
  context.lineTo(width / 2 - fold, -height / 2);
  context.lineTo(width / 2, -height / 2 + fold);
  context.lineTo(width / 2, height / 2);
  context.lineTo(-width / 2, height / 2);
  context.closePath();
  context.fill();
  context.fillStyle = "#d9d4de";
  context.beginPath();
  context.moveTo(width / 2 - fold, -height / 2);
  context.lineTo(width / 2 - fold, -height / 2 + fold);
  context.lineTo(width / 2, -height / 2 + fold);
  context.closePath();
  context.fill();
  context.fillStyle = "#c4ccd2";
  for (let line = 0; line < 4; line++)
    context.fillRect(
      -width / 2 + size * 0.08,
      -height / 2 + size * (0.22 + line * 0.13),
      width * (line === 3 ? 0.42 : 0.7),
      size * 0.045,
    );
  context.strokeStyle = "#d8473a";
  context.fillStyle = "#d8473a";
  context.lineWidth = size * 0.045;
  context.beginPath();
  context.arc(width * 0.14, height * 0.24, size * 0.16, 0, Math.PI * 2);
  context.stroke();
  context.font = `900 ${Math.round(size * 0.19)}px ${DISPLAY_FONT}`;
  context.fillText("%", width * 0.14, height * 0.24 + 1);
  context.restore();
}

/**
 * The cards of a Surprise space, in print pixels: two fan out behind the third,
 * between the edges of the lot and above its name. They are tall, unlike the
 * square ones of the interface, because the lot is. `lift` raises a subject into
 * the part of its card that nothing covers.
 */
const SURPRISE_HAND = [
  { x: 98, y: 128, width: 124, height: 204, turn: -0.26, art: 118, lift: 42 },
  { x: 202, y: 128, width: 124, height: 204, turn: 0.26, art: 118, lift: 42 },
  { x: 150, y: 183, width: 156, height: 222, turn: 0, art: 144, lift: 26 },
] as const;
/** Their white paper border, and the one of the seal. */
const CARD_BORDER = 9;
/** The seal of a drawn card, large enough to read "?" from the whole board. */
const SURPRISE_SEAL = { x: 206, y: 252, radius: 45, color: "#ffc928" } as const;

/** Three cards face up on a Surprise space, plain until their pictures arrive. */
function surpriseHand(context: Context, pictures: SurprisePictures | null) {
  const card = (width: number, height: number, inset: number) => {
    context.beginPath();
    context.roundRect(
      inset - width / 2,
      inset - height / 2,
      width - inset * 2,
      height - inset * 2,
      width * 0.14 - inset / 2,
    );
  };
  context.save();
  context.imageSmoothingQuality = "high";
  for (const [index, name] of SURPRISE_CARDS.entries()) {
    const { x, y, width, height, turn, art, lift } = SURPRISE_HAND[index];
    context.save();
    context.translate(x, y);
    context.rotate(turn);
    context.translate(6, 8);
    context.fillStyle = PRINT_SHADOW;
    card(width, height, 0);
    context.fill();
    context.translate(-6, -8);
    context.fillStyle = "#ffffff";
    card(width, height, 0);
    context.fill();
    card(width, height, CARD_BORDER);
    context.clip();
    context.fillStyle = CARD_GROUND[name];
    context.fill();
    context.translate(0, -lift);
    // The same pale disc as behind the subject of every card (CardArt).
    context.fillStyle = "#ffffff38";
    context.beginPath();
    context.arc(0, 0, art * 0.4, 0, Math.PI * 2);
    context.fill();
    if (pictures)
      context.drawImage(pictures[index], -art / 2, -art / 2, art, art);
    context.restore();
  }
  const { x, y, radius, color } = SURPRISE_SEAL;
  for (const [offset, size, fill] of [
    [6, radius, PRINT_SHADOW],
    [0, radius, "#ffffff"],
    [0, radius - CARD_BORDER, color],
  ] as const) {
    context.fillStyle = fill;
    context.beginPath();
    context.arc(x + offset, y + offset, size, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = INK;
  context.font = `900 ${Math.round(radius * 1.45)}px ${DISPLAY_FONT}`;
  context.fillText("?", x, y + radius * 0.05);
  context.restore();
}

/**
 * A whole beach, the one lot printed in a single piece: sea at the screen-top
 * end, a foamy shoreline, then grainy sand all the way to the edge.
 */
function paintBeach(
  context: Context,
  index: number,
  width: number,
  height: number,
  band: number,
) {
  const next = noise(index + 7);
  const shore = band * 0.62;
  const sea = context.createLinearGradient(0, 0, 0, shore);
  sea.addColorStop(0, "#41b9d6");
  sea.addColorStop(1, "#8ee0ec");
  context.fillStyle = sea;
  context.fillRect(0, 0, width, shore + 16);
  context.strokeStyle = "#e6fbff";
  context.lineWidth = 5;
  for (const y of [band * 0.18, band * 0.38]) {
    context.beginPath();
    for (let x = 0; x <= width; x += 30)
      context.quadraticCurveTo(x + 15, y - 8, x + 30, y);
    context.stroke();
  }
  // Foam, wet sand and dry sand follow the same wavy shoreline.
  const coast = (offset: number) => {
    context.beginPath();
    context.moveTo(0, height);
    context.lineTo(0, shore + offset);
    for (let x = 0; x < width; x += 30)
      context.quadraticCurveTo(
        x + 15,
        shore + offset + ((x / 30) % 2 ? 7 : -7),
        x + 30,
        shore + offset,
      );
    context.lineTo(width, height);
    context.closePath();
  };
  for (const [offset, fill] of [
    [-4, "#ffffff"],
    [3, "#e3c88b"],
    [15, "#f2dda8"],
  ] as const) {
    coast(offset);
    context.fillStyle = fill;
    context.fill();
  }
  const sand = shore + 22;
  speckle(context, index, width, height - sand, "#fcf0d0", "#dcc187", sand);
  context.strokeStyle = "#e3c991";
  context.lineWidth = 3;
  for (let ripple = 0; ripple < 7; ripple++) {
    const [x, y] = [next() * width, sand + 20 + next() * (height - sand - 30)];
    context.beginPath();
    context.arc(x, y, 14 + next() * 10, Math.PI * 1.15, Math.PI * 1.85);
    context.stroke();
  }
}

/**
 * The city ground at the screen-top end of a lot: its country's pavement or
 * the tax office's concrete. Buildings stand on its top `band` and the name
 * below them. No label repeats ownership or development: the houses already
 * show both, in the owner's color.
 */
function paintGround(
  context: Context,
  index: number,
  width: number,
  height: number,
  band: number,
  boardRule: BoardRule,
) {
  const tile = getBoard(boardRule)[index];
  if (tile.kind === "city") {
    COUNTRY_PAVEMENTS["ABCDEFGH".indexOf(tile.country)](
      context,
      tileColor(index, { boardRule }),
      width,
      height,
      noise(index + 1),
    );
    return;
  }
  if (tile.kind === "tax") {
    paintConcrete(context, index, width, height);
    taxForm(context, width / 2, band * 0.52, band * 0.92);
  }
}

/**
 * A square of a lot's own ground, without its name and its price: what the
 * pictures of the interface stand their buildings on.
 */
export function lotGround(index: number, boardRule: BoardRule) {
  const size = LOT_WIDTH * PIXELS_PER_UNIT;
  const band = Math.round(BUILDING_BAND * PIXELS_PER_UNIT);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser draws no pictures.");
  if (getBoard(boardRule)[index].kind === "resort")
    paintBeach(context, index, size, size, band);
  else paintGround(context, index, size, size, band, boardRule);
  return canvas;
}

export type LotPrint = {
  /** Purchase price, or the current rent once someone owns the lot. */
  readonly amount: number | null;
  readonly owner: Seat | null;
  readonly locale: Locale;
  /** Eligible sale lots print their strip white, in the owner's ink. */
  readonly forSale?: boolean;
  readonly boardRule?: BoardRule;
  /** The subjects on the cards of a Surprise space, once they have arrived. */
  readonly pictures?: SurprisePictures | null;
};

export function lotTexture(index: number, print: LotPrint) {
  const width = LOT_WIDTH * PIXELS_PER_UNIT;
  const height = LOT_DEPTH * PIXELS_PER_UNIT;
  const band = Math.round(BUILDING_BAND * PIXELS_PER_UNIT);
  const strip = Math.round(PRICE_BAND * PIXELS_PER_UNIT);
  const front = Math.round(PAWN_BAND * PIXELS_PER_UNIT);
  const ground = height - front - strip;
  const { amount, owner, locale, forSale } = print;
  const { boardRule = "country", pictures = null } = print;
  return canvasTexture(width, height, (context) => {
    const tile = getBoard(boardRule)[index];
    const name = tileName(index, { boardRule }).toLocaleUpperCase(locale);
    if (tile.kind === "chance") {
      paintConcrete(context, index, width, height);
      paintPavement(context, index, width, front, height - front);
      surpriseHand(context, pictures);
      context.fillStyle = INK;
      fitText(
        context,
        name,
        width / 2,
        height * 0.62,
        width - 34,
        50,
        900,
        LABEL_FONT,
      );
      return;
    }
    // A free beach is one piece of sand; every other lot has a city ground with
    // its buildings and name, a separate price strip, then the pawns' pavement.
    // The strip of an owned lot is solid owner colour, so taken and free lots
    // differ at a glance.
    const beach = tile.kind === "resort";
    if (beach) paintBeach(context, index, width, height, band);
    else {
      paintGround(context, index, width, ground, band, boardRule);
      paintPavement(context, index, width, front, ground + strip);
    }
    context.fillStyle = INK;
    fitText(
      context,
      name,
      width / 2,
      ground - 46,
      width - 30,
      42,
      800,
      LABEL_FONT,
    );
    const ownerColor = owner == null ? null : PLAYER_COLORS[owner];
    // A city offered for sale turns white, with its rent in the owner's ink.
    const solid = ownerColor !== null && !forSale;
    if (!beach || ownerColor) {
      if (solid) {
        context.fillStyle = ownerColor;
        context.fillRect(0, ground, width, strip);
      } else
        paintConcrete(
          context,
          index + 101,
          width,
          strip,
          ground,
          forSale ? "#ffffff" : CONCRETE,
        );
      // A dark seam and the strip's lit edge part it from the ground; a shade
      // along its lower edge finishes the slab.
      context.fillStyle = "#1d3a4666";
      context.fillRect(0, ground - 2, width, 4);
      context.fillStyle = solid ? "#ffffff59" : "#ffffffd9";
      context.fillRect(0, ground + 2, width, 4);
      context.fillStyle = "#1d3a461a";
      context.fillRect(0, ground + strip - 6, width, 6);
    }
    // The purchase price in ink, or the rent on the owner's colour.
    const figure =
      tile.kind === "tax"
        ? `${ECONOMY.taxPercent} %`
        : amount === null
          ? ""
          : boardAmount(amount, locale);
    context.fillStyle =
      owner == null ? INK : (solid ? PLAYER_INKS : PLAYER_TEXTS)[owner];
    figureText(
      context,
      figure,
      width / 2,
      ground + strip / 2 + 3,
      width - 20,
      ownerColor ? RENT_SIZE : PRICE_SIZE,
    );
  });
}

/**
 * A small classical bank printed on Start: where salaries come from and where
 * purchases and taxes go. `width` is the facade's full width in pixels.
 */
function drawBank(
  context: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  width: number,
) {
  const unit = width / 100;
  const left = centerX - 50 * unit;
  const top = centerY - 44 * unit;
  const at = (x: number, y: number): [number, number] => [
    left + x * unit,
    top + y * unit,
  ];
  const box = (x: number, y: number, w: number, h: number, color: string) => {
    context.fillStyle = color;
    context.beginPath();
    context.roundRect(...at(x, y), w * unit, h * unit, 1.5 * unit);
    context.fill();
    context.stroke();
  };
  context.save();
  context.lineJoin = "round";
  context.lineWidth = 2.4 * unit;
  context.strokeStyle = INK;
  // A soft print shadow keeps the drawing grounded on the paper.
  context.fillStyle = "rgba(29, 58, 70, 0.12)";
  context.beginPath();
  context.ellipse(
    centerX + 3 * unit,
    top + 86 * unit,
    52 * unit,
    7 * unit,
    0,
    0,
    Math.PI * 2,
  );
  context.fill();
  // Steps, body, door and columns.
  box(2, 76, 96, 9, "#e3d3b2");
  box(8, 69, 84, 8, "#efe3c6");
  box(12, 40, 76, 30, "#fff4dd");
  box(43, 50, 14, 20, "#5b4636");
  for (const x of [16, 29, 62, 75]) box(x, 40, 9, 30, "#fffaf0");
  box(8, 33, 84, 8, "#e3d3b2");
  // The pediment, in Start's green, carries a gold coin.
  context.fillStyle = "#2f8a4c";
  context.beginPath();
  context.moveTo(...at(4, 33));
  context.lineTo(...at(50, 4));
  context.lineTo(...at(96, 33));
  context.closePath();
  context.fill();
  context.stroke();
  context.fillStyle = "#ffcf59";
  context.beginPath();
  context.arc(...at(50, 22), 7.5 * unit, 0, Math.PI * 2);
  context.fill();
  context.stroke();
  context.strokeStyle = "#c98f1c";
  context.lineWidth = 1.6 * unit;
  context.beginPath();
  context.arc(...at(50, 22), 4 * unit, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

/** Corner art; its inner quarter stays plain for the pawns standing there. */
export function cornerTexture(
  index: number,
  locale: Locale,
  salary: number,
  boardRule: BoardRule = "country",
) {
  const size = Math.round(LOT_DEPTH * PIXELS_PER_UNIT);
  // Front corners show their inner quarter top-left, back corners bottom-right.
  const front = screenTop(index) === 1;
  const outer = front ? size * 0.66 : size * 0.34;
  return canvasTexture(size, size, (context) => {
    const kind = getBoard(boardRule)[index].kind;
    if (kind === "start") {
      context.fillStyle = PAPER;
      context.fillRect(0, 0, size, size);
      // The checkered line marks the departure toward the first lot (left).
      const square = size / 14;
      for (let row = 0; row < 14; row++)
        for (let column = 0; column < 2; column++) {
          context.fillStyle = (row + column) % 2 ? "#fffaf0" : INK;
          context.fillRect(column * square, row * square, square, square);
        }
      context.fillStyle = mix(PAPER, "#3a9a57", 0.1);
      context.fillRect(square * 2, 0, size - square * 2, size);
      // Arrow pointing in the direction of play.
      const y = size * 0.76;
      context.fillStyle = "#2f8a4c";
      context.beginPath();
      context.moveTo(size * 0.34, y - size * 0.2);
      context.lineTo(size * 0.34, y - size * 0.095);
      context.lineTo(size * 0.94, y - size * 0.095);
      context.lineTo(size * 0.94, y + size * 0.095);
      context.lineTo(size * 0.34, y + size * 0.095);
      context.lineTo(size * 0.34, y + size * 0.2);
      context.lineTo(size * 0.16, y);
      context.closePath();
      context.fill();
      context.fillStyle = "#fffaf0";
      fitText(
        context,
        tileName(index, { boardRule }).toLocaleUpperCase(locale),
        size * 0.65,
        y + 2,
        size * 0.56,
        58,
        900,
        DISPLAY_FONT,
      );
      drawBank(
        context,
        size * START_BANK_PRINT[0],
        size * START_BANK_PRINT[1],
        size * 0.36,
      );
      // The salary is printed just below the bank it comes from.
      context.fillStyle = "#2f8a4c";
      fitText(
        context,
        `+${boardAmount(salary, locale)}`,
        size * 0.74,
        size * 0.5,
        size * 0.44,
        52,
        900,
        DISPLAY_FONT,
      );
      return;
    }
    if (kind === "island") {
      const sea = context.createRadialGradient(
        size / 2,
        size / 2,
        size * 0.2,
        size / 2,
        size / 2,
        size * 0.75,
      );
      sea.addColorStop(0, "#7fdcee");
      sea.addColorStop(1, "#2fb0d0");
      context.fillStyle = sea;
      context.fillRect(0, 0, size, size);
      context.fillStyle = "#c7f1f8";
      context.beginPath();
      context.ellipse(
        size * 0.52,
        size * 0.52,
        size * 0.4,
        size * 0.36,
        0.4,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.fillStyle = "#f4dea6";
      context.beginPath();
      context.ellipse(
        size * 0.52,
        size * 0.52,
        size * 0.35,
        size * 0.31,
        0.4,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.fillStyle = "#e8cd86";
      context.beginPath();
      context.ellipse(
        outer,
        outer,
        size * 0.15,
        size * 0.11,
        0.4,
        0,
        Math.PI * 2,
      );
      context.fill();
      context.strokeStyle = "#e6fbff";
      context.lineWidth = 6;
      for (const [x, y] of [
        [0.14, 0.12],
        [0.82, 0.2],
        [0.2, 0.86],
        [0.86, 0.88],
      ]) {
        context.beginPath();
        context.arc(
          size * x,
          size * y,
          size * 0.05,
          Math.PI * 1.1,
          Math.PI * 1.9,
        );
        context.stroke();
      }
      return;
    }
    if (kind === "championship") {
      context.fillStyle = "#7fbf4c";
      context.fillRect(0, 0, size, size);
      for (let stripe = 0; stripe < 7; stripe += 2) {
        context.fillStyle = "#8acb55";
        context.fillRect((stripe * size) / 7, 0, size / 7, size);
      }
      context.strokeStyle = "#f4fbe8";
      context.lineWidth = 7;
      context.strokeRect(size * 0.08, size * 0.08, size * 0.84, size * 0.84);
      context.beginPath();
      context.moveTo(size * 0.08, size * 0.92);
      context.lineTo(size * 0.92, size * 0.08);
      context.stroke();
      context.beginPath();
      context.arc(size / 2, size / 2, size * 0.14, 0, Math.PI * 2);
      context.stroke();
      return;
    }
    // World tour: an apron and a runway leading off the board.
    context.fillStyle = "#a9b3b8";
    context.fillRect(0, 0, size, size);
    context.fillStyle = "#99a4aa";
    for (let row = 0; row < 6; row++)
      context.fillRect(0, (row * size) / 6, size, 3);
    // Laid along the screen's horizontal, so the airliner shows in profile.
    context.save();
    context.translate(outer, outer);
    context.rotate(Math.PI / 4);
    context.fillStyle = "#5c676d";
    context.fillRect(-size, -size * 0.13, size * 2, size * 0.26);
    context.fillStyle = "#f6f7f2";
    for (let dash = -6; dash <= 6; dash++)
      context.fillRect(dash * size * 0.16, -5, size * 0.08, 10);
    context.restore();
  });
}

/**
 * The ground of the middle of the board: a mown park up to the lots and, in the
 * town's own units, a paved plaza for the dice, the roundabout and its avenues,
 * and one street of plots per side, each edged in its city's country color.
 */
export function lawnTexture(boardRule: BoardRule = "country") {
  const plots = townPlots(boardRule);
  const size = 1536;
  // Pixels per unit of the town, which is drawn larger than the board's units.
  const unit = (size / (LAWN_HALF * 2)) * TOWN_SCALE;
  return canvasTexture(size, size, (context) => {
    context.fillStyle = "#9fcb59";
    context.fillRect(0, 0, size, size);
    const stripes = 14;
    for (let stripe = 0; stripe < stripes; stripe += 2) {
      context.fillStyle = "#a9d264";
      context.fillRect((stripe * size) / stripes, 0, size / stripes, size);
    }
    // Canvas x is world x and canvas y is world z.
    context.setTransform(unit, 0, 0, unit, size / 2, size / 2);
    const disc = (x: number, z: number, radius: number, fill: string) => {
      context.fillStyle = fill;
      context.beginPath();
      context.arc(x, z, radius, 0, Math.PI * 2);
      context.fill();
    };
    const ring = (radius: number, width: number, stroke: string) => {
      context.strokeStyle = stroke;
      context.lineWidth = width;
      context.beginPath();
      context.arc(0, 0, radius, 0, Math.PI * 2);
      context.stroke();
    };
    const avenue = (
      corner: number,
      from: number,
      to: number,
      halfWidth: number,
      fill: string,
    ) => {
      const [x, z] = cornerDirection(corner);
      context.save();
      context.rotate(Math.atan2(z, x));
      context.fillStyle = fill;
      context.fillRect(from, -halfWidth, to - from, halfWidth * 2);
      context.restore();
    };
    // Footpaths from the lots to the roundabout, between the plots.
    const lawnEdge = LAWN_HALF / TOWN_SCALE;
    for (let side = 0; side < 4; side++) {
      // A seven-property street has a middle plot instead of a footpath gap.
      if (plots.filter((plot) => plot.side === side).length % 2 !== 0) continue;
      const [ax, az] = lawnPoint(side, 0, TOWN_HALF - lawnEdge);
      const [bx, bz] = lawnPoint(side, 0, TOWN_HALF - RING_RADIUS);
      context.strokeStyle = "#eee6d4";
      context.lineWidth = 0.09;
      context.beginPath();
      context.moveTo(ax, az);
      context.lineTo(bx, bz);
      context.stroke();
    }
    // The leaves under each bed of flowers.
    for (const bed of FLOWER_BEDS) {
      context.save();
      context.translate(...bed.position);
      context.rotate(-bed.rotation);
      context.fillStyle = "#7fb545";
      context.beginPath();
      context.ellipse(0, 0, ...bed.size, 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
    // Avenues with pale sidewalks and a dashed center line.
    for (let corner = 0; corner < 4; corner++) {
      avenue(corner, 1.3, TURNING_CIRCLE, AVENUE_HALF_WIDTH + 0.05, "#ece4d2");
      avenue(corner, 1.3, TURNING_CIRCLE, AVENUE_HALF_WIDTH, "#88939b");
      disc(
        ...avenuePoint(corner, TURNING_CIRCLE, 0),
        TURNING_CIRCLE_PAVED + 0.05,
        "#ece4d2",
      );
      disc(
        ...avenuePoint(corner, TURNING_CIRCLE, 0),
        TURNING_CIRCLE_PAVED,
        "#88939b",
      );
      disc(...avenuePoint(corner, TURNING_CIRCLE, 0), 0.1, "#d9ceb6");
      const [x, z] = cornerDirection(corner);
      context.save();
      context.rotate(Math.atan2(z, x));
      context.strokeStyle = ROAD_PAINT;
      context.lineWidth = 0.012;
      context.setLineDash([0.07, 0.06]);
      context.beginPath();
      context.moveTo(AVENUE_START + 0.05, 0);
      context.lineTo(TURNING_CIRCLE - TURNING_CIRCLE_PAVED, 0);
      context.stroke();
      context.setLineDash([]);
      context.restore();
    }
    // The roundabout, then the plaza where the dice land.
    disc(0, 0, RING_RADIUS + RING_HALF_WIDTH + 0.05, "#ece4d2");
    disc(0, 0, RING_RADIUS + RING_HALF_WIDTH, "#88939b");
    context.setLineDash([0.07, 0.06]);
    ring(RING_RADIUS, 0.012, ROAD_PAINT);
    context.setLineDash([]);
    disc(0, 0, PLAZA_RADIUS, "#efe5cf");
    ring(PLAZA_RADIUS - 0.03, 0.035, "#dccdb0");
    ring(1.0, 0.018, "#e3d6bc");
    ring(0.55, 0.018, "#e3d6bc");
    // A faint compass rose, low contrast so the dice stay the subject.
    context.fillStyle = "#e6d8bd";
    for (let point = 0; point < 8; point++) {
      const angle = (point * Math.PI) / 4;
      const length = point % 2 ? 0.42 : 0.9;
      context.beginPath();
      context.moveTo(Math.cos(angle) * length, Math.sin(angle) * length);
      context.lineTo(
        Math.cos(angle + 0.32) * 0.16,
        Math.sin(angle + 0.32) * 0.16,
      );
      context.lineTo(
        Math.cos(angle - 0.32) * 0.16,
        Math.sin(angle - 0.32) * 0.16,
      );
      context.closePath();
      context.fill();
    }
    disc(0, 0, 0.12, "#e3d6bc");
    // One paved street of plots facing each side.
    const rounded = (
      x: number,
      z: number,
      halfX: number,
      halfZ: number,
      radius: number,
    ) => {
      context.beginPath();
      context.roundRect(x - halfX, z - halfZ, halfX * 2, halfZ * 2, radius);
    };
    for (let side = 0; side < 4; side++) {
      const [x, z] = lawnPoint(side, 0, PLOT_INSET);
      const alongX = side % 2 === 0;
      // The pavement ends just past the street's outer plots.
      const halfAlong =
        Math.max(
          ...plots
            .filter((plot) => plot.side === side)
            .map((plot) => Math.abs(plot.position[alongX ? 0 : 1])),
        ) +
        PLOT_WIDTH / 2 +
        0.09;
      const halfDepth = PLOT_DEPTH / 2 + 0.07;
      rounded(
        x,
        z,
        alongX ? halfAlong : halfDepth,
        alongX ? halfDepth : halfAlong,
        0.06,
      );
      context.fillStyle = "#e9e0cc";
      context.fill();
    }
    for (const plot of plots) {
      const alongX = plot.side % 2 === 0;
      const halfAlong = PLOT_WIDTH / 2;
      const halfDepth = PLOT_DEPTH / 2;
      rounded(
        plot.position[0],
        plot.position[1],
        alongX ? halfAlong : halfDepth,
        alongX ? halfDepth : halfAlong,
        0.035,
      );
      context.fillStyle = "#f7f1e3";
      context.fill();
      context.strokeStyle = tileColor(plot.tile, { boardRule });
      context.lineWidth = 0.03;
      context.stroke();
    }
    // Fairground, pond and helipad.
    disc(...FERRIS_WHEEL.position, 0.3, "#eedfbd");
    disc(...CAROUSEL.position, 0.27, "#eedfbd");
    disc(...POND.position, POND.radius - 0.01, "#e5d7b8");
    disc(...POND.position, POND.radius - 0.04, "#62c3dc");
    context.strokeStyle = "#9fe0ef";
    context.lineWidth = 0.012;
    for (const radius of [0.09, 0.17]) {
      context.beginPath();
      context.arc(...POND.position, radius, 0.4, 1.6);
      context.stroke();
    }
    disc(...HELIPAD.position, HELIPAD.radius - 0.02, "#8e999f");
    context.strokeStyle = "#fffaf0";
    context.lineWidth = 0.018;
    context.beginPath();
    context.arc(...HELIPAD.position, HELIPAD.radius - 0.06, 0, Math.PI * 2);
    context.stroke();
    context.save();
    context.translate(...HELIPAD.position);
    context.rotate(Math.PI / 4);
    context.fillStyle = "#fffaf0";
    context.fillRect(-0.06, -0.07, 0.025, 0.14);
    context.fillRect(0.035, -0.07, 0.025, 0.14);
    context.fillRect(-0.06, -0.0125, 0.12, 0.025);
    context.restore();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.strokeStyle = "#5f8f3a40";
    context.lineWidth = 14;
    context.strokeRect(7, 7, size - 14, size - 14);
  });
}

/** A sign label: bold white letters with a dark outline, like a printed sticker. */
export function labelTexture(text: string) {
  return canvasTexture(640, 150, (context) => {
    context.lineJoin = "round";
    let size = 76;
    context.font = `900 ${size}px ${DISPLAY_FONT}`;
    while (size > 40 && context.measureText(text).width > 590) {
      size -= 2;
      context.font = `900 ${size}px ${DISPLAY_FONT}`;
    }
    context.strokeStyle = INK;
    context.lineWidth = 16;
    context.strokeText(text, 320, 78);
    context.fillStyle = "#fffaf0";
    context.fillText(text, 320, 78);
  });
}

/**
 * The sign over a pawn. The player whose turn it is gets an arrow filled with
 * their colour; this screen's own player keeps a sign with "You" on it.
 */
export function pawnSignTexture(
  text: string | null,
  seat: Seat,
  playing: boolean,
  /** The word points up at the feet over it, not down at a head. */
  below = false,
) {
  return canvasTexture(256, 160, (context) => {
    const sign = new Path2D();
    if (text) sign.roundRect(24, below ? 54 : 14, 208, 88, 40);
    const tip = new Path2D(
      !text
        ? "M58 26h140l-70 108Z"
        : below
          ? "M96 64h64l-32 -46Z"
          : "M96 92h64l-32 46Z",
    );
    context.lineJoin = "round";
    for (const [width, stroke] of [
      [26, INK],
      [16, "#fffaf0"],
    ] as const) {
      context.lineWidth = width;
      context.strokeStyle = stroke;
      context.stroke(tip);
      context.stroke(sign);
    }
    context.fillStyle = playing ? PLAYER_COLORS[seat] : "#fffaf0";
    context.fill(tip);
    context.fill(sign);
    if (!text) return;
    context.fillStyle = (playing ? PLAYER_INKS : PLAYER_TEXTS)[seat];
    fitText(context, text, 128, below ? 102 : 62, 176, 72, 900, DISPLAY_FONT);
  });
}

/** The dice total, shown on a small scoreboard above the dice. */
export function scoreTexture(total: number, double: boolean) {
  return canvasTexture(160, 160, (context) => {
    context.fillStyle = "#173b4533";
    context.beginPath();
    context.roundRect(14, 20, 136, 132, 26);
    context.fill();
    context.fillStyle = double ? "#ffcf59" : "#fffaf0";
    context.strokeStyle = double ? "#b17d12" : "#2b6f9e";
    context.lineWidth = 9;
    context.beginPath();
    context.roundRect(10, 10, 136, 132, 26);
    context.fill();
    context.stroke();
    context.fillStyle = INK;
    context.font = `900 92px ${DISPLAY_FONT}`;
    context.fillText(String(total), 78, 82);
  });
}

/** A floating "+400K" for money gained on a tile, readable on any lot. */
export function gainTexture(text: string) {
  return canvasTexture(384, 128, (context) => {
    context.font = `900 88px ${DISPLAY_FONT}`;
    context.lineJoin = "round";
    context.lineWidth = 16;
    context.strokeStyle = "#8a5a00";
    context.strokeText(text, 192, 68);
    context.fillStyle = "#fff2a6";
    context.fillText(text, 192, 68);
  });
}

/** The little shield that floats over a protected property. */
export function shieldTexture() {
  return canvasTexture(128, 144, (context) => {
    const outer = new Path2D(
      "M64 8 118 27v43c0 37-23 61-54 68-31-7-54-31-54-68V27Z",
    );
    context.fillStyle = "#2f6fd0";
    context.fill(outer);
    context.lineWidth = 8;
    context.strokeStyle = "#fffdf6";
    context.stroke(outer);
    context.fillStyle = "#bfe3f7";
    context.fill(
      new Path2D("M64 26 100 39v31c0 25-15 43-36 50-21-7-36-25-36-50V39Z"),
    );
    context.lineWidth = 13;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#2f6fd0";
    context.beginPath();
    context.moveTo(44, 74);
    context.lineTo(58, 88);
    context.lineTo(86, 58);
    context.stroke();
  });
}

/** The host city's tag: what the championship does to the rent, under the cup. */
export function championshipTagTexture(multiplier: number) {
  return canvasTexture(256, 128, (context) => {
    const width = multiplier > 9 ? 212 : 168;
    context.fillStyle = "#fffaf0";
    context.strokeStyle = "#d9960f";
    context.lineWidth = 9;
    context.beginPath();
    context.roundRect(128 - width / 2, 12, width, 104, 34);
    context.fill();
    context.stroke();
    context.font = `900 92px ${DISPLAY_FONT}`;
    context.fillStyle = "#7a4e00";
    context.fillText(`×${multiplier}`, 128, 68, width - 26);
  });
}

export function markerTexture(
  text: string,
  background: string,
  foreground: string,
) {
  return canvasTexture(128, 96, (context) => {
    context.fillStyle = background;
    context.fillRect(0, 0, 128, 96);
    context.fillStyle = foreground;
    context.font = `900 62px ${LABEL_FONT}`;
    context.fillText(text, 64, 50);
  });
}

export function noteTexture() {
  return canvasTexture(512, 320, (context) => {
    context.fillStyle = "#cfe5a4";
    context.fillRect(0, 0, 512, 256);
    context.fillStyle = "#6f9c55";
    context.fillRect(12, 12, 488, 232);
    context.fillStyle = "#b5d788";
    context.beginPath();
    context.roundRect(26, 26, 460, 204, 22);
    context.fill();
    // Fine waves, as on real banknotes.
    context.strokeStyle = "#a0c673";
    context.lineWidth = 4;
    for (let line = 0; line < 6; line++) {
      context.beginPath();
      for (let x = 34; x <= 478; x += 12)
        context.lineTo(x, 56 + line * 29 + Math.sin(x / 26 + line) * 8);
      context.stroke();
    }
    // The strap covers the middle, so each half carries its own star.
    for (const x of [122, 390]) {
      context.fillStyle = "#f3f6da";
      context.beginPath();
      context.arc(x, 128, 66, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "#5c8a48";
      context.lineWidth = 7;
      context.stroke();
      context.fillStyle = "#4d7c40";
      context.beginPath();
      for (const [across, up] of STAR)
        context.lineTo(x + across * 50, 128 - up * 50);
      context.closePath();
      context.fill();
    }
    // Below the note: the edges of a stack of paper, for a bundle's sides.
    context.fillStyle = "#e9efcf";
    context.fillRect(0, 256, 512, 64);
    context.fillStyle = "#a9c08a";
    for (const y of [268, 286, 304]) context.fillRect(0, y, 512, 6);
  });
}

const HELD_FACES: Record<KeepCard, { frame: string; ground: string }> = {
  "Guardian Angel": { frame: "#e0a21c", ground: "#ffd965" },
  Coupon: { frame: "#1f8f84", ground: "#8fe3cf" },
  Escape: { frame: "#2b6f9e", ground: "#a5e4fa" },
};
/**
 * The face of a kept Chance card lying beside its holder's cash: the painted
 * subject of the card. `ready` is told when that picture arrives.
 */
export function heldCardTexture(card: KeepCard, ready: () => void) {
  const { frame, ground } = HELD_FACES[card];
  const subject = new Image();
  const texture = canvasTexture(200, 280, (context) => {
    context.fillStyle = frame;
    context.fillRect(0, 0, 200, 280);
    context.fillStyle = PAPER;
    context.beginPath();
    context.roundRect(14, 14, 172, 252, 12);
    context.fill();
    context.fillStyle = ground;
    context.beginPath();
    context.roundRect(22, 22, 156, 176, 8);
    context.fill();
    // Printed lines stand in for the card text.
    context.fillStyle = frame;
    for (const [y, width] of [
      [214, 130],
      [238, 84],
    ]) {
      context.fillRect(100 - width / 2, y, width, 11);
    }
    subject.onload = () => {
      context.imageSmoothingQuality = "high";
      context.drawImage(subject, 16, 26, 168, 168);
      texture.needsUpdate = true;
      ready();
    };
  });
  subject.src = cardSubject(card);
  return texture;
}
