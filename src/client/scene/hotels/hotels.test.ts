import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { getBoard } from "../../../shared/board/index.js";
import { TILE_NAMES } from "../../ui/board-display.js";
import { bake } from "../bake.js";
import { CAMERA_OFFSET, screenPoint } from "../board-layout.js";
import { toyLine } from "../ink.js";
import type { Model } from "../model.js";
import { block, box, INK, lotModels, tube } from "../models.js";
import { BUNGALOW_LIMITS, bungalow } from "./bungalow.js";
import { HOTEL_CITIES, type HotelCity, hotelCity } from "./cities.js";
import {
  HOTEL_BATCH_SIZE,
  HOTEL_LINES_SIZE,
  hotelBatch,
} from "./HotelBatch.js";
import { CARD_DIRECTION } from "./HotelImage.js";
import { HOTELS } from "./index.js";
import {
  FRONTS,
  HOTEL_RULES,
  type HotelMeasure,
  isFramed,
  measureHotel,
} from "./measure.js";
import { drawModel, FRAME, hotelView, type Picture } from "./picture.js";
import { hotelModel, PLINTH_TOP } from "./plinth.js";

// To check one city: pnpm exec vitest run src/client/scene/hotels -t tokyo

const CITIES = Object.keys(HOTEL_CITIES) as HotelCity[];
const RULES = Object.keys(HOTEL_RULES) as (keyof typeof HOTEL_RULES)[];

// Built on demand, so one broken city never hides the results of the others.
const measures = new Map<HotelCity, HotelMeasure>();
function measured(city: HotelCity) {
  const measure = measures.get(city) ?? measureHotel(HOTELS[city]());
  measures.set(city, measure);
  return measure;
}

describe.each(CITIES)("the Hotel of %s", (city) => {
  it.each(RULES)("%s", (rule) => {
    expect(HOTEL_RULES[rule](measured(city))).toBeNull();
  });
});

describe("Hotels on the board", () => {
  it("gives every city of the country board its own Hotel", () => {
    const tiles = getBoard("country");
    for (const { kind, index } of tiles)
      expect(hotelCity(index, "country") !== null, `tile ${index}`).toBe(
        kind === "city",
      );
    // The names on the board agree with the names of the models.
    const plain = (name: string) =>
      name
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .toLowerCase()
        .replaceAll(" ", "-");
    const french: Partial<Record<HotelCity, string>> = {
      lisbon: "lisbonne",
      hamburg: "hambourg",
      geneva: "geneve",
    };
    for (const city of CITIES) {
      expect(plain(TILE_NAMES[HOTEL_CITIES[city]])).toBe(french[city] ?? city);
      expect(HOTELS[city].name.toLowerCase()).toBe(city.replaceAll("-", ""));
    }
  });

  it("keeps the grand hotel on the board of older saved rooms", () => {
    for (const { index } of getBoard("legacy"))
      expect(hotelCity(index, "legacy")).toBeNull();
  });

  it("stays light with a Hotel in all twenty places", () => {
    const triangles = CITIES.reduce(
      (sum, name) => sum + measured(name).triangles,
      0,
    );
    expect(triangles).toBeLessThanOrEqual(14_000);
  });
});

describe("the bungalow of a bought beach", () => {
  it("says who owns it, from either side of its parasol", () => {
    const measure = measureHotel(bungalow());
    for (const side of FRONTS) {
      const { owner, framed } = measure.sides[side];
      expect(owner, side).toBeGreaterThanOrEqual(BUNGALOW_LIMITS.owner);
      expect(framed, side).toBe(true);
    }
    for (const rule of [
      "paints owner parts in light shades",
      "is closed on all four sides",
    ] as const)
      expect(HOTEL_RULES[rule](measure)).toBeNull();
  });
});

