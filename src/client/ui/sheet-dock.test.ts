import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { frameBoard, initializeBoardCamera } from "../scene/board-framing.js";
import { BOARD_HALF, LOT_TOP, tileCenter } from "../scene/board-layout.js";
import {
  type BoardWindow,
  boardAside,
  boardSpan,
  SHEET,
  type SheetSide,
  sheetSide,
} from "./sheet-dock.js";

const WINDOWS: BoardWindow[] = [
  { width: 1280, height: 720, ui: 1 },
  { width: 1440, height: 900, ui: 1 },
  { width: 1920, height: 1080, ui: 1 },
  { width: 2560, height: 1440, ui: 1.333 },
  { width: 3840, height: 2160, ui: 2 },
];
const SIDES: SheetSide[] = ["left", "right"];

/** A board point on screen, through the scene's own camera. */
function screen({ width, height, ui }: BoardWindow) {
  const camera = initializeBoardCamera(new THREE.OrthographicCamera());
  frameBoard(camera, width, height, false, 1, undefined, ui);
  return (x: number, z: number) => {
    const point = new THREE.Vector3(x, LOT_TOP, z).project(camera);
    return {
      x: ((point.x + 1) * width) / 2,
      y: ((1 - point.y) * height) / 2,
    };
  };
}

describe("the side a sheet docks on", () => {
  it("is opposite the space on screen, for every space", () => {
    const project = screen(WINDOWS[1]);
    for (let tile = 0; tile < 32; tile++) {
      const [x, z] = tileCenter(tile);
      const across = project(x, z).x - WINDOWS[1].width / 2;
      expect(sheetSide(tile), `space ${tile}`).toBe(
        across > 1 ? "left" : "right",
      );
    }
  });

  it("follows a board the player has turned", () => {
    // The island is the left corner; half a turn brings it to the right.
    expect(sheetSide(8)).toBe("right");
    expect(sheetSide(8, Math.PI)).toBe("left");
    expect(sheetSide(24)).toBe("left");
    expect(sheetSide(24, Math.PI)).toBe("right");
    // A quarter turn sends Start, at the front, to the right corner.
    expect(sheetSide(0, Math.PI / 2)).toBe("left");
  });
});

describe("the board stepping aside", () => {
  const edge = BOARD_HALF + 0.08;

  it("knows the width the scene gives the board", () => {
    for (const view of WINDOWS) {
      const project = screen(view);
      const span = project(edge, -edge).x - project(-edge, edge).x;
      expect(boardSpan(view)).toBeGreaterThanOrEqual(span - 1);
      expect(boardSpan(view)).toBeLessThan(span * 1.03);
    }
  });

  it("leaves the whole board between the rail and a full sheet", () => {
    for (const view of WINDOWS)
      for (const side of SIDES) {
        const { x, scale } = boardAside(view, { side, compact: false });
        const middle = view.width / 2 + x;
        const half = (boardSpan(view) * scale) / 2;
        const from = side === "right" ? SHEET.rail : SHEET.left + SHEET.width;
        const to = side === "right" ? SHEET.width + SHEET.gutter : 0;
        expect(middle - half).toBeGreaterThan(from * view.ui);
        expect(middle + half).toBeLessThan(view.width - to * view.ui);
        expect(scale).toBeGreaterThan(0.8);
      }
  });

  it("keeps every space clear of the corner sheet it is chosen from", () => {
    const windowed = [
      { width: 1024, height: 768, ui: 1 },
      { width: 1280, height: 900, ui: 1 },
    ];
    for (const view of [...WINDOWS, ...windowed])
      for (const side of SIDES) {
        const { width, height, ui } = view;
        const { x, y, scale } = boardAside(view, { side, compact: true });
        expect(Math.sign(x)).toBe(side === "right" ? -1 : 1);
        expect(scale).toBeGreaterThan(windowed.includes(view) ? 0.7 : 0.9);
        const project = screen(view);
        const top = height - (SHEET.gutter + SHEET.compactHeight) * ui;
        const inner =
          side === "right"
            ? width - (SHEET.gutter + SHEET.compactWidth) * ui
            : (SHEET.left + SHEET.compactWidth) * ui;
        for (let tile = 0; tile < 32; tile++) {
          const point = project(...tileCenter(tile));
          const left = width / 2 + x + (point.x - width / 2) * scale;
          const down = height / 2 + y + (point.y - height / 2) * scale;
          const beside = side === "right" ? left < inner : left > inner;
          expect(beside || down < top, `${width} ${side} ${tile}`).toBe(true);
          expect(left).toBeGreaterThan(0);
          expect(left).toBeLessThan(width);
        }
      }
  });

  it("stays put without a sheet, and under a sheet that rises from below", () => {
    expect(boardAside(WINDOWS[0], null)).toEqual({ x: 0, y: 0, scale: 1 });
    expect(
      boardAside(
        { width: 390, height: 844, ui: 1 },
        { side: "right", compact: false },
      ),
    ).toEqual({ x: 0, y: 0, scale: 1 });
  });
});
