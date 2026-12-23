import { useMemo } from "react";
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
import { clockPrint } from "./plaza-labels.js";
import "./PlazaClock.css";

/**
 * The time left, painted on the plaza in front of the dice. It is page text laid
 * flat with the scene's own projection, like the prices of a forced sale: sharp
 * at every zoom and graphics level, found by screen readers, and the board does
 * not render for each second.
 */
export default function PlazaClock({
  clock,
  width,
  height,
  zoom,
  pan,
  orientation,
  ui,
}: {
  clock: MatchClockState;
  width: number;
  height: number;
  zoom: number;
  pan: BoardPan;
  orientation: BoardOrientation;
  /** The zoom of the page's HUD, which sets the bands around the board. */
  ui: number;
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
    const { spot, letter, squash } = clockPrint(orientation);
    const point = spot.applyQuaternion(rotation).project(camera);
    return {
      left: ((point.x + 1) * width) / 2,
      top: ((1 - point.y) * height) / 2,
      fontSize: letter / unitsPerPixel,
      transform: `translateX(-50%) scaleY(${squash.toFixed(4)})`,
    };
  }, [width, height, zoom, pan, orientation, ui]);
  if (!style) return null;
  return <MatchClock clock={clock} className="plaza-clock" style={style} />;
}
