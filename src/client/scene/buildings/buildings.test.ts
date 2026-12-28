import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { getBoard } from "../../../shared/board/index.js";
import { TILE_NAMES } from "../../ui/board-display.js";
import { PLAYER_COLORS } from "../../ui/player-colors.js";
import {
  BUILDING_BAND,
  buildingBandZ,
  CAMERA_OFFSET,
  LOT_DEPTH,
  LOT_WIDTH,
  screenPoint,
} from "../board-layout.js";
import { batchSize, buildingBatch } from "./BuildingBatch.js";
import { CARD_DIRECTION } from "./card.js";
import {
  BUILDING_NAMES,
  type BuildingName,
  COUNTRY_HOUSES,
  HOTEL_CITIES,
  type HotelCity,
  hotelOf,
} from "./cities.js";
import {
  type Block,
  blocks,
  FINISHES,
  finishes,
  testBuildings,
  testLight,
} from "./fixture.js";
import {
  FRONTS,
  HOTEL_RULES,
  LOT_LIMITS,
  type Measure,
  measure,
  ROUNDING,
} from "./measure.js";
import { SLOTS } from "./paint.js";
import { buildingView, drawBuilding, FRAME, type Picture } from "./picture.js";

// To check one city: pnpm exec vitest run src/client/scene/buildings -t tokyo

const buildings = await testBuildings();
const light = await testLight();
const CITIES = Object.keys(HOTEL_CITIES) as HotelCity[];
const HOUSES = Object.values(COUNTRY_HOUSES);
const RULES = Object.keys(HOTEL_RULES) as (keyof typeof HOTEL_RULES)[];
const BLUE = "#1452e6";

const measures = new Map<BuildingName, Measure>();
function measured(name: BuildingName) {
  const known = measures.get(name) ?? measure(buildings[name]);
  measures.set(name, known);
  return known;
}

describe.each(CITIES)("the Hotel of %s", (city) => {
  it.each(RULES)("%s", (rule) => {
    expect(HOTEL_RULES[rule](measured(city))).toBeNull();
  });
});

describe("buildings on the board", () => {
  it("hold a sound mesh for each name", () => {
    expect(Object.keys(buildings)).toEqual([...BUILDING_NAMES]);
    for (const name of BUILDING_NAMES) {
      const { position, normal, open, slot, index } = buildings[name];
      const corners = slot.length;
      expect(position, name).toHaveLength(corners * 3);
      expect(normal, name).toHaveLength(corners * 3);
      expect(open, name).toHaveLength(corners);
      expect(Math.max(...index), name).toBe(corners - 1);
      expect(Math.max(...slot), name).toBeLessThan(SLOTS.length);
      expect(Math.min(...open), name).toBeGreaterThanOrEqual(0);
      expect(Math.max(...open), name).toBeLessThanOrEqual(1);
      for (let corner = 0; corner < corners; corner++) {
        const [x, y, z] = normal.subarray(corner * 3, corner * 3 + 3);
        if (Math.abs(Math.hypot(x, y, z) - 1) > 0.03)
          expect.fail(`${name}: normal ${corner} is ${x} ${y} ${z}`);
      }
      // Both renderers paint a triangle in one piece.
      for (let use = 0; use < index.length; use += 3) {
        const [a, b, c] = index.subarray(use, use + 3);
        if (slot[a] !== slot[b] || slot[a] !== slot[c])
          expect.fail(`${name}: triangle ${use / 3} has two paints`);
      }
    }
  });

  it("give every city of the country board its own Hotel", () => {
    for (const { kind, index } of getBoard("country"))
      expect(hotelOf(index, "country") !== "hotel", `tile ${index}`).toBe(
        kind === "city",
      );
    // The names on the board agree with the names of the buildings.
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
    for (const city of CITIES)
      expect(plain(TILE_NAMES[HOTEL_CITIES[city]][0])).toBe(
        french[city] ?? city,
      );
  });

  it("keep the grand hotel on the board of older saved rooms", () => {
    for (const { index } of getBoard("legacy"))
      expect(hotelOf(index, "legacy")).toBe("hotel");
  });

  it("stay light however full the board is", () => {
    const sum = (names: readonly BuildingName[]) =>
      names.reduce((total, name) => total + measured(name).triangles, 0);
    expect(sum(CITIES)).toBeLessThanOrEqual(90_000);
    // Three in each city.
    const houses = Math.max(...HOUSES.map((name) => measured(name).triangles));
    expect(houses * 20 * 3).toBeLessThanOrEqual(100_000);
  });

  it("stay on their plot, below the height the camera keeps free", () => {
    for (const name of BUILDING_NAMES) {
      const { min, max } = measured(name);
      // The bungalow stands beside its parasol; three houses share a lot.
      const spot = name === "hut" ? 0.2 : name.startsWith("house") ? 0.3 : 0;
      const reach = Math.max(-min[0], max[0]);
      const depth = Math.max(-min[2], max[2]);
      expect(reach + spot, name).toBeLessThan(LOT_WIDTH / 2);
      expect(depth, name).toBeLessThanOrEqual(BUILDING_BAND / 2 + ROUNDING);
      expect(Math.abs(buildingBandZ(1)) + depth, name).toBeLessThanOrEqual(
        LOT_DEPTH / 2 + ROUNDING,
      );
      expect(Math.abs(min[1]), name).toBeLessThanOrEqual(ROUNDING);
      expect(max[1], name).toBeLessThan(0.8);
      const limits =
        name === "hut" || name === "claim"
          ? LOT_LIMITS[name]
          : name.startsWith("house")
            ? LOT_LIMITS.house
            : null;
      if (!limits) continue;
      expect(reach, name).toBeLessThanOrEqual(limits.reach + ROUNDING);
      expect(depth, name).toBeLessThanOrEqual(limits.depth + ROUNDING);
      expect(max[1], name).toBeLessThanOrEqual(limits.top + ROUNDING);
    }
  });

  it("say who owns them, from either side, and show no hole", () => {
    for (const name of BUILDING_NAMES) {
      const hotel = measured(name);
      for (const side of FRONTS) {
        expect(hotel.sides[side].raisedOwner, name).toBeGreaterThan(0.06);
        expect(hotel.sides[side].framed, name).toBe(true);
      }
      expect(
        HOTEL_RULES["is closed on all four sides"](hotel),
        name,
      ).toBeNull();
    }
  });
});