describe("Hotel rules", () => {
  const broken = (model: Model) => {
    const measure = measureHotel(model);
    return RULES.filter((rule) => HOTEL_RULES[rule](measure));
  };
  const roof = (y: number, color = "#ffffff") => ({
    geometry: box(0.34, 0.05, 0.26),
    color,
    position: [0, y, 0] as const,
  });

  it("accept a plain building under its owner's roof", () => {
    expect(
      broken(hotelModel([block(0.3, 0.4, 0.22, PLINTH_TOP)], [roof(0.475)])),
    ).toEqual([]);
  });

  it("refuse a building without an owner's colour of its own", () => {
    expect(broken(hotelModel([block(0.3, 0.4, 0.22, PLINTH_TOP)], []))).toEqual(
      ["carries its owner's colour above the base"],
    );
  });

  it("refuse a building too large for its lot and its picture", () => {
    expect(
      broken(hotelModel([block(1.2, 1, 0.6, PLINTH_TOP)], [roof(1.05)])),
    ).toEqual(
      expect.arrayContaining([
        "stays on its plot",
        "keeps under the framed height",
        "hides no more than the grand hotel",
        "fits its picture",
      ]),
    );
  });

  it("refuse dark owner parts, too many triangles and open shapes", () => {
    const pipe = tube(0.1, 0.1, 0.4, 460);
    // Without its two lids, the pipe shows its missing inside.
    const open = new THREE.CylinderGeometry(0.1, 0.1, 0.4, 12, 1, true);
    expect(
      broken(
        hotelModel(
          [
            { geometry: pipe, color: "#ffffff", position: [-0.2, 0.25, 0] },
            { geometry: open, color: "#ffffff", position: [0.2, 0.25, 0] },
          ],
          [roof(0.6, "#404040")],
        ),
      ),
    ).toEqual([
      "uses few triangles",
      "paints owner parts in light shades",
      "is closed on all four sides",
    ]);
  });
});

describe("Hotel pictures", () => {
  const pixel = ({ width, pixels }: Picture, x: number, y: number) => {
    const from = (Math.floor(y) * width + Math.floor(x)) * 4;
    return [...pixels.subarray(from, from + 4)];
  };

  it("show every building whole in the city card, on level ground", () => {
    const models = {
      ...lotModels(),
      ...Object.fromEntries(CITIES.map((city) => [city, HOTELS[city]()])),
    };
    for (const [name, model] of Object.entries(models)) {
      const picture = drawModel(
        model,
        "#236cce",
        hotelView(CARD_DIRECTION, 100),
        toyLine(model.body, model.trim),
      );
      expect(isFramed(picture), name).toBe(true);
    }
    // The card's drawn ground rises by half its width.
    const [x, y, z] = CARD_DIRECTION;
    expect(y / Math.hypot(x, y, z)).toBeCloseTo(0.5, 6);
  });

  it("draw the owner's colour in front of what it hides, on a clear ground", () => {
    const cube = (depth: number, z: number) =>
      ({
        geometry: box(0.4, 0.4, depth),
        color: "#ffffff",
        position: [0, 0.2, z],
      }) as const;
    const model = {
      body: hotelModel([cube(0.1, -0.1)], []).body,
      trim: hotelModel([], [cube(0.1, 0.1)]).trim,
    };
    const view = hotelView([0, 0.0001, 1], 100);
    const picture = drawModel(model, "#236cce", view);
    const { width, height, pixels, covered, owner } = picture;
    expect(pixels).toHaveLength(width * height * 4);
    expect(pixel(picture, 1, 1)).toEqual([0, 0, 0, 0]);
    const [red, green, blue, alpha] = pixel(picture, width / 2, 60);
    expect(alpha).toBe(255);
    expect(blue).toBeGreaterThan(green);
    expect(green).toBeGreaterThan(red);
    // The front cube is 40 pixels wide and high, over a base 84 pixels wide.
    expect(owner / 100 ** 2).toBeCloseTo(0.4 * 0.4 + 0.44 * 0.05, 1);
    expect(covered).toBeGreaterThanOrEqual(owner);
  });

  it("light a building like the board does", () => {
    // One cube in a wall's own colour, and one in its owner's.
    const cube = (color: string, x: number) =>
      bake([{ geometry: box(0.2, 0.2, 0.2), color, position: [x, 0.1, -x] }]);
    const scale = 100;
    const picture = drawModel(
      { body: cube("#efe6d6", -0.2), trim: cube("#ffffff", 0.2) },
      "#236cce",
      hotelView(CAMERA_OFFSET, scale),
    );
    // WebGL renders the same cubes under the board's lights in exactly these
    // colours. Compare with it again before changing them.
    for (const [name, x, y, z, expected] of [
      ["wall, top", -0.2, 0.2, 0.2, [234, 219, 191]],
      ["wall, right", -0.1, 0.1, 0.2, [167, 159, 144]],
      ["wall, left", -0.2, 0.1, 0.3, [219, 205, 180]],
      ["owner, top", 0.2, 0.2, -0.2, [6, 101, 189]],
      ["owner, right", 0.3, 0.1, -0.2, [1, 72, 145]],
      ["owner, left", 0.2, 0.1, -0.1, [4, 93, 178]],
    ] as const) {
      const [right, up] = screenPoint(x, y, z);
      const shown = pixel(
        picture,
        picture.width / 2 + right * scale,
        picture.height - (FRAME.ground + up) * scale,
      );
      for (const [channel, value] of expected.entries())
        expect(
          Math.abs(shown[channel] - value),
          `${name}: ${shown} instead of ${expected}`,
        ).toBeLessThanOrEqual(1);
    }
  });
});

