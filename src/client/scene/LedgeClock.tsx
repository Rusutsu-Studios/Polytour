import { useEffect, useMemo } from "react";
import * as THREE from "three";
import MatchClock from "../ui/MatchClock.js";
import type { MatchClockState } from "../ui/match-clock.js";
import {
  type BoardOrientation,
  type BoardPan,
  boardViewRotation,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import { ledgePrint } from "./time-ledge.js";
import "./LedgeClock.css";

/**
 * The time left, printed on the ledge at the board's front corner. It is page
 * text laid on that face with the scene's own projection, like the prices of a
 * forced sale: sharp at every zoom and graphics level, found by screen readers,
 * and the board does not render for each second.
 */
export default function LedgeClock({
  clock,
  width,
  height,
  zoom,
  pan,
  orientation,
  scale,
  ui,
  onShown,
}: {
  clock: MatchClockState;
  width: number;
  height: number;
  zoom: number;
  pan: BoardPan;
  orientation: BoardOrientation;
  /** The size of the ledge, from `ledgeScale`. */
  scale: number;
  /** The zoom of the page's HUD, which sets the bands around the board. */
  ui: number;
  /** Tells whether the ledge is on screen; the page shows the time otherwise. */
  onShown?: (shown: boolean) => void;
}) {
  const style = useMemo(() => {
    if (!width || !height) return null;
    const camera = initializeBoardCamera(new THREE.OrthographicCamera());
    const rotation = boardViewRotation(orientation);
    const { unitsPerPixel } = frameBoard(
      camera,
      width,
      height,
      false,
      zoom,
      pan,
      ui,
      rotation,
    );
    const { spot, letter, matrix } = ledgePrint(orientation, scale);
    const point = spot.applyQuaternion(rotation).project(camera);
    const left = ((point.x + 1) * width) / 2;
    const top = ((1 - point.y) * height) / 2;
    const fontSize = letter / unitsPerPixel;
    // A close or overhead view can leave the front corner outside the screen.
    if (
      Math.abs(left - width / 2) > width / 2 - fontSize * 2 ||
      Math.abs(top - height / 2) > height / 2 - fontSize / 2
    )
      return null;
    return {
      left,
      top,
      fontSize,
      transform: `translate(-50%, -50%) matrix(${matrix
        .map((value) => value.toFixed(4))
        .join(", ")}, 0, 0)`,
    };
  }, [width, height, zoom, pan, orientation, scale, ui]);
  const shown = style !== null;
  useEffect(() => {
    if (width && height) onShown?.(shown);
  }, [shown, width, height, onShown]);
  if (!style) return null;
  return <MatchClock clock={clock} className="ledge-clock" style={style} />;
}
