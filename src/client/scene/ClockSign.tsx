import { useMemo } from "react";
import * as THREE from "three";
import MatchClock from "../ui/MatchClock.js";
import type { MatchClockState } from "../ui/match-clock.js";
import {
  type BoardPan,
  frameBoard,
  initializeBoardCamera,
} from "./board-framing.js";
import "./ClockSign.css";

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
  spot,
  letter,
  ui,
}: {
  clock: MatchClockState;
  width: number;
  height: number;
  zoom: number;
  pan: BoardPan;
  rotation: THREE.Quaternion;
  /** The middle of its lower edge, from `towerLabels`. */
  spot: THREE.Vector3;
  /** Its letter height in board units, from `signLetter`. */
  letter: number;
  /** The zoom of the page's HUD, which sets the bands around the board. */
  ui: number;
}) {
  const style = useMemo(() => {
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
    const point = spot.clone().applyQuaternion(rotation).project(camera);
    return {
      left: ((point.x + 1) * width) / 2,
      top: ((1 - point.y) * height) / 2,
      fontSize: letter / unitsPerPixel,
    };
  }, [width, height, zoom, pan, rotation, spot, letter, ui]);
  if (!style) return null;
  return <MatchClock clock={clock} className="board-clock" style={style} />;
}
