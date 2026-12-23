import type { Vec3 } from "../board-layout.js";
import { toyLine } from "../ink.js";
import { lotModels } from "../models.js";
import type { HotelCity } from "./cities.js";
import { HOTELS } from "./index.js";
import { drawModel, FRAME, hotelView, type Picture } from "./picture.js";

// The board's own buildings, drawn once into a still picture for the city card
// and the purchase window. This file brings three.js along: the interface may
// only load it lazily.

/** What any lot may carry, built once: a purchase window shows several levels. */
const LOTS = lotModels();

export type HotelImageProps = {
  /** A city's own Hotel, or what any lot may carry. */
  of: HotelCity | keyof typeof LOTS;
  /** The owner's colour. */
  color: string;
  /** Where the middle of the lot sits in the drawing around the picture. */
  x: number;
  y: number;
  /** Units of that drawing per unit of the board. */
  scale: number;
};

/** The ground of CityIllustration rises by half its width: 30 degrees. */
export const CARD_DIRECTION: Vec3 = [1, Math.sqrt(2 / 3), 1];
/** Pixels per unit of the drawing: sharp on a dense screen too. */
const DENSITY = 2;

const isCity = (of: HotelImageProps["of"]): of is HotelCity => of in HOTELS;

const drawn = new Map<string, { href: string; picture: Picture }>();

function draw(of: HotelImageProps["of"], color: string, scale: number) {
  const key = `${of} ${color} ${scale}`;
  const known = drawn.get(key);
  if (known) return known;
  const model = isCity(of) ? HOTELS[of]() : LOTS[of];
  const picture = drawModel(
    model,
    color,
    hotelView(CARD_DIRECTION, scale * DENSITY),
    toyLine(model.body, model.trim),
  );
  const canvas = document.createElement("canvas");
  canvas.width = picture.width;
  canvas.height = picture.height;
  const context = canvas.getContext("2d");
  // The caller's own drawing stands in for a picture that cannot be made.
  if (!context) throw new Error("This browser draws no pictures.");
  context.putImageData(
    new ImageData(picture.pixels, picture.width, picture.height),
    0,
    0,
  );
  const made = { href: canvas.toDataURL("image/png"), picture };
  drawn.set(key, made);
  return made;
}

/** One building of the board as an image inside an SVG drawing. */
export default function HotelImage({
  of,
  color,
  x,
  y,
  scale,
}: HotelImageProps) {
  const { href, picture } = draw(of, color, scale);
  const width = picture.width / DENSITY;
  const height = picture.height / DENSITY;
  return (
    <image
      href={href}
      x={x - width / 2}
      y={y - height + FRAME.ground * scale}
      width={width}
      height={height}
    />
  );
}
