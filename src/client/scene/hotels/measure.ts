import * as THREE from "three";
import type { Vec3 } from "../board-layout.js";
import type { Model } from "../model.js";
import { drawModel, FRAME, hotelView, type Picture } from "./picture.js";
import { HOTEL_LIMITS } from "./plinth.js";

// The figures a Hotel is judged by. hotels.test.ts enforces the rules and the
// contact sheets of tools/hotels print them, so both always agree.

/** The board's camera seen from a building, from each of its four corners. */
export const SIDES = {
  "+x": [1, 1, 1],
  "-x": [-1, 1, 1],
  "back +x": [1, 1, -1],
  "back -x": [-1, 1, -1],
} as const satisfies Record<string, Vec3>;
/** The sides players see until they turn the board. */
export const FRONTS = ["+x", "-x"] as const;
const SCALE = 160;

export type HotelMeasure = {
  readonly triangles: number;
  readonly box: THREE.Box3;
  /** Darkest shade among the parts multiplied by the owner's colour. */
  readonly darkestTrim: number;
  readonly sides: Readonly<
    Record<
      keyof typeof SIDES,
      {
        /** Silhouette in square units on screen. */
        readonly area: number;
        /** Shares of that silhouette. */
        readonly owner: number;
        readonly raisedOwner: number;
        readonly holes: number;
        /** Whether a picture of the usual size shows the whole building. */
        readonly framed: boolean;
      }
    >
  >;
};

/** Whether a picture shows its whole building: nothing touches its edges. */
export function isFramed({ width, height, pixels }: Picture) {
  for (let pixel = 0; pixel < width * height; pixel++) {
    const [x, y] = [pixel % width, Math.floor(pixel / width)];
    const edge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
    if (edge && pixels[pixel * 4 + 3]) return false;
  }
  return true;
}

export function measureHotel(model: Model): HotelMeasure {
  const box = new THREE.Box3();
  let vertices = 0;
  for (const geometry of [model.body, model.trim]) {
    const position = geometry.getAttribute("position");
    vertices += position.count;
    box.union(
      new THREE.Box3().setFromBufferAttribute(
        position as THREE.BufferAttribute,
      ),
    );
  }
  let darkestTrim = 1;
  for (const shade of model.trim.getAttribute("color").array)
    darkestTrim = Math.min(darkestTrim, shade);
  const side = (direction: Vec3) => {
    const picture = drawModel(model, "#ffffff", hotelView(direction, SCALE));
    const { covered } = picture;
    return {
      area: covered / SCALE ** 2,
      owner: picture.owner / covered,
      raisedOwner: picture.raisedOwner / covered,
      holes: picture.holes / covered,
      framed: isFramed(picture),
    };
  };
  return {
    triangles: vertices / 3,
    box,
    darkestTrim,
    sides: {
      "+x": side(SIDES["+x"]),
      "-x": side(SIDES["-x"]),
      "back +x": side(SIDES["back +x"]),
      "back -x": side(SIDES["back -x"]),
    },
  };
}

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`;
const units = (value: number) => value.toFixed(3);
/** Baked positions are 32-bit floats. */
const ROUNDING = 1e-5;

/** The sides that break a rule, with their figure. */
function failing(
  hotel: HotelMeasure,
  names: readonly (keyof typeof SIDES)[],
  figure: "area" | "owner" | "raisedOwner" | "holes",
  breaks: (value: number) => boolean,
  write: (value: number) => string,
) {
  const bad = names.filter((name) => breaks(hotel.sides[name][figure]));
  return bad.length
    ? bad.map((name) => `${write(hotel.sides[name][figure])} on ${name}`)
    : null;
}

/** Every rule of a Hotel: what is wrong with a building, or null. */
export const HOTEL_RULES = {
  "stays on its plot": ({ box: { min, max } }) => {
    const { reach, back, front } = HOTEL_LIMITS;
    const inside =
      Math.abs(min.y) <= ROUNDING &&
      min.x >= -reach - ROUNDING &&
      max.x <= reach + ROUNDING &&
      min.z >= back - ROUNDING &&
      max.z <= front + ROUNDING;
    return inside
      ? null
      : [
          `x ${units(min.x)} to ${units(max.x)}`,
          `z ${units(min.z)} to ${units(max.z)}`,
          `bottom ${units(min.y)}`,
        ];
  },
  "keeps under the framed height": ({ box: { max } }) => {
    const [low, high] = HOTEL_LIMITS.top;
    return max.y >= low - ROUNDING && max.y <= high + ROUNDING
      ? null
      : [`top ${units(max.y)}, allowed ${low} to ${high}`];
  },
  "uses few triangles": ({ triangles }) =>
    triangles <= HOTEL_LIMITS.triangles
      ? null
      : [`${triangles} triangles, at most ${HOTEL_LIMITS.triangles}`],
  "shows its owner's colour": (hotel) =>
    failing(
      hotel,
      FRONTS,
      "owner",
      (share) => share < HOTEL_LIMITS.owner,
      percent,
    ),
  "carries its owner's colour above the base": (hotel) =>
    failing(
      hotel,
      FRONTS,
      "raisedOwner",
      (share) => share < HOTEL_LIMITS.raisedOwner,
      percent,
    ),
  "paints owner parts in light shades": ({ darkestTrim }) =>
    // About #a8a8a8: darker shades turn every owner's colour to brown.
    darkestTrim >= 0.39 ? null : [`a shade of ${percent(darkestTrim)} light`],
  "hides no more than the grand hotel": (hotel) =>
    failing(hotel, FRONTS, "area", (area) => area > HOTEL_LIMITS.area, units),
  "is closed on all four sides": (hotel) =>
    failing(
      hotel,
      ["+x", "-x", "back +x", "back -x"],
      "holes",
      (share) => share > 0.01,
      percent,
    ),
  "fits its picture": ({ sides }) =>
    FRONTS.every((name) => sides[name].framed)
      ? null
      : [`cut by a picture of ${FRAME.width} x ${FRAME.height}`],
} as const satisfies Record<
  string,
  (hotel: HotelMeasure) => readonly string[] | null
>;
