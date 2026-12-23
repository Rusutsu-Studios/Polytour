import { describe, expect, it } from "vitest";
import {
  BOARD,
  BOARD_SIZE,
  PAWNS,
  type PawnId,
  SEAT_PLACES,
  SEATS,
} from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import {
  BOARD_HALF,
  BUILDING_BAND,
  buildingBandZ,
  faceRotation,
  hidesPrint,
  INNER_HALF,
  LOT_DEPTH,
  LOT_TOP,
  LOT_WIDTH,
  NAME_BAND,
  NAME_GAP,
  namedAbove,
  PAWN_BAND,
  PRICE_BAND,
  pawnBandZ,
  pawnScale,
  pawnSpot,
  priceBandZ,
  reserveAnchor,
  screenPoint,
  screenTop,
  tileCenter,
  tilePoint,
  tileRotation,
  tileSize,
  visibleFaces,
} from "./board-layout.js";
import { pawnGeometry } from "./models.js";
import { DICE_REST, DIE_WIDTH } from "./town-layout.js";

/** The roomy layout of up to four pawns, and the crowded one of up to eight. */
const TABLES = [
  { crowded: false, seats: SEATS.slice(0, 4) },
  { crowded: true, seats: SEATS },
] as const;
/** Radius of a pawn's base, before scaling. */
const BASE = 0.203;
/** Two pawns may touch, never merge. */
const spacing = (crowded: boolean) => pawnScale(crowded) * BASE * 2 * 0.85;

function standing(): [Seat, boolean][] {
  return TABLES.flatMap(({ crowded, seats }) =>
    seats.map((seat): [Seat, boolean] => [seat, crowded]),
  );
}

/** Tile-local x and z of the ground a screen point lies over. */
function lotPoint(tile: number, [x, y]: readonly [number, number]) {
  const at = (localX: number, localZ: number) => {
    const [wx, wz] = tilePoint(tile, localX, localZ);
    return screenPoint(wx, LOT_TOP, wz);
  };
  const [ox, oy] = at(0, 0);
  const [ax, ay] = at(1, 0);
  const [bx, by] = at(0, 1);
  const [ux, uy, vx, vy] = [ax - ox, ay - oy, bx - ox, by - oy];
  const [px, py] = [x - ox, y - oy];
  const determinant = ux * vy - uy * vx;
  return [
    (px * vy - py * vx) / determinant,
    (ux * py - uy * px) / determinant,
  ] as const;
}

/** The faces of a pawn turned to the camera, as weighted screen points. */
function drawnFigure(pawn: PawnId, crowded: boolean) {
  const geometry = pawnGeometry(pawn, "#be3d24");
  const size = pawnScale(crowded);
  // The figurine faces the camera, as in Pawn.tsx.
  geometry.rotateY(Math.PI / 4).scale(size, size, size);
  const position = geometry.getAttribute("position");
  const corner = (vertex: number) =>
    screenPoint(
      position.getX(vertex),
      position.getY(vertex),
      position.getZ(vertex),
    );
  const faces: { at: readonly [number, number]; area: number }[] = [];
  for (let vertex = 0; vertex < position.count; vertex += 3) {
    const [a, b, c] = [corner(vertex), corner(vertex + 1), corner(vertex + 2)];
    const area =
      ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
    if (area > 0)
      faces.push({
        at: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3],
        area,
      });
  }
  geometry.dispose();
  return faces;
}

function screen(index: number) {
  const [x, z] = tileCenter(index);
  return screenPoint(x, LOT_TOP, z);
}

/** World direction of a tile-local axis after a y rotation. */
function rotate(rotation: number, x: number, z: number) {
  return [
    x * Math.cos(rotation) + z * Math.sin(rotation),
    -x * Math.sin(rotation) + z * Math.cos(rotation),
  ] as const;
}

function screenDirection(x: number, z: number) {
  const [ax, ay] = screenPoint(0, 0, 0);
  const [bx, by] = screenPoint(x, 0, z);
  return [bx - ax, by - ay] as const;
}

