import * as THREE from "three";
import { type BoardRule, ECONOMY, getBoard } from "../../shared/board/index.js";
import type { KeepCard, Seat } from "../../shared/engine/index.js";
import type { Locale } from "../i18n.js";
import { PLAYER_COLORS, tileColor, tileName } from "../ui/board-display.js";
import {
  BUILDING_BAND,
  INNER_HALF,
  LOT_DEPTH,
  LOT_WIDTH,
  PRICE_BAND,
  STAR,
  START_BANK_PRINT,
  screenTop,
  TRAY_CORNER,
  TRAY_HALF,
  TRAY_RIM_WIDTH,
} from "./board-layout.js";

// Printed board art, painted once per change into canvas textures. Every
// canvas keeps one density on both axes so letters are never stretched.

const PIXELS_PER_UNIT = 300;
export const INK = "#1d3a46";
export const PAPER = "#fdfaf3";
const DISPLAY_FONT =
  "'Segoe UI Black', 'Arial Black', 'Segoe UI', system-ui, sans-serif";
const LABEL_FONT = "'Segoe UI', 'Trebuchet MS', system-ui, sans-serif";
const WHEEL_COLORS = [
  "#ef5b74",
  "#f6b93b",
  "#5bbf74",
  "#41a9d8",
  "#9a6bd0",
  "#f5874a",
];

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
  return texture;
}

const mixA = new THREE.Color();
const mixB = new THREE.Color();
export function mix(color: string, other: string, amount: number) {
  return `#${mixA.set(color).lerp(mixB.set(other), amount).getHexString()}`;
}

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

