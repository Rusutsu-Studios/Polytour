import type { Vec3 } from "../board-layout.js";
import { reflectionsImage } from "../pawns/files.js";
import type { BuildingName } from "./cities.js";
import { buildingOf } from "./files.js";
import {
  buildingView,
  drawBuilding,
  FRAME,
  type Light,
  type Picture,
  readLight,
} from "./picture.js";

// The board's own buildings, drawn once into a still picture for the city card and
// the purchase window. This file brings three.js along: the interface may only load
// it lazily, with the buildings themselves (`loadBuildings`).

/** The ground of CityIllustration rises by half its width: 30 degrees. */
export const CARD_DIRECTION: Vec3 = [1, Math.sqrt(2 / 3), 1];
/** Pixels per unit of the drawing: sharp on a dense screen too. */
export const DENSITY = 2;
/** Drawn finer, then averaged: windows and railings stay clean. */
const FINER = 2;

export function paper(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const context = canvas.getContext("2d");
  // Whoever holds the picture shows a plain block instead.
  if (!context) throw new Error("This browser draws no pictures.");
  return { canvas, context };
}

/** A picture on a canvas, `finer` times smaller than it was drawn. */
export function printed({ width, height, pixels }: Picture, finer = 1) {
  const large = paper(width, height);
  large.context.putImageData(new ImageData(pixels, width, height), 0, 0);
  if (finer === 1) return large.canvas;
  const small = paper(width / finer, height / finer);
  small.context.imageSmoothingQuality = "high";
  small.context.drawImage(large.canvas, 0, 0, width / finer, height / finer);
  return small.canvas;
}

let light: Light | undefined;
function boardLight() {
  if (light) return light;
  const image = reflectionsImage();
  const { context } = paper(image.width, image.height);
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  light = readLight(data, image.width, image.height);
  return light;
}

/** One building in its owner's colour, `scale` units of the drawing per unit. */
export function buildingPicture(
  of: BuildingName,
  color: string,
  scale: number,
) {
  const view = buildingView(CARD_DIRECTION, scale * DENSITY * FINER);
  return printed(
    drawBuilding(buildingOf(of), color, view, boardLight()),
    FINER,
  );
}

/** Where a picture lies around the middle of its lot, in units of the drawing. */
export const pictureFrame = (scale: number) => ({
  x: (-FRAME.width * scale) / 2,
  y: (FRAME.ground - FRAME.height) * scale,
  width: FRAME.width * scale,
  height: FRAME.height * scale,
});