describe("Hotel rules", () => {
  const broken = (list: readonly Block[]) => {
    const hotel = measure(blocks(list));
    return RULES.filter((rule) => HOTEL_RULES[rule](hotel));
  };
  const base: Block = {
    slot: "own",
    size: [0.86, 0.05, 0.36],
    at: [0, 0.025, 0],
  };
  const walls: Block = {
    slot: "wall",
    size: [0.3, 0.4, 0.22],
    at: [0, 0.25, 0],
  };
  const roof: Block = {
    slot: "own",
    size: [0.34, 0.05, 0.26],
    at: [0, 0.475, 0],
  };

  it("accept a plain building under its owner's roof", () => {
    expect(broken([base, walls, roof])).toEqual([]);
  });

  it("refuse a building without an owner's colour of its own", () => {
    expect(broken([base, walls])).toEqual([
      "carries its owner's colour above the base",
    ]);
  });

  it("refuse a building too large for its lot and its picture", () => {
    expect(
      broken([
        base,
        { slot: "wall", size: [1.2, 1, 0.6], at: [0, 0.55, 0] },
        { ...roof, at: [0, 1.075, 0] },
      ]),
    ).toEqual(
      expect.arrayContaining([
        "stays on its plot",
        "keeps under the framed height",
        "leaves the board behind it in sight",
        "fits its picture",
      ]),
    );
  });

  it("refuse a shape one can look into", () => {
    const whole = blocks([base, walls, roof]);
    // Without its front wall, the building shows its missing inside.
    const open = whole.index.filter((_, use) => {
      const corner = whole.index[use - (use % 3)];
      return !(whole.slot[corner] && whole.normal[corner * 3 + 2] > 0.9);
    });
    const hotel = measure({ ...whole, index: open });
    expect(HOTEL_RULES["is closed on all four sides"](hotel)).not.toBeNull();
  });
});