function wheel(context: Context, x: number, y: number, radius: number) {
  context.save();
  context.fillStyle = "#00000014";
  context.beginPath();
  context.arc(x + 4, y + 6, radius, 0, Math.PI * 2);
  context.fill();
  for (let wedge = 0; wedge < 6; wedge++) {
    context.fillStyle = WHEEL_COLORS[wedge];
    context.beginPath();
    context.moveTo(x, y);
    context.arc(
      x,
      y,
      radius,
      (wedge * Math.PI) / 3 - Math.PI / 2,
      ((wedge + 1) * Math.PI) / 3 - Math.PI / 2,
    );
    context.closePath();
    context.fill();
  }
  context.lineWidth = radius * 0.08;
  context.strokeStyle = "#fffaf0";
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = "#fffaf0";
  context.beginPath();
  context.arc(x, y, radius * 0.3, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = INK;
  context.font = `900 ${Math.round(radius * 0.42)}px ${DISPLAY_FONT}`;
  context.fillText("?", x, y + radius * 0.02);
  context.restore();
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
function noise(seed: number) {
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
  speckle(context, seed, width, height, "#fbfafc", "#dedae3", y);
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

/** A tax form with a red stamp, lying on the concrete of the tax office. */
function taxForm(context: Context, x: number, y: number, size: number) {
  const [width, height, fold] = [size * 0.72, size * 0.92, size * 0.17];
  context.save();
  context.translate(x, y);
  context.rotate(-0.14);
  context.fillStyle = "#1d3a4624";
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

export type LotPrint = {
  /** Purchase price, or the current rent once someone owns the lot. */
  readonly amount: number | null;
  readonly owner: Seat | null;
  readonly locale: Locale;
  /** Eligible sale lots print their strip white, in the owner's ink. */
  readonly forSale?: boolean;
  readonly boardRule?: BoardRule;
};

export function lotTexture(index: number, print: LotPrint) {
  const width = LOT_WIDTH * PIXELS_PER_UNIT;
  const height = LOT_DEPTH * PIXELS_PER_UNIT;
  const band = Math.round((BUILDING_BAND / LOT_DEPTH) * height);
  const strip = Math.round((PRICE_BAND / LOT_DEPTH) * height);
  const ground = height - strip;
  const { amount, owner, locale, forSale, boardRule = "country" } = print;
  return canvasTexture(width, height, (context) => {
    const tile = getBoard(boardRule)[index];
    const name = tileName(index, { boardRule }).toLocaleUpperCase(locale);
    if (tile.kind === "chance") {
      paintConcrete(context, index, width, height);
      wheel(context, width / 2, height * 0.38, width * 0.36);
      context.fillStyle = INK;
      fitText(
        context,
        name,
        width / 2,
        height * 0.79,
        width - 34,
        50,
        900,
        LABEL_FONT,
      );
      return;
    }
    // Beaches are one piece of sand; every other lot has a city ground with
    // its buildings and name, then a separate concrete price strip.
    const beach = tile.kind === "resort";
    if (beach) paintBeach(context, index, width, height, band);
    else paintGround(context, index, width, ground, band, boardRule);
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
    if (!beach) {
      // A dark seam and the strip's lit edge part it from the ground; a shade
      // along its far edge finishes the slab.
      paintConcrete(
        context,
        index + 101,
        width,
        strip,
        ground,
        forSale ? "#ffffff" : CONCRETE,
      );
      context.fillStyle = "#1d3a4666";
      context.fillRect(0, ground - 2, width, 4);
      context.fillStyle = "#ffffffd9";
      context.fillRect(0, ground + 2, width, 4);
      context.fillStyle = "#1d3a461a";
      context.fillRect(0, height - 6, width, 6);
    }
    // The purchase price in ink, or the rent in the owner's color.
    const figure =
      tile.kind === "tax"
        ? `${ECONOMY.taxPercent} %`
        : amount === null
          ? ""
          : boardAmount(amount, locale);
    context.fillStyle = owner == null ? INK : PLAYER_COLORS[owner];
    fitText(
      context,
      figure,
      width / 2,
      ground + strip / 2 + 3,
      width - 26,
      96,
      900,
      DISPLAY_FONT,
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

// A pale wooden road frames a deep felt: light under the pawns, dark under the
// dice, and both quiet enough to leave the color to the lots.
const ROAD_WOOD = "#ecdcc2";
const WOOD_GRAIN = "#8a6238";
const FELT = "#246b7b";
const FELT_SHADE = "#04222a";
const FELT_THREAD = "#e6d3ab";

/** One side of the road: a pale plank with its grain running along the walk. */
function paintPlank(context: Context, next: () => number) {
  const inner = TRAY_HALF - TRAY_CORNER;
  const depth = INNER_HALF - inner;
  context.save();
  context.beginPath();
  context.moveTo(-INNER_HALF, -INNER_HALF);
  context.lineTo(INNER_HALF, -INNER_HALF);
  context.lineTo(inner, -inner);
  context.lineTo(-inner, -inner);
  context.closePath();
  context.clip();
  context.fillStyle = mix(ROAD_WOOD, "#ffffff", next() * 0.05);
  context.fillRect(-INNER_HALF, -INNER_HALF, INNER_HALF * 2, depth);
  const [dark, light] = [WOOD_GRAIN, "#ffffff"].map((tone) =>
    mix(ROAD_WOOD, tone, 0.5),
  );
  for (let line = 0; line < 110; line++) {
    const x = (next() * 2.4 - 1.2) * INNER_HALF;
    const y = -INNER_HALF + next() * depth;
    const length = 0.6 + next() * 2.6;
    const drift = (next() - 0.5) * 0.05;
    context.strokeStyle = next() < 0.6 ? dark : light;
    context.globalAlpha = 0.1 + next() * 0.14;
    context.lineWidth = 0.004 + next() * 0.012;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + length / 2, y + drift, x + length, y);
    context.stroke();
  }
  // The mitred joints where this plank meets the next ones at the corners.
  context.globalAlpha = 0.5;
  context.strokeStyle = mix(ROAD_WOOD, WOOD_GRAIN, 0.55);
  context.lineWidth = 0.02;
  context.beginPath();
  context.moveTo(-INNER_HALF, -INNER_HALF);
  context.lineTo(-inner, -inner);
  context.moveTo(INNER_HALF, -INNER_HALF);
  context.lineTo(inner, -inner);
  context.stroke();
  context.restore();
}

/** Traces the tray's rounded square, `inset` inside the outer edge of its rim. */
function trayOutline(
  context: Context,
  inset: number,
  corner = TRAY_CORNER - inset,
) {
  const half = TRAY_HALF - inset;
  context.beginPath();
  context.roundRect(-half, -half, half * 2, half * 2, corner);
}

/**
 * Prints a soft contact shadow along the current path, `width` across: enough
 * strokes to show no step when the player zooms in, few enough for each to keep
 * its color, since the canvas rounds very faint ones.
 */
function strokeShadow(
  context: Context,
  color: string,
  width: number,
  alpha: number,
) {
  const steps = 6;
  context.strokeStyle = color;
  context.globalAlpha = alpha;
  for (let step = 1; step <= steps; step++) {
    context.lineWidth = (width * step) / steps;
    context.stroke();
  }
}

/** The tray's lining: soft felt with short fibers and one line of stitches. */
function paintFelt(context: Context, next: () => number) {
  context.save();
  // The rim hides the edge of the felt, so the two always meet cleanly.
  trayOutline(context, TRAY_RIM_WIDTH / 2);
  context.clip();
  const glow = context.createRadialGradient(0, 0, 0.3, 0, 0, TRAY_HALF * 1.25);
  glow.addColorStop(0, mix(FELT, "#3f9fb0", 0.2));
  glow.addColorStop(1, mix(FELT, FELT_SHADE, 0.18));
  context.globalAlpha = 1;
  context.fillStyle = glow;
  context.fillRect(-TRAY_HALF, -TRAY_HALF, TRAY_HALF * 2, TRAY_HALF * 2);
  context.lineWidth = 0.007;
  for (let fiber = 0; fiber < 5000; fiber++) {
    const x = (next() * 2 - 1) * TRAY_HALF;
    const y = (next() * 2 - 1) * TRAY_HALF;
    const angle = next() * Math.PI;
    context.globalAlpha = 0.05 + next() * 0.07;
    context.strokeStyle = next() < 0.5 ? "#8fd0da" : FELT_SHADE;
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + Math.cos(angle) * 0.06, y + Math.sin(angle) * 0.06);
    context.stroke();
  }
  trayOutline(context, TRAY_RIM_WIDTH);
  strokeShadow(context, FELT_SHADE, 0.34, 0.052);

  const inset = 0.3;
  const corner = 0.32;
  // A whole number of stitches, so the seam closes without a short one.
  const seam = 8 * (TRAY_HALF - inset - corner) + 2 * Math.PI * corner;
  const stitch = seam / Math.round(seam / 0.17);
  // The seam sinks a little into the felt.
  trayOutline(context, inset, corner);
  context.strokeStyle = FELT_SHADE;
  context.globalAlpha = 0.16;
  context.lineWidth = 0.055;
  context.stroke();
  context.globalAlpha = 0.7;
  context.strokeStyle = FELT_THREAD;
  context.lineWidth = 0.024;
  context.lineCap = "round";
  context.setLineDash([stitch * 0.55, stitch * 0.45]);
  context.stroke();
  context.restore();
}

/** Everything inside the lots: the wooden road, then the felt the dice land on. */
export function centerTexture() {
  const size = 2048;
  return canvasTexture(size, size, (context) => {
    const next = noise(17);
    // Painted in world units, so the print fits the tray's rim.
    const unit = size / (INNER_HALF * 2);
    context.translate(size / 2, size / 2);
    context.scale(unit, unit);
    for (let side = 0; side < 4; side++) {
      paintPlank(context, next);
      context.rotate(Math.PI / 2);
    }
    // Soft contact shadows of the lots and the rim, printed so that the relief
    // also reads on the graphics tiers without shadows.
    context.beginPath();
    context.rect(-INNER_HALF, -INNER_HALF, INNER_HALF * 2, INNER_HALF * 2);
    strokeShadow(context, WOOD_GRAIN, 0.22, 0.062);
    trayOutline(context, 0);
    strokeShadow(context, WOOD_GRAIN, 0.22, 0.062);
    paintFelt(context, next);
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

/** The face of a kept Chance card lying beside its holder's cash. */
export function heldCardTexture(card: KeepCard) {
  const angel = card === "Guardian Angel";
  const escapeCard = card === "Escape";
  const frame = angel ? "#e0a21c" : escapeCard ? "#2b6f9e" : "#1f8f84";
  return canvasTexture(200, 280, (context) => {
    context.fillStyle = frame;
    context.fillRect(0, 0, 200, 280);
    context.fillStyle = PAPER;
    context.beginPath();
    context.roundRect(16, 16, 168, 248, 12);
    context.fill();
    context.fillStyle = angel ? "#ffd965" : escapeCard ? "#b7edfa" : "#7fd6c8";
    context.beginPath();
    context.roundRect(28, 28, 144, 146, 8);
    context.fill();
    context.strokeStyle = INK;
    context.lineWidth = 5;
    if (angel) {
      context.fillStyle = "#ffffff";
      for (const side of [-1, 1]) {
        context.beginPath();
        context.ellipse(
          100 + side * 34,
          108,
          34,
          18,
          side * -0.5,
          0,
          Math.PI * 2,
        );
        context.fill();
        context.stroke();
      }
      context.fillStyle = "#f6d68a";
      context.beginPath();
      context.arc(100, 104, 18, 0, Math.PI * 2);
      context.fill();
      context.stroke();
      context.strokeStyle = "#e3a422";
      context.lineWidth = 7;
      context.beginPath();
      context.ellipse(100, 68, 26, 8, 0, 0, Math.PI * 2);
      context.stroke();
    } else if (escapeCard) {
      // An open door marks the retained Island escape card.
      context.strokeRect(68, 54, 64, 100);
      context.beginPath();
      context.moveTo(68, 54);
      context.lineTo(110, 70);
      context.lineTo(110, 150);
      context.lineTo(68, 154);
      context.closePath();
      context.stroke();
      context.fillStyle = INK;
      context.beginPath();
      context.arc(98, 110, 4, 0, Math.PI * 2);
      context.fill();
    } else {
      context.fillStyle = INK;
      context.font = `900 104px ${DISPLAY_FONT}`;
      context.fillText("%", 100, 104);
    }
    // Printed lines stand in for the card text.
    context.fillStyle = frame;
    for (const [y, width] of [
      [198, 130],
      [222, 112],
      [246, 76],
    ]) {
      context.fillRect(100 - width / 2, y, width, 9);
    }
  });
}
