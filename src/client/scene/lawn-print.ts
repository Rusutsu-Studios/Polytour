import { LAWN_HALF, type Vec2 } from "./board-layout.js";
import { canvasTexture, INK, mix, noise } from "./board-textures.js";
import { DICE_RING, quarterTurn, STONES } from "./lawn-layout.js";

// The mown lawn in the middle of the board and its flat markings.

const SIZE = 1536;
const UNIT = SIZE / (LAWN_HALF * 2);
const GRASS = "#9fcb59";
const GRASS_LIGHT = "#a9d264";
const CHALK = "#f4f0d8";

export function lawnTexture() {
  const variant = String(
    (globalThis as { __lawn?: string }).__lawn ?? "frames",
  );
  return canvasTexture(SIZE, SIZE, (context) => {
    context.fillStyle = GRASS;
    context.fillRect(0, 0, SIZE, SIZE);
    // Canvas x is world x and canvas y is world z.
    context.setTransform(UNIT, 0, 0, UNIT, SIZE / 2, SIZE / 2);
    const light = variant.includes("strong") ? "#b2d96c" : GRASS_LIGHT;
    context.fillStyle = light;
    if (variant.startsWith("frames")) {
      const band = LAWN_HALF / 8;
      for (let half = LAWN_HALF; half > 0; half -= band * 2) {
        context.beginPath();
        context.rect(-half, -half, half * 2, half * 2);
        const inner = half - band;
        context.rect(-inner, -inner, inner * 2, inner * 2);
        context.fill("evenodd");
      }
    } else if (variant.startsWith("check")) {
      const count = 9;
      const step = (LAWN_HALF * 2) / count;
      for (let row = 0; row < count; row++)
        for (let column = 0; column < count; column++) {
          const tone = (row % 2) + (column % 2);
          context.fillStyle = [mix(GRASS, light, 0), mix(GRASS, light, 0.6), mix(GRASS, light, 1.3)][tone];
          context.fillRect(
            -LAWN_HALF + column * step,
            -LAWN_HALF + row * step,
            step,
            step,
          );
        }
    } else if (variant.startsWith("rays")) {
      // Stripes lead from the lots to the middle, mitred on the diagonals.
      for (let side = 0; side < 4; side++) {
        context.save();
        context.rotate((side * Math.PI) / 2);
        context.beginPath();
        context.moveTo(0, 0);
        context.lineTo(-LAWN_HALF, -LAWN_HALF);
        context.lineTo(LAWN_HALF, -LAWN_HALF);
        context.clip();
        for (let lot = -3; lot <= 3; lot += 2)
          context.fillRect(lot - 0.5, -LAWN_HALF, 1, LAWN_HALF);
        context.restore();
      }
    } else if (variant.startsWith("diagonal")) {
      context.save();
      context.rotate(Math.PI / 4);
      const step = 0.7;
      for (let stripe = -7; stripe < 7; stripe += 2)
        context.fillRect(stripe * step - step / 2, -6, step, 12);
      context.restore();
    } else {
      const step = (LAWN_HALF * 2) / 14;
      for (let stripe = 0; stripe < 14; stripe += 2)
        context.fillRect(-LAWN_HALF + stripe * step, -LAWN_HALF, step, LAWN_HALF * 2);
    }
    const next = noise(38);
    // Blades of grass, only a little darker or lighter than the lawn.
    context.lineWidth = 0.009;
    context.lineCap = "round";
    for (let blade = 0; blade < 3400; blade++) {
      const x = (next() * 2 - 1) * LAWN_HALF;
      const z = (next() * 2 - 1) * LAWN_HALF;
      const length = 0.03 + next() * 0.035;
      context.strokeStyle = next() < 0.6 ? mix(GRASS, INK, 0.12) : mix(light, "#ffffff", 0.3);
      context.beginPath();
      context.moveTo(x, z);
      // Blades point up the screen, which is toward the back corner.
      context.lineTo(x - length + (next() - 0.5) * 0.02, z - length + (next() - 0.5) * 0.02);
      context.stroke();
    }
    // The dice ring: a round of shorter grass inside a chalk line.
    context.fillStyle = mix(light, "#fff9d8", 0.22);
    context.beginPath();
    context.arc(0, 0, DICE_RING.radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = mix(light, "#fff9d8", 0.32);
    context.beginPath();
    context.arc(0, 0, DICE_RING.radius * 0.66, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = CHALK;
    context.lineWidth = DICE_RING.width;
    context.beginPath();
    context.arc(0, 0, DICE_RING.radius, 0, Math.PI * 2);
    context.stroke();
    // Stepping stones to each corner.
    for (let turns = 0; turns < 4; turns++)
      for (const [index, distance] of STONES.entries()) {
        const along = distance * Math.SQRT1_2;
        const sway = (index % 2 ? 1 : -1) * 0.025;
        const [x, z]: Vec2 = quarterTurn([along + sway, along - sway], turns);
        const [rx, rz] = [0.1 + next() * 0.02, 0.085 + next() * 0.02];
        const turn = next() * Math.PI;
        for (const [dx, dz, fill, grow] of [
          [0.018, 0.018, mix(GRASS, INK, 0.28), 1.08],
          [0, 0, "#efe8d2", 1],
        ] as const) {
          context.fillStyle = fill;
          context.beginPath();
          context.ellipse(x + dx, z + dz, rx * grow, rz * grow, turn, 0, Math.PI * 2);
          context.fill();
        }
      }
    // Daisies and buttercups in small patches near the edge.
    for (let turns = 0; turns < 4; turns++)
      for (const [px, pz, color] of [
        [3.05, 0.5, "#fffdf2"],
        [2.7, -0.75, "#ffe27a"],
        [0.75, 2.75, "#fffdf2"],
        [2.35, 1.1, "#fffdf2"],
        [1.2, 2.3, "#ffd7e2"],
      ] as const)
        for (let flower = 0; flower < 6; flower++) {
          const [x, z] = quarterTurn([px + (next() - 0.5) * 0.55, pz + (next() - 0.5) * 0.55], turns);
          for (let petal = 0; petal < 5; petal++) {
            const angle = (petal * Math.PI * 2) / 5;
            context.fillStyle = color;
            context.beginPath();
            context.arc(x + Math.cos(angle) * 0.022, z + Math.sin(angle) * 0.022, 0.017, 0, Math.PI * 2);
            context.fill();
          }
          context.fillStyle = color === "#ffe27a" ? "#f0a92c" : "#ffcb45";
          context.beginPath();
          context.arc(x, z, 0.014, 0, Math.PI * 2);
          context.fill();
        }
    context.strokeStyle = "#5f8f3a40";
    context.lineWidth = 0.06;
    context.strokeRect(-LAWN_HALF + 0.03, -LAWN_HALF + 0.03, LAWN_HALF * 2 - 0.06, LAWN_HALF * 2 - 0.06);
  });
}