describe("building pictures", () => {
  const pixel = ({ width, pixels }: Picture, x: number, y: number) => {
    const from = (Math.floor(y) * width + Math.floor(x)) * 4;
    return [...pixels.subarray(from, from + 4)];
  };

  it("show every building whole in the city card, on level ground", () => {
    const view = buildingView(CARD_DIRECTION, 100);
    for (const name of BUILDING_NAMES) {
      const picture = drawBuilding(buildings[name], BLUE, view, light);
      const { width, height, pixels } = picture;
      expect(pixels).toHaveLength(width * height * 4);
      let edge = 0;
      let covered = 0;
      for (let y = 0; y < height; y++)
        for (let x = 0; x < width; x++) {
          if (!pixels[(y * width + x) * 4 + 3]) continue;
          covered++;
          if (!x || !y || x === width - 1 || y === height - 1) edge++;
        }
      expect(covered, name).toBeGreaterThan(200);
      expect(edge, name).toBe(0);
    }
    // The card's drawn ground rises by half its width.
    const [x, y, z] = CARD_DIRECTION;
    expect(y / Math.hypot(x, y, z)).toBeCloseTo(0.5, 6);
  });

  it("draw what stands in front over what it hides", () => {
    const wall = (slot: Block["slot"], z: number): Block => ({
      slot,
      size: [0.4, 0.4, 0.1],
      at: [0, 0.2, z],
    });
    const view = buildingView([0, 0.0001, 1], 100);
    for (const list of [
      [wall("wall", -0.1), wall("own", 0.1)],
      [wall("own", 0.1), wall("wall", -0.1)],
    ]) {
      const picture = drawBuilding(blocks(list), BLUE, view, light);
      expect(pixel(picture, 1, 1)).toEqual([0, 0, 0, 0]);
      const [red, green, blue, alpha] = pixel(picture, picture.width / 2, 60);
      expect(alpha).toBe(255);
      expect(blue).toBeGreaterThan(green);
      expect(green).toBeGreaterThan(red);
    }
  });

  it("light and paint a building like the board does", () => {
    // WebGL renders the same blocks on the board in exactly these colours. Compare
    // with it again before changing them.
    const WALL = [
      [247, 232, 212],
      [223, 213, 201],
      [239, 223, 206],
    ];
    const GLASS = [
      [66, 141, 193],
      [35, 106, 156],
      [43, 115, 165],
    ];
    // For each finish: its top, its right side, its left side.
    const BOARD = {
      "#1452e6": [
        ...WALL,
        [34, 91, 240],
        [2, 70, 210],
        [3, 76, 221],
        // Gold.
        [240, 181, 52],
        [195, 145, 27],
        [211, 157, 31],
        ...GLASS,
      ],
      "#ffd91a": [
        ...WALL,
        [247, 209, 68],
        [227, 194, 4],
        [240, 201, 30],
        // Copper.
        [212, 89, 17],
        [165, 68, 8],
        [180, 74, 10],
        ...GLASS,
      ],
    };
    const scale = 100;
    for (const [color, expected] of Object.entries(BOARD)) {
      const view = buildingView(CAMERA_OFFSET, scale);
      const picture = drawBuilding(finishes(), color, view, light);
      const shown = FINISHES.flatMap(({ x }) =>
        (
          [
            [x, 0.16, -x],
            [x + 0.08, 0.08, -x],
            [x, 0.08, -x + 0.08],
          ] as const
        ).map(([across, height, along]) => {
          const [right, up] = screenPoint(across, height, along);
          return pixel(
            picture,
            picture.width / 2 + right * scale,
            picture.height - (FRAME.ground + up) * scale,
          );
        }),
      );
      for (const [at, [red, green, blue]] of expected.entries())
        for (const [channel, value] of [red, green, blue].entries())
          expect(
            Math.abs(shown[at][channel] - value),
            `${color}, face ${at}: ${shown[at]} instead of ${expected[at]}`,
          ).toBeLessThanOrEqual(2);
    }
  });
});