describe("board layout", () => {
  it("puts Start in front and the other corners left, back and right", () => {
    const corners = [0, 8, 16, 24].map(screen);
    const [start, island, championship, worldTour] = corners;
    const ys = corners.map(([, y]) => y);
    const xs = corners.map(([x]) => x);
    expect(start[1]).toBe(Math.min(...ys));
    expect(championship[1]).toBe(Math.max(...ys));
    expect(island[0]).toBe(Math.min(...xs));
    expect(worldTour[0]).toBe(Math.max(...xs));
    expect(Math.abs(start[0])).toBeLessThan(1e-9);
  });

  it("leaves Start towards the left and runs clockwise on screen", () => {
    expect(screen(1)[0]).toBeLessThan(screen(0)[0]);
    expect(screen(31)[0]).toBeGreaterThan(screen(0)[0]);
    // Shoelace sum over screen points: negative means clockwise with y up.
    let area = 0;
    for (let index = 0; index < BOARD_SIZE; index++) {
      const [x1, y1] = screen(index);
      const [x2, y2] = screen((index + 1) % BOARD_SIZE);
      area += x1 * y2 - x2 * y1;
    }
    expect(area).toBeLessThan(0);
  });

  it("tiles every lot inside the square without overlaps", () => {
    const rectangles = BOARD.map((tile) => {
      const [x, z] = tileCenter(tile.index);
      const [along, depth] = tileSize(tile.index);
      const [ax, az] = rotate(tileRotation(tile.index), along, depth);
      const halfX = Math.abs(ax) / 2;
      const halfZ = Math.abs(az) / 2;
      return {
        minX: x - halfX,
        maxX: x + halfX,
        minZ: z - halfZ,
        maxZ: z + halfZ,
      };
    });
    let area = 0;
    for (const [index, a] of rectangles.entries()) {
      expect(a.minX).toBeGreaterThanOrEqual(-BOARD_HALF - 1e-9);
      expect(a.maxX).toBeLessThanOrEqual(BOARD_HALF + 1e-9);
      expect(a.minZ).toBeGreaterThanOrEqual(-BOARD_HALF - 1e-9);
      expect(a.maxZ).toBeLessThanOrEqual(BOARD_HALF + 1e-9);
      area += (a.maxX - a.minX) * (a.maxZ - a.minZ);
      for (const b of rectangles.slice(index + 1)) {
        const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
        expect(overlapX <= 1e-9 || overlapZ <= 1e-9).toBe(true);
      }
    }
    // Lots and corners exactly fill the ring around the inner square.
    expect(area).toBeCloseTo(4 * BOARD_HALF ** 2 - 4 * INNER_HALF ** 2, 9);
  });

  it("prints every face upright and left to right on screen", () => {
    for (const tile of BOARD) {
      const rotation = faceRotation(tile.index);
      // Canvas right is plane +x; canvas top is plane +y, laid flat as -z.
      const [rightX] = screenDirection(...rotate(rotation, 1, 0));
      const [, upY] = screenDirection(...rotate(rotation, 0, -1));
      expect(rightX).toBeGreaterThan(0);
      expect(upY).toBeGreaterThan(0);
    }
  });

  it("keeps the building plot at the top of each lot on screen", () => {
    for (const tile of BOARD) {
      if (tile.index % 8 === 0) continue;
      const band = tilePoint(tile.index, 0, buildingBandZ(tile.index));
      const print = tilePoint(
        tile.index,
        0,
        -screenTop(tile.index) * (LOT_DEPTH / 2 - BUILDING_BAND),
      );
      expect(screenPoint(band[0], LOT_TOP, band[1])[1]).toBeGreaterThan(
        screenPoint(print[0], LOT_TOP, print[1])[1],
      );
    }
  });

  it("stacks four bands that fill each lot from its top to its bottom", () => {
    expect(BUILDING_BAND + NAME_BAND + PRICE_BAND + PAWN_BAND).toBeCloseTo(
      LOT_DEPTH,
      9,
    );
    for (const tile of BOARD) {
      if (tile.index % 8 === 0) continue;
      const height = (localZ: number) => {
        const [x, z] = tilePoint(tile.index, 0, localZ);
        return screenPoint(x, LOT_TOP, z)[1];
      };
      const plot = buildingBandZ(tile.index);
      const price = priceBandZ(tile.index);
      const pawns = pawnBandZ(tile.index);
      expect(height(plot)).toBeGreaterThan(height(price));
      expect(height(price)).toBeGreaterThan(height(pawns));
      // The name takes the rest of the ground between the plot and the price.
      expect(Math.abs(plot - price)).toBeCloseTo(
        BUILDING_BAND / 2 + NAME_BAND + PRICE_BAND / 2,
        9,
      );
      // The price strip starts where the pavement ends, never under it.
      expect(Math.abs(price - pawns)).toBeCloseTo(
        (PRICE_BAND + PAWN_BAND) / 2,
        9,
      );
      expect(Math.abs(pawns) + PAWN_BAND / 2).toBeCloseTo(LOT_DEPTH / 2, 9);
    }
  });

  it("turns facades toward the camera", () => {
    for (const tile of BOARD) {
      const [faceX, faceZ] = visibleFaces(tile.index);
      for (const [x, z] of [
        [faceX, 0],
        [0, faceZ],
      ] as const) {
        const [, depth] = screenDirection(
          ...rotate(tileRotation(tile.index), x, z),
        );
        // Moving toward a visible face moves toward the camera: down the screen.
        expect(depth).toBeLessThan(0);
      }
    }
  });

  it("stands lot pawns on the pavement of their own lot", () => {
    for (const tile of BOARD) {
      if (tile.index % 8 === 0) continue;
      const [cx, cz] = tilePoint(tile.index, 0, pawnBandZ(tile.index));
      for (const [seat, crowded] of standing()) {
        const [x, z] = pawnSpot(seat, tile.index, crowded);
        const alongX = Math.floor(tile.index / 8) % 2 === 0;
        const along = Math.abs(alongX ? x - cx : z - cz);
        const across = Math.abs(alongX ? z - cz : x - cx);
        const at = `${seat} on ${tile.index}`;
        expect(across, at).toBeLessThan(PAWN_BAND / 2);
        // The whole base stays between the lines of the space.
        const base = pawnScale(crowded) * BASE;
        expect(along + base, at).toBeLessThanOrEqual(LOT_WIDTH / 2);
      }
    }
  });

  it("draws most of every figure over its own space", () => {
    for (const { crowded, seats } of TABLES) {
      const figures = PAWNS.map((pawn) => drawnFigure(pawn, crowded));
      // One lot on each side; the others only repeat them.
      for (const tile of [4, 12, 20, 28])
        for (const seat of seats) {
          const [x, z] = pawnSpot(seat, tile, crowded);
          const foot = screenPoint(x, LOT_TOP, z);
          const over = figures.map((figure) => {
            let own = 0;
            let all = 0;
            for (const { at, area } of figure) {
              const [across, deep] = lotPoint(tile, [
                foot[0] + at[0],
                foot[1] + at[1],
              ]);
              all += area;
              if (
                Math.abs(across) < LOT_WIDTH / 2 &&
                Math.abs(deep) < LOT_DEPTH / 2
              )
                own += area;
            }
            return own / all;
          });
          expect(
            over.reduce((sum, share) => sum + share, 0) / over.length,
            `${seat} on ${tile}${crowded ? " (crowded)" : ""}`,
          ).toBeGreaterThan(crowded ? 0.5 : 0.65);
        }
    }
  });

  it("keeps the four pawns of a full lot apart on screen", () => {
    const [{ crowded, seats }] = TABLES;
    for (const tile of [4, 12, 20, 28]) {
      const columns = seats
        .map((seat) => {
          const [x, z] = pawnSpot(seat, tile, crowded);
          return screenPoint(x, LOT_TOP, z)[0];
        })
        .sort((a, b) => a - b);
      // Closer than this, the one in front hides the one behind it.
      for (const [index, column] of columns.slice(1).entries())
        expect(column - columns[index], `on ${tile}`).toBeGreaterThan(0.11);
    }
  });

  it("knows which waiting pawns stand before a name or a price", () => {
    // The fourth place of a lot is behind the others, over its own amount.
    for (const tile of [2, 12, 20, 28]) {
      expect(hidesPrint(0, tile), `${tile}`).toBe(false);
      expect(hidesPrint(3, tile), `${tile}`).toBe(true);
    }
    // Nothing is printed behind the pawns of a corner at the front or the back.
    for (const tile of [0, 16])
      for (const seat of SEATS)
        expect(hidesPrint(seat, tile, true)).toBe(false);
    // Half a turn puts the pavement behind the prices of the same lots.
    for (const seat of [0, 1, 2, 3] as const)
      for (const tile of [2, 12, 20, 28])
        expect(hidesPrint(seat, tile, false, Math.PI)).toBe(false);
  });

  it("names a pawn over its head only behind somebody on Start", () => {
    const table = SEATS.slice(0, 4);
    // The first player starts in the back row, the fourth one in front.
    expect(namedAbove(0, 0, table)).toBe(true);
    expect(namedAbove(0, 0, [0])).toBe(false);
    expect(namedAbove(3, 0, table)).toBe(false);
    // Everywhere else a price stands behind the head.
    for (let tile = 1; tile < BOARD_SIZE; tile += 1)
      expect(namedAbove(0, tile, table)).toBe(false);
  });

  it("stands pawns at the same place before the price on every side", () => {
    const offset = (seat: Seat, tile: number, crowded: boolean) => {
      const [x, z] = pawnSpot(seat, tile, crowded);
      const [px, pz] = tilePoint(tile, 0, priceBandZ(tile));
      const pawn = screenPoint(x, LOT_TOP, z);
      const price = screenPoint(px, LOT_TOP, pz);
      return [pawn[0] - price[0], pawn[1] - price[1]] as const;
    };
    for (const [seat, crowded] of standing()) {
      const [across, up] = offset(seat, 4, crowded);
      // The prints of sides 1 and 3 slant the other way: their pawns mirror.
      for (const [tile, mirror] of [
        [12, -1],
        [20, 1],
        [28, -1],
      ] as const) {
        const at = offset(seat, tile, crowded);
        expect(at[0], `${seat} on ${tile}`).toBeCloseTo(across * mirror, 9);
        expect(at[1], `${seat} on ${tile}`).toBeCloseTo(up, 9);
      }
    }
  });

  it("never stands a pawn in front of its own space's buildings", () => {
    for (const tile of BOARD) {
      if (tile.index % 8 === 0) continue;
      const [bx, bz] = tilePoint(
        tile.index,
        0,
        buildingBandZ(tile.index) - screenTop(tile.index) * (BUILDING_BAND / 2),
      );
      const plot = screenPoint(bx, LOT_TOP, bz);
      for (const [seat, crowded] of standing()) {
        const [x, z] = pawnSpot(seat, tile.index, crowded);
        const head = screenPoint(x, LOT_TOP + pawnScale(crowded) * 0.72, z);
        // The front edge of the plot, followed to the pawn's own column. On
        // screen, every side of the board rises one unit for each √3 across.
        const lean = tile.index % 16 < 8 ? -1 : 1;
        const edge = plot[1] + ((head[0] - plot[0]) * lean) / Math.sqrt(3);
        expect(head[1], `${seat} on ${tile.index}`).toBeLessThan(edge);
      }
    }
  });

  it("walks from space to space without a detour or a long jump", () => {
    for (const tile of BOARD)
      for (const [seat, crowded] of standing()) {
        const [x, z] = pawnSpot(seat, tile.index, crowded);
        const next = (tile.index + 1) % BOARD_SIZE;
        const [nx, nz] = pawnSpot(seat, next, crowded);
        const hop = Math.hypot(nx - x, nz - z);
        expect(hop, `${seat} from ${tile.index}`).toBeGreaterThan(0.5);
        expect(hop, `${seat} from ${tile.index}`).toBeLessThan(2.4);
      }
  });

  it("stands corner pawns on the free inner quarter of the corner", () => {
    for (const index of [0, 8, 16, 24]) {
      const [cx, cz] = tileCenter(index);
      for (const [seat, crowded] of standing()) {
        const [x, z] = pawnSpot(seat, index, crowded);
        // Closer to the board center than the corner's own center, on both axes.
        expect(Math.abs(x)).toBeLessThan(Math.abs(cx));
        expect(Math.abs(z)).toBeLessThan(Math.abs(cz));
        expect(Math.min(Math.abs(x), Math.abs(z))).toBeGreaterThan(INNER_HALF);
      }
    }
  });

  it.each(TABLES)(
    "never lets two different players' pawns collide (crowded: $crowded)",
    ({ crowded, seats }) => {
      const spots = BOARD.flatMap((tile) =>
        seats.map((seat) => ({
          seat,
          tile: tile.index,
          at: pawnSpot(seat, tile.index, crowded),
        })),
      );
      const collisions = spots.flatMap((a, index) =>
        spots.slice(index + 1).flatMap((b) => {
          const distance = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
          return a.seat === b.seat || distance > spacing(crowded)
            ? []
            : [`${a.seat}@${a.tile} / ${b.seat}@${b.tile}: ${distance}`];
        }),
      );
      expect(collisions).toEqual([]);
    },
  );

  it("rests the dice inside the printed name, clear of its letters", () => {
    for (const [x, z] of DICE_REST)
      for (const dx of [-0.5, 0.5])
        for (const dz of [-0.5, 0.5]) {
          const [right] = screenPoint(
            x + dx * DIE_WIDTH,
            0,
            z + dz * DIE_WIDTH,
          );
          expect(Math.abs(right)).toBeLessThan(NAME_GAP - 0.2);
        }
  });

  it("puts each cash reserve beside its corner HUD", () => {
    for (const table of [[], SEATS])
      for (const seat of SEATS) {
        const [x, z] = reserveAnchor(seat, table).position;
        const [sx, sy] = screenPoint(x, 0, z);
        const { side, edge } = SEAT_PLACES[seat];
        expect(sx < 0 ? "left" : "right").toBe(side);
        expect(sy < 0 ? "bottom" : "top").toBe(edge);
      }
  });

  it("lays two reserves of one side apart, in the order of the table", () => {
    const at = (seat: Seat) => {
      const [x, z] = reserveAnchor(seat, SEATS).position;
      return screenPoint(x, 0, z);
    };
    for (const [corner, beside] of [
      [0, 4],
      [1, 6],
      [2, 5],
      [3, 7],
    ] as const) {
      const [ax, ay] = at(corner);
      const [bx, by] = at(beside);
      expect(Math.hypot(ax - bx, ay - by)).toBeGreaterThan(1.7);
      // Alone on its side, each reserve keeps the middle.
      expect(reserveAnchor(corner, [corner]).position).toEqual(
        reserveAnchor(beside, [beside]).position,
      );
    }
  });
});