describe("the line around a Hotel", () => {
  /** Pixels of ink around a Hotel, and its share of the building itself. */
  const inkOf = (city: HotelCity) => {
    const model = HOTELS[city]();
    const view = hotelView(CARD_DIRECTION, 200);
    const plain = drawModel(model, "#236cce", view);
    const drawn = drawModel(
      model,
      "#236cce",
      view,
      toyLine(model.body, model.trim),
    );
    const ink = new THREE.Color(INK);
    const isInk = (pixel: number) =>
      ink.getHex() ===
      new THREE.Color()
        .setRGB(
          drawn.pixels[pixel] / 255,
          drawn.pixels[pixel + 1] / 255,
          drawn.pixels[pixel + 2] / 255,
          THREE.SRGBColorSpace,
        )
        .getHex();
    let around = 0;
    let across = 0;
    for (let pixel = 0; pixel < plain.pixels.length; pixel += 4) {
      if (!drawn.pixels[pixel + 3] || !isInk(pixel)) continue;
      if (plain.pixels[pixel + 3]) across++;
      else around++;
    }
    return { plain, drawn, around, across: across / plain.covered };
  };

  it("shows on its picture, and only outside the shapes that stand out", () => {
    const { plain, drawn, around, across } = inkOf("paris");
    // About two pixels wide here, all the way around the base and the tower.
    expect(around).toBeGreaterThan(400);
    expect(across).toBeLessThan(0.15);
    // What the rules measure is the building, never its line.
    expect(drawn.covered).toBe(plain.covered);
    expect(drawn.owner).toBe(plain.owner);
  });

  it("leaves Milan its white front: no line around each of its piers", () => {
    const { around, across } = inkOf("milan");
    expect(around).toBeGreaterThan(400);
    expect(across).toBeLessThan(0.06);
  });
});