describe("building batch", () => {
  const read = (name: BuildingName) => buildings[name];
  const batched = (nextFrame = vi.fn()) => {
    const mesh = new THREE.BatchedMesh(...batchSize(read));
    return { mesh, batch: buildingBatch(mesh, nextFrame, read) };
  };
  const at = (x: number) => new THREE.Matrix4().makeTranslation(x, 0, 0);
  // What three.js calls once it has drawn a mesh.
  const drawn = (mesh: THREE.BatchedMesh) =>
    (mesh.onAfterRender as () => void)();
  const warmUp = (mesh: THREE.BatchedMesh) => {
    drawn(mesh);
    drawn(mesh);
  };
  /** What shows, place by place. */
  const visible = (mesh: THREE.BatchedMesh) =>
    Array.from({ length: mesh.instanceCount }, (_, place) => place).filter(
      (place) => mesh.getVisibleAt(place),
    );
  const paintOf = (mesh: THREE.BatchedMesh, place: number) =>
    mesh.getColorAt(place, new THREE.Vector4()) as THREE.Vector4;

  it("compiles its shaders with the board's first frames, before any building", () => {
    const nextFrame = vi.fn();
    const { mesh, batch } = batched(nextFrame);
    batch.begin();
    batch.commit();
    // Something to draw, without any surface.
    expect(mesh.visible).toBe(true);
    const [warmer, ...others] = visible(mesh);
    expect(others).toEqual([]);
    const spare = mesh.getGeometryIdAt(warmer);
    const { start, count } = mesh.getGeometryRangeAt(spare) ?? expect.fail();
    const corners = mesh.geometry.index?.array.slice(start, start + count);
    const position = mesh.geometry.getAttribute("position");
    for (const corner of corners ?? expect.fail())
      expect([
        position.getX(corner),
        position.getY(corner),
        position.getZ(corner),
      ]).toEqual([0, 0, 0]);

    // The shadows get their final shader in the second frame only, so there has
    // to be one, although nothing moves on the board.
    drawn(mesh);
    expect(nextFrame).toHaveBeenCalledTimes(1);
    expect(mesh.visible).toBe(true);
    expect(visible(mesh)).toEqual([warmer]);
    drawn(mesh);
    expect(mesh.visible).toBe(false);
    batch.begin();
    batch.commit();
    expect(mesh.visible).toBe(false);
    expect(nextFrame).toHaveBeenCalledTimes(1);
  });

  it("keeps a building that already stands in the first frame", () => {
    const { mesh, batch } = batched();
    batch.begin();
    batch.place("paris", at(0), BLUE);
    batch.commit();
    warmUp(mesh);
    expect(mesh.visible).toBe(true);
    expect(visible(mesh)).toHaveLength(1);
  });

  it("holds a full board in one mesh: three houses a city, four bungalows", () => {
    const { mesh, batch } = batched();
    warmUp(mesh);
    batch.begin();
    for (const house of HOUSES)
      for (let count = 0; count < 9; count++)
        batch.place(house, at(count), BLUE);
    batch.commit();
    expect(visible(mesh)).toHaveLength(64);
    batch.begin();
    for (const city of CITIES) batch.place(city, at(0), BLUE);
    batch.commit();
    expect(visible(mesh)).toHaveLength(20);
    expect(Object.keys(mesh.geometry.attributes).sort()).toEqual([
      "color",
      "look",
      "normal",
      "position",
    ]);
  });

  it("puts the furthest building first on a television, and only there", () => {
    const shown = () => {
      const { mesh, batch } = batched();
      warmUp(mesh);
      batch.begin();
      for (const x of [3, -2, 1]) batch.place("paris", at(x), BLUE);
      batch.commit();
      return visible(mesh).map((place) => {
        const spot = new THREE.Matrix4();
        mesh.getMatrixAt(place, spot);
        return spot.elements[12];
      });
    };
    expect(shown()).toEqual([3, -2, 1]);
    vi.stubGlobal("navigator", { userAgent: "Web0S; Linux/SmartTV" });
    expect(shown()).toEqual([-2, 1, 3]);

    // The bungalows of the beaches are seen from two sides: one shape for each.
    const { mesh, batch } = batched();
    warmUp(mesh);
    batch.begin();
    for (const turn of [0, 1, 2, 3])
      batch.place(
        "hut",
        at(turn).multiply(
          new THREE.Matrix4().makeRotationY((turn * Math.PI) / 2),
        ),
        BLUE,
      );
    batch.commit();
    const [south, east, north, west] = visible(mesh).map((place) =>
      mesh.getGeometryIdAt(place),
    );
    expect([north, west]).toEqual([south, east]);
    expect(east).not.toBe(south);
    vi.unstubAllGlobals();
  });

  it("moves, recolours and changes a building without making it again", () => {
    const { mesh, batch } = batched();
    warmUp(mesh);
    const free = mesh.unusedVertexCount;
    const show = (name: BuildingName, x: number, color: string) => {
      batch.begin();
      batch.place(name, at(x), color);
      batch.commit();
      const [place, ...others] = visible(mesh);
      expect(others).toEqual([]);
      expect(mesh.getMatrixAt(place, new THREE.Matrix4())).toEqual(at(x));
      const { r, g, b } = new THREE.Color(color);
      const { x: red, y: green, z: blue, w: gold } = paintOf(mesh, place);
      for (const [shown, wanted] of [
        [red, r],
        [green, g],
        [blue, b],
      ])
        expect(shown).toBeCloseTo(wanted, 5);
      return { shape: mesh.getGeometryIdAt(place), gold };
    };
    const paris = show("paris", 1, PLAYER_COLORS[0]);
    expect(paris.gold).toBe(1);
    expect(show("paris", 2, BLUE)).toEqual(paris);
    // Gold would vanish beside yellow: that player has copper.
    expect(show("paris", 2, "#ffd91a")).toEqual({ ...paris, gold: 0 });
    expect(show("rome", 3, BLUE).shape).not.toBe(paris.shape);
    expect(mesh.unusedVertexCount).toBe(free);

    batch.begin();
    batch.commit();
    expect(mesh.visible).toBe(false);
  });
});
