import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  BOARD_ELEVATION,
  boardViewRotation,
  frameBoard,
  initializeBoardCamera,
  matchInsets,
  panToSpace,
} from "../scene/board-framing.js";
import {
  BOARD_HALF,
  LOT_TOP,
  tileCenter,
  tilePoint,
  tileSize,
} from "../scene/board-layout.js";
import {
  type BoardWindow,
  boardSpan,
  dockInsets,
  dockRelease,
  SHEET,
  type SheetDock,
  type SheetSide,
  sheetSide,
} from "./sheet-dock.js";

const WINDOWS: BoardWindow[] = [
  { width: 1280, height: 720, ui: 1 },
  { width: 1440, height: 900, ui: 1 },
  { width: 1920, height: 1080, ui: 1.15 },
  { width: 2560, height: 1440, ui: 1.533 },
  { width: 3840, height: 2160, ui: 2.3 },
];
const SIDES: SheetSide[] = ["left", "right"];

const insets = (view: BoardWindow, dock: SheetDock | null = null) =>
  dockInsets(view, matchInsets(view.width, view.height, view.ui), dock);

/** A board point on screen, through the scene's own camera. */
function screen(view: BoardWindow, dock: SheetDock | null = null) {
  const { width, height, ui } = view;
  const camera = initializeBoardCamera(new THREE.OrthographicCamera());
  frameBoard(
    camera,
    width,
    height,
    false,
    1,
    undefined,
    ui,
    undefined,
    insets(view, dock),
  );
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
  const span = (project: ReturnType<typeof screen>) =>
    project(edge, -edge).x - project(-edge, edge).x;

  it("knows the width the scene gives the board", () => {
    for (const view of WINDOWS) {
      const drawn = span(screen(view));
      expect(boardSpan(view, insets(view))).toBeGreaterThanOrEqual(drawn - 1);
      expect(boardSpan(view, insets(view))).toBeLessThan(drawn * 1.03);
    }
  });

  it("leaves the whole board between the rail and a full sheet", () => {
    for (const view of WINDOWS)
      for (const side of SIDES) {
        const project = screen(view, { side, compact: false });
        const from = side === "right" ? SHEET.rail : SHEET.left + SHEET.width;
        const to = side === "right" ? SHEET.width + SHEET.gutter : 0;
        expect(project(-edge, edge).x).toBeGreaterThan(from * view.ui);
        expect(project(edge, -edge).x).toBeLessThan(view.width - to * view.ui);
        expect(span(project) / span(screen(view))).toBeGreaterThan(0.8);
        // Below the players and above the action, like the board alone.
        const { top, bottom } = insets(view);
        expect(project(-edge, -edge).y).toBeGreaterThan(top);
        expect(project(edge, edge).y).toBeLessThan(view.height - bottom);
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
        const project = screen(view, { side, compact: true });
        const middle = project(0, 0).x - width / 2;
        expect(Math.sign(middle)).toBe(side === "right" ? -1 : 1);
        expect(span(project) / span(screen(view))).toBeGreaterThan(
          windowed.includes(view) ? 0.7 : 0.9,
        );
        const top = height - (SHEET.gutter + SHEET.compactHeight) * ui;
        const inner =
          side === "right"
            ? width - (SHEET.gutter + SHEET.compactWidth) * ui
            : (SHEET.left + SHEET.compactWidth) * ui;
        for (let tile = 0; tile < 32; tile++) {
          const point = project(...tileCenter(tile));
          const beside = side === "right" ? point.x < inner : point.x > inner;
          expect(beside || point.y < top, `${width} ${side} ${tile}`).toBe(
            true,
          );
          expect(point.x).toBeGreaterThan(0);
          expect(point.x).toBeLessThan(width);
        }
      }
  });

  it("stays put without a sheet, and under a sheet that rises from below", () => {
    expect(insets(WINDOWS[0])).toEqual(matchInsets(1280, 720));
    const phone = { width: 390, height: 844, ui: 1 };
    expect(insets(phone, { side: "right", compact: false })).toEqual(
      matchInsets(390, 844),
    );
  });

  it("shows the whole space being decided at any zoom, turn and pan", () => {
    const turns = [
      { yaw: 0, pitch: 0 },
      { yaw: 0.9, pitch: BOARD_ELEVATION.min - BOARD_ELEVATION.default },
      { yaw: -2.2, pitch: BOARD_ELEVATION.max - BOARD_ELEVATION.default },
    ];
    for (const view of WINDOWS.slice(0, 3))
      for (const side of SIDES)
        for (const zoom of [1, 1.4, 2])
          for (const turn of turns) {
            const { width, height, ui } = view;
            const rotation = boardViewRotation(turn);
            const free = insets(view, { side, compact: false });
            const camera = initializeBoardCamera(
              new THREE.OrthographicCamera(),
            );
            const frameAt = (pan: { x: number; y: number }) =>
              frameBoard(
                camera,
                width,
                height,
                false,
                zoom,
                pan,
                ui,
                rotation,
                free,
              );
            for (let tile = 0; tile < 32; tile++) {
              // The player had looked at the opposite edge of the board.
              const before = frameAt({ x: side === "left" ? 99 : -99, y: 99 });
              const pan = panToSpace(
                camera,
                width,
                height,
                before,
                tile,
                rotation,
                ui,
              );
              const after = frameAt(pan);
              expect(after.pan).toEqual(pan);
              const [along, inward] = tileSize(tile);
              for (const u of [-along / 2, along / 2])
                for (const v of [-inward / 2, inward / 2]) {
                  const [x, z] = tilePoint(tile, u, v);
                  const point = new THREE.Vector3(x, LOT_TOP, z)
                    .applyQuaternion(rotation)
                    .project(camera);
                  const left = ((point.x + 1) * width) / 2;
                  const down = ((1 - point.y) * height) / 2;
                  const place = `${width} ${side} x${zoom} ${turn.yaw} ${tile}`;
                  expect(left, place).toBeGreaterThan(free.left - 1);
                  expect(left, place).toBeLessThan(width - free.right + 1);
                  expect(down, place).toBeGreaterThan(free.top - 1);
                  expect(down, place).toBeLessThan(height - free.bottom + 1);
                }
              // A space already in view does not move again.
              const again = panToSpace(
                camera,
                width,
                height,
                after,
                tile,
                rotation,
                ui,
              );
              expect(again.x).toBeCloseTo(pan.x, 6);
              expect(again.y).toBeCloseTo(pan.y, 6);
            }
          }
  });
});

describe("the board coming back", () => {
  const calm = {
    moving: false,
    covered: false,
    playsHere: true,
    rolls: false,
    setAside: false,
    openedByPlayer: false,
  };
  it("waits for the next linked decision, and for everything that moves", () => {
    expect(dockRelease(calm)).toBe("after-calm");
    expect(dockRelease({ ...calm, moving: true })).toBe("wait");
    expect(dockRelease({ ...calm, moving: true, playsHere: false })).toBe(
      "wait",
    );
    expect(dockRelease({ ...calm, covered: true })).toBe("wait");
  });
  it("is immediate once the turn has passed or the player asks for it", () => {
    expect(dockRelease({ ...calm, playsHere: false })).toBe("now");
    // The roll button never slides away from the pointer after it appears.
    expect(dockRelease({ ...calm, rolls: true })).toBe("now");
    expect(dockRelease({ ...calm, rolls: true, moving: true })).toBe("wait");
    expect(dockRelease({ ...calm, setAside: true })).toBe("now");
    expect(dockRelease({ ...calm, openedByPlayer: true, moving: true })).toBe(
      "now",
    );
  });
});
