import { useMemo } from "react";
import * as THREE from "three";
import MatchClock from "../ui/MatchClock.js";
import type { MatchClockState } from "../ui/match-clock.js";
import {
  type BoardPan,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import { LAWN_TOP } from "./board-layout.js";
import { CLOCK_TOWER } from "./town-layout.js";
import "./ClockSign.css";

/** Letter height in board units, so the sign grows with the board. */
const SIGN_SIZE = 0.29;

/**
 * The time left, as page text over the tower's head: sharp and readable at every
 * zoom and graphics level, and the board does not render for each second. It
 * uses the scene's own projection, like the prices of a forced sale.
 */
export default function ClockSign({
  clock,
  width,
  height,
  zoom,
  pan,
  rotation,
  ui,
}: {
  clock: MatchClockState;
  width: number;
  height: number;
  zoom: number;
  pan: BoardPan;
  rotation: THREE.Quaternion;
  /** The zoom of the page's HUD, which sets the bands around the board. */
  ui: number;
}) {
  const spot = useMemo(() => {
    if (!width || !height) return null;
    const camera = initializeBoardCamera(new THREE.OrthographicCamera());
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
    const point = new THREE.Vector3(0, LAWN_TOP + CLOCK_TOWER.sign, 0)
      .applyQuaternion(rotation)
      .project(camera);
    return {
      left: ((point.x + 1) * width) / 2,
      top: ((1 - point.y) * height) / 2,
      fontSize: Math.max(width < 700 ? 13 : 18, SIGN_SIZE / unitsPerPixel),
    };
  }, [width, height, zoom, pan, rotation, ui]);
  if (!spot) return null;
  return <MatchClock clock={clock} className="board-clock" style={spot} />;
}
