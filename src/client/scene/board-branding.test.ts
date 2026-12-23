import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NAME_LENGTH,
  sideNamesGeometry,
  sideNamesTexture,
} from "./board-branding.js";
import { boardViewRotation, initializeBoardCamera } from "./board-framing.js";
import { BASE_HALF, BOARD_BOTTOM, BOARD_SEAM } from "./board-layout.js";

const { matrixWorldInverse } = initializeBoardCamera(
  new THREE.OrthographicCamera(),
);
const geometry = sideNamesGeometry();
const position = geometry.getAttribute("position");
const normal = geometry.getAttribute("normal");
const uv = geometry.getAttribute("uv");
const VERTICES = position.count / 4;

/** One print once the board has turned, as the camera sees it. */
function seenPrint(print: number, yaw: number) {
  const first = print * VERTICES;
  const view = new THREE.Matrix4()
    .makeRotationFromQuaternion(boardViewRotation({ yaw, pitch: 0 }))
    .premultiply(matrixWorldInverse);
  const vertices = Array.from({ length: VERTICES }, (_, n) => first + n);
  const top = Math.max(...vertices.map((vertex) => uv.getY(vertex)));
  const corner = (right: boolean, high: boolean) => {
    const found = vertices.find(
      (vertex) =>
        uv.getX(vertex) === Number(right) && (uv.getY(vertex) === top) === high,
    );
    if (found === undefined) throw new Error("Expected a rectangular print");
    return new THREE.Vector3()
      .fromBufferAttribute(position, found)
      .applyMatrix4(view);
  };
  return {
    // The logo fills the upper half of the texture, the studio the lower one.
    name: top === 1 ? "logo" : "studio",
    faces:
      new THREE.Vector3()
        .fromBufferAttribute(normal, first)
        .transformDirection(view).z > 0,
    topLeft: corner(false, true),
    bottomLeft: corner(false, false),
    bottomRight: corner(true, false),
  };
}

describe("the names on the board's side", () => {
  it("stay on the thick base, below the rim and the lots", () => {
    for (let vertex = 0; vertex < position.count; vertex++) {
      expect(position.getY(vertex)).toBeGreaterThanOrEqual(BOARD_BOTTOM - 1e-6);
      expect(position.getY(vertex)).toBeLessThanOrEqual(BOARD_SEAM + 1e-6);
      const out = Math.max(
        Math.abs(position.getX(vertex)),
        Math.abs(position.getZ(vertex)),
      );
      expect(out).toBeGreaterThan(BASE_HALF);
      expect(out).toBeLessThan(BASE_HALF + 0.01);
    }
  });

  it.each([0, 1, 2, 3])(
    "show one of each, upright, after %i quarter turns",
    (quarters) => {
      const visible = [0, 1, 2, 3]
        .map((print) => seenPrint(print, (quarters * Math.PI) / 2))
        .filter(({ faces }) => faces);
      expect(visible.map(({ name }) => name).sort()).toEqual([
        "logo",
        "studio",
      ]);
      for (const { topLeft, bottomLeft, bottomRight } of visible) {
        expect(bottomRight.x).toBeGreaterThan(bottomLeft.x);
        expect(topLeft.x).toBeCloseTo(bottomLeft.x, 5);
        expect(topLeft.y).toBeGreaterThan(bottomLeft.y);
      }
      // One on each side of the front corner.
      const [a, b] = visible;
      expect(a.bottomLeft.x * b.bottomLeft.x).toBeLessThan(0);
    },
  );
});

/**
 * Records what a painter draws, in board units along the side from its middle.
 * `advance` is the width of one letter for a letter size of 1.
 */
function paintedNames(advance: number) {
  const marks: { row: number; text: string; left: number; right: number }[] =
    [];
  const frames: { x: number; y: number; scale: number }[] = [];
  let frame = { x: 0, y: 0, scale: 1 };
  const canvas = { width: 0, height: 0, getContext: () => context };
  const note = (text: string, left: number, right: number) => {
    const unit = canvas.width / NAME_LENGTH;
    marks.push({
      row: Math.floor(frame.y / (canvas.height / 2)),
      text,
      left: (frame.x + left * frame.scale) / unit - NAME_LENGTH / 2,
      right: (frame.x + right * frame.scale) / unit - NAME_LENGTH / 2,
    });
  };
  const context = {
    font: "",
    letterSpacing: "0px",
    textAlign: "left",
    measureText: (text: string) => ({
      width:
        text.length * advance * Number(/([\d.]+)px/.exec(context.font)?.[1]),
    }),
    fillText(text: string, x: number) {
      const width = context.measureText(text).width;
      const spread =
        width + (text.length - 1) * Number.parseFloat(context.letterSpacing);
      const left = context.textAlign === "center" ? x - width / 2 : x;
      note(text, left, left + spread);
    },
    arc: (x: number, _y: number, radius: number) =>
      note("circle", x - radius, x + radius),
    roundRect: (x: number, _y: number, width: number) =>
      note("square", x, x + width),
    save: () => frames.push({ ...frame }),
    restore: () => {
      frame = frames.pop() ?? frame;
    },
    translate: (x: number, y: number) => {
      frame = { ...frame, x: frame.x + x, y: frame.y + y };
    },
    scale: (x: number) => {
      frame = { ...frame, scale: frame.scale * x };
    },
    rotate: () => undefined,
    beginPath: () => undefined,
    fill: () => undefined,
    stroke: () => undefined,
  };
  vi.stubGlobal("document", { createElement: () => canvas });
  sideNamesTexture().dispose();
  return [0, 1].map((row) => marks.filter((mark) => mark.row === row));
}

describe("the painted names", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // A narrow letter, the usual one and a wide replacement font.
  it.each([0.5, 0.62, 0.95])(
    "keep their marks and stay on the side with letters %f wide",
    (advance) => {
      const [logo, studio] = paintedNames(advance);
      expect(logo.map(({ text }) => text)).toEqual([
        ...Array(4).fill("square"),
        "polytour",
        "circle",
      ]);
      expect(studio.map(({ text }) => text)).toEqual([
        "Rusutsu Studios",
        "circle",
        "R",
      ]);
      for (const { left, right } of [...logo, ...studio]) {
        expect(left).toBeGreaterThan(-NAME_LENGTH / 2);
        expect(right).toBeLessThan(NAME_LENGTH / 2);
      }
      // The name never runs into what follows it, and the ring holds its R.
      const [name, ring, letter] = studio;
      expect(name.right).toBeLessThan(ring.left);
      expect(letter.left).toBeGreaterThan(ring.left);
      expect(letter.right).toBeLessThan(ring.right);
      const [word, dot] = logo.slice(4);
      expect(
        Math.max(...logo.slice(0, 4).map(({ right }) => right)),
      ).toBeLessThan(word.left);
      expect(word.right).toBeLessThan(dot.left);
    },
  );

  it("run the studio's name over most of the side", () => {
    const [, studio] = paintedNames(0.62);
    const [name, ring] = studio;
    expect((ring.right - name.left) / (2 * BASE_HALF)).toBeGreaterThan(0.6);
    // Centred, but for half the width of the ring's stroke.
    expect(name.left + ring.right).toBeCloseTo(0, 1);
  });
});
