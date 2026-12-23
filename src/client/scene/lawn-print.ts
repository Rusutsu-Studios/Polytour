import { LAWN_HALF, type Vec2 } from "./board-layout.js";
import { canvasTexture, INK, mix, noise } from "./board-textures.js";
import { DICE_RING, quarterTurn, STONE_RADIUS, STONES } from "./lawn-layout.js";

// The mown lawn in the middle of the board and its flat markings, all printed on
// one texture: the grass is cut in frames that follow the lots, and in rounds
// inside the ring where the dice land.

const PIXELS = 2048;
const UNIT = PIXELS / (LAWN_HALF * 2);
const GRASS = "#9bc855";
const GRASS_LIGHT = "#abd566";
const SUNLIT = "#fff9d8";
const CHALK = "#f6f2dc";
const STONE = "#f3ecd6";
/** Mown bands from the edge of the lawn to its center, and inside the ring. */
const FRAMES = 8;
const ROUNDS = 6;
const BLADES = 2600;

/** One patch of flowers on each quarter of the lawn, and its petals' colour. */
const PATCHES: readonly (readonly [Vec2, string])[] = [
  [[3.0, 0.55], "#ffffff"],
  [[2.98, -0.6], "#ffd3e0"],
  [[2.45, 1.35], "#ffffff"],
  [[1.3, 2.5], "#ffffff"],
];
/** The flowers of a patch: offset from its middle, and size. */
const FLOWERS: readonly (readonly [Vec2, number])[] = [
  [[0, 0], 0.034],
  [[0.17, 0.06], 0.027],
  [[-0.06, 0.18], 0.029],
  [[-0.17, -0.05], 0.024],
  [[0.08, -0.17], 0.026],
];
const QUARTERS = [0, 1, 2, 3] as const;

type Context = CanvasRenderingContext2D;

function dot(context: Context, x: number, z: number, radius: number) {
  context.beginPath();
  context.arc(x, z, radius, 0, Math.PI * 2);
  context.fill();
}

function mownFrames(context: Context) {
  context.fillStyle = GRASS;
  context.fillRect(-LAWN_HALF, -LAWN_HALF, LAWN_HALF * 2, LAWN_HALF * 2);
  for (let frame = 0; frame < FRAMES; frame++) {
    const half = LAWN_HALF * (1 - frame / FRAMES);
    context.fillStyle = frame % 2 ? GRASS : GRASS_LIGHT;
    context.fillRect(-half, -half, half * 2, half * 2);
  }
}

/** Blades of grass, only a little darker or lighter than the lawn. */
function blades(context: Context, next: () => number) {
  const dark = mix(GRASS, INK, 0.1);
  const light = mix(GRASS_LIGHT, "#ffffff", 0.28);
  context.lineWidth = 0.009;
  context.lineCap = "round";
  for (let blade = 0; blade < BLADES; blade++) {
    const x = (next() * 2 - 1) * LAWN_HALF;
    const z = (next() * 2 - 1) * LAWN_HALF;
    // They point up the screen, which is toward the back corner.
    const length = 0.03 + next() * 0.035;
    const lean = () => (next() - 0.5) * 0.02;
    context.strokeStyle = next() < 0.6 ? dark : light;
    context.beginPath();
    context.moveTo(x, z);
    context.lineTo(x - length + lean(), z - length + lean());
    context.stroke();
  }
}

/** Shorter grass mown in rounds, inside a chalk line. */
function diceRing(context: Context) {
  const { radius, width } = DICE_RING;
  for (let round = 0; round < ROUNDS; round++) {
    context.fillStyle = mix(round % 2 ? GRASS : GRASS_LIGHT, SUNLIT, 0.14);
    dot(context, 0, 0, radius * (1 - round / ROUNDS));
  }
  context.strokeStyle = CHALK;
  context.lineWidth = width;
  context.beginPath();
  context.arc(0, 0, radius, 0, Math.PI * 2);
  context.stroke();
}

function steppingStones(context: Context, next: () => number) {
  const shade = mix(GRASS, INK, 0.28);
  for (const turns of QUARTERS)
    for (const [index, distance] of STONES.entries()) {
      // Left foot, right foot.
      const sway = index % 2 ? 0.022 : -0.022;
      const along = distance * Math.SQRT1_2;
      const [x, z] = quarterTurn([along + sway, along - sway], turns);
      const long = STONE_RADIUS * (0.85 + next() * 0.15);
      const short = STONE_RADIUS * (0.7 + next() * 0.15);
      const angle = next() * Math.PI;
      const stone = (offset: number, grow: number) => {
        context.beginPath();
        context.ellipse(
          x + offset,
          z + offset,
          long * grow,
          short * grow,
          angle,
          0,
          Math.PI * 2,
        );
        context.fill();
      };
      context.fillStyle = shade;
      stone(0.02, 1.06);
      context.fillStyle = STONE;
      stone(0, 1);
    }
}

function flowerPatches(context: Context) {
  for (const turns of QUARTERS)
    for (const [[patchX, patchZ], petals] of PATCHES)
      for (const [[dx, dz], size] of FLOWERS) {
        const [x, z] = quarterTurn([patchX + dx, patchZ + dz], turns);
        context.fillStyle = petals;
        for (let petal = 0; petal < 5; petal++) {
          const angle = (petal / 5) * Math.PI * 2 + dx * 9;
          dot(
            context,
            x + Math.cos(angle) * size,
            z + Math.sin(angle) * size,
            size * 0.8,
          );
        }
        context.fillStyle = "#ffc53d";
        dot(context, x, z, size * 0.7);
      }
}

export function lawnTexture() {
  return canvasTexture(PIXELS, PIXELS, (context) => {
    // Canvas x is world x and canvas y is world z, in board units.
    context.setTransform(UNIT, 0, 0, UNIT, PIXELS / 2, PIXELS / 2);
    const next = noise(38);
    mownFrames(context);
    blades(context, next);
    diceRing(context);
    steppingStones(context, next);
    flowerPatches(context);
    // The lots around it stand a little higher and shade its edge.
    const edge = LAWN_HALF - 0.03;
    context.strokeStyle = "#5f8f3a40";
    context.lineWidth = 0.06;
    context.strokeRect(-edge, -edge, edge * 2, edge * 2);
  });
}