describe("Hotel batch", () => {
  const batched = () => {
    const mesh = new THREE.BatchedMesh(...HOTEL_BATCH_SIZE);
    const lines = new THREE.BatchedMesh(...HOTEL_LINES_SIZE);
    const nextFrame = vi.fn();
    const hotels = hotelBatch(mesh, lines, nextFrame);
    hotels.outline(true);
    return { mesh, lines, nextFrame, hotels };
  };
  const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, 0);
  // What three.js calls once it has drawn a mesh.
  const drawn = (mesh: THREE.BatchedMesh) =>
    (mesh.onAfterRender as () => void)();
  const warmUp = (...meshes: readonly THREE.BatchedMesh[]) => {
    for (const mesh of [...meshes, ...meshes]) drawn(mesh);
  };
  /** The spare triangle comes first, then two instances per city. */
  const SPARE = 0;

  it("compiles its shaders with the board's first frames, before any Hotel", () => {
    const mesh = new THREE.BatchedMesh(...HOTEL_BATCH_SIZE);
    const paint = vi.spyOn(mesh, "setColorAt");
    const lines = new THREE.BatchedMesh(...HOTEL_LINES_SIZE);
    const nextFrame = vi.fn();
    const hotels = hotelBatch(mesh, lines, nextFrame);
    hotels.begin();
    hotels.commit();
    // Something to draw, without any surface. A batch with colours has another
    // shader than one without, so this triangle needs one like every Hotel.
    expect(mesh.visible).toBe(true);
    expect(mesh.getVisibleAt(SPARE)).toBe(true);
    expect(paint).toHaveBeenCalledWith(SPARE, expect.any(THREE.Color));
    // The lines have shaders of their own, warmed up the same way.
    expect(lines.visible).toBe(true);
    expect(lines.getVisibleAt(SPARE)).toBe(true);
    for (const batch of [mesh, lines]) {
      const position = batch.geometry.getAttribute("position").array;
      expect(position.every((value) => value === 0)).toBe(true);
    }

    // The shadows get their final shader in the second frame only, so there has
    // to be one, although nothing moves on the board.
    drawn(mesh);
    drawn(lines);
    expect(nextFrame).toHaveBeenCalledTimes(2);
    expect([mesh.visible, lines.visible]).toEqual([true, true]);
    expect(mesh.getVisibleAt(SPARE)).toBe(true);
    drawn(mesh);
    drawn(lines);
    expect([mesh.visible, lines.visible]).toEqual([false, false]);
    hotels.begin();
    hotels.commit();
    expect([mesh.visible, lines.visible]).toEqual([false, false]);
    expect(nextFrame).toHaveBeenCalledTimes(2);
  });

  it("keeps a Hotel that already stands in the first frame", () => {
    const { mesh, hotels } = batched();
    hotels.begin();
    hotels.place("paris", at(0), "#236cce");
    hotels.commit();
    warmUp(mesh);
    expect(mesh.visible).toBe(true);
    expect([0, 1, 2].map((id) => mesh.getVisibleAt(id))).toEqual([
      false,
      true,
      true,
    ]);
  });

  it("holds the Hotels of all cities at once, in one mesh", () => {
    const { mesh, lines, hotels } = batched();
    hotels.begin();
    for (const city of CITIES) hotels.place(city, at(0), "#236cce");
    hotels.commit();
    expect(mesh.visible).toBe(true);
    expect(mesh.instanceCount).toBe(CITIES.length * 2 + 1);
    expect(lines.visible).toBe(true);
    expect(lines.instanceCount).toBe(CITIES.length + 1);
    expect(Object.keys(mesh.geometry.attributes).sort()).toEqual([
      "color",
      "normal",
      "position",
    ]);
  });

  it("moves, recolours and hides a Hotel without building it again", () => {
    const { mesh, lines, hotels } = batched();
    warmUp(mesh, lines);
    const [body, trim] = [1, 2];
    const color = (instance: number) => {
      const read = new THREE.Color();
      mesh.getColorAt(instance, read);
      return `#${read.getHexString()}`;
    };
    hotels.begin();
    hotels.place("paris", at(1), "#be3d24");
    hotels.commit();
    const free = mesh.unusedVertexCount;
    expect([color(body), color(trim)]).toEqual(["#ffffff", "#be3d24"]);

    hotels.begin();
    hotels.place("paris", at(2), "#236cce");
    hotels.commit();
    expect(mesh.instanceCount).toBe(3);
    expect(mesh.unusedVertexCount).toBe(free);
    expect([color(body), color(trim)]).toEqual(["#ffffff", "#236cce"]);
    for (const instance of [body, trim])
      expect(mesh.getMatrixAt(instance, new THREE.Matrix4())).toEqual(at(2));
    expect(lines.getMatrixAt(1, new THREE.Matrix4())).toEqual(at(2));

    // Another city's Hotel leaves the first one's place empty.
    hotels.begin();
    hotels.place("rome", at(3), "#236cce");
    hotels.commit();
    expect([body, trim, 3, 4].map((id) => mesh.getVisibleAt(id))).toEqual([
      false,
      false,
      true,
      true,
    ]);
    expect([1, 2].map((id) => lines.getVisibleAt(id))).toEqual([false, true]);

    hotels.begin();
    hotels.commit();
    expect([mesh.visible, lines.visible]).toEqual([false, false]);
  });

  it("builds no line before the graphics draw them, then one where a Hotel stands", () => {
    const { mesh, lines, hotels } = batched();
    hotels.outline(false);
    hotels.begin();
    hotels.place("paris", at(1), "#236cce");
    hotels.place("rome", at(2), "#236cce");
    hotels.commit();
    hotels.begin();
    hotels.place("rome", at(3), "#236cce");
    hotels.commit();
    // Nothing but the spare triangle.
    expect(lines.instanceCount).toBe(1);

    hotels.outline(true);
    expect(lines.instanceCount).toBe(3);
    expect(lines.getMatrixAt(2, new THREE.Matrix4())).toEqual(at(3));
    expect([1, 2].map((id) => lines.getVisibleAt(id))).toEqual([false, true]);
    // The Hotels themselves stay as they were, and the lines are kept.
    expect(mesh.instanceCount).toBe(5);
    hotels.outline(false);
    hotels.outline(true);
    expect(lines.instanceCount).toBe(3);
  });
});
