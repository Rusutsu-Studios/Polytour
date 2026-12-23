import * as THREE from "three";
import {
  type BoardPan,
  boardViewRotation,
  frameBoard,
  initializeBoardCamera,
} from "../scene/board-framing.js";
import { LOT_TOP, tilePoint, tileSize } from "../scene/board-layout.js";

/** How the 3D board is framed now, as its layer publishes it. */
export type BoardView = {
  readonly width: number;
  readonly height: number;
  readonly zoom: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly pan: BoardPan;
  /** The interface zoom the framing keeps clear of. */
  readonly ui: number;
};
/** A space on screen: its middle, its lowest edge and the point above it. */
export type LotSpot = {
  readonly x: number;
  readonly bottom: number;
  readonly tip: number;
};

/** The marker's tip clears a house, not a hotel: it must stay near its lot. */
const TIP_HEIGHT = LOT_TOP + 0.62;

const camera = initializeBoardCamera(new THREE.OrthographicCamera());
const point = new THREE.Vector3();

/** Where a space stands, in the pixels of the board's own layer. */
export function lotSpot(tile: number, view: BoardView): LotSpot {
  const rotation = boardViewRotation(view);
  frameBoard(
    camera,
    view.width,
    view.height,
    false,
    view.zoom,
    view.pan,
    view.ui,
    rotation,
  );
  const project = (along: number, inward: number, y: number) => {
    const [x, z] = tilePoint(tile, along, inward);
    point.set(x, y, z).applyQuaternion(rotation).project(camera);
    return {
      x: ((point.x + 1) / 2) * view.width,
      y: ((1 - point.y) / 2) * view.height,
    };
  };
  const [length, depth] = tileSize(tile);
  const corners = [-1, 1].flatMap((along) =>
    [-1, 1].map((inward) =>
      project((along * length) / 2, (inward * depth) / 2, LOT_TOP),
    ),
  );
  const tip = project(0, 0, TIP_HEIGHT);
  return {
    x: tip.x,
    bottom: Math.max(...corners.map((corner) => corner.y)),
    tip: tip.y,
  };
}
