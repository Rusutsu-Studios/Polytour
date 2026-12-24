import { describe, expect, it } from "vitest";
import {
  BOARD,
  BOARD_SIZE,
  PAWNS,
  type PawnId,
  SEATS,
} from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import {
  BUILDING_BAND,
  buildingBandZ,
  INNER_HALF,
  LOT_DEPTH,
  LOT_TOP,
  LOT_WIDTH,
  PAWN_BAND,
  pawnBandZ,
  priceBandZ,
  screenPoint,
  screenTop,
  tileCenter,
  tilePoint,
  tileSide,
} from "./board-layout.js";
import {
  ALONE,
  namedAbove,
  type PawnPlace,
  passingSpot,
  pawnPlaces,
  pawnScale,
  pawnSpot,
} from "./pawn-places.js";
import { testPieces } from "./pawns/fixture.js";
import { pieceGeometry } from "./pawns/pieces.js";

/** Radius of a pawn's base, before scaling. */
const BASE = 0.203;
/** Radius of the gold disc under the pawn in turn, before scaling. */
const DISC = 0.28;
const COUNTS = SEATS.map((seat) => seat + 1);
const LOTS = BOARD.filter(({ index }) => index % 8 !== 0).map(
  ({ index }) => index,
);
/** One lot on each side; the others only repeat them. */
const SIDES = [4, 12, 20, 28] as const;
const CORNERS = [0, 8, 16, 24] as const;

const placesOf = (count: number) =>
  Array.from({ length: count }, (_, place): PawnPlace => ({ place, count }));
const EVERY_PLACE = COUNTS.flatMap(placesOf);
const named = ({ place, count }: PawnPlace, tile: number) =>
  `${place} of ${count} on ${tile}`;

/** Gives the tile-local x and z of the ground that screen points lie over. */
function lotPoints(tile: number) {
  const at = (localX: number, localZ: number) => {
    const [wx, wz] = tilePoint(tile, localX, localZ);
    return screenPoint(wx, LOT_TOP, wz);
  };
  const [ox, oy] = at(0, 0);
  const [ax, ay] = at(1, 0);
  const [bx, by] = at(0, 1);
  const [ux, uy, vx, vy] = [ax - ox, ay - oy, bx - ox, by - oy];
  const determinant = ux * vy - uy * vx;
  return (x: number, y: number) => {
    const [px, py] = [x - ox, y - oy];
    return [
      (px * vy - py * vx) / determinant,
      (ux * py - uy * px) / determinant,
    ] as const;
  };
}

const pieces = testPieces();

/** The faces of a pawn turned to the camera, as weighted screen points. */
function drawnFigure(pawn: PawnId, size: number) {
  const geometry = pieceGeometry(pieces[pawn], "#be3d24").toNonIndexed();
  // The piece faces the camera, as in Pawn.tsx.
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

/** Distances of a point of a lot from the middle of its pavement. */
function fromPavement(tile: number, [x, z]: readonly [number, number]) {
  const [cx, cz] = tilePoint(tile, 0, pawnBandZ(tile));
  const alongX = tileSide(tile) % 2 === 0;
  return {
    along: Math.abs(alongX ? x - cx : z - cz),
    across: Math.abs(alongX ? z - cz : x - cx),
  };
}

const distance = (
  [ax, az]: readonly [number, number],
  [bx, bz]: readonly [number, number],
) => Math.hypot(ax - bx, az - bz);

describe("where pawns stand", () => {
  it("stands a pawn alone in the middle of the pavement, clear of its edges", () => {
    for (const tile of LOTS) {
      const { along, across } = fromPavement(tile, pawnSpot(tile, ALONE));
      expect(along).toBeLessThan(0.03);
      expect(across).toBeLessThan(0.03);
      // Even the gold disc of the player in turn lies wholly on the space.
      const disc = pawnScale(1) * DISC;
      expect(across + disc).toBeLessThan(PAWN_BAND / 2);
      expect(along + disc).toBeLessThan(LOT_WIDTH / 2);
    }
  });

  it("keeps the base of every pawn on the pavement of its lot", () => {
    for (const tile of LOTS)
      for (const place of EVERY_PLACE) {
        const { along, across } = fromPavement(tile, pawnSpot(tile, place));
        const base = pawnScale(place.count) * BASE;
        expect(along + base, named(place, tile)).toBeLessThan(LOT_WIDTH / 2);
        // The back row may put a heel on the line of the price strip.
        expect(across + base, named(place, tile)).toBeLessThan(
          PAWN_BAND / 2 + 0.01,
        );
      }
  });

  it("never lets two pawns of a space run into each other", () => {
    for (const { index } of BOARD)
      for (const count of COUNTS) {
        const spots = placesOf(count).map((place) => pawnSpot(index, place));
        // They may touch, never merge.
        for (const [a, spot] of spots.entries())
          for (const [b, other] of spots.entries())
            if (a < b)
              expect(
                distance(spot, other),
                `${a} and ${b} of ${count} on ${index}`,
              ).toBeGreaterThan(pawnScale(count) * BASE * 2 * 0.85);
      }
  });

  it("never lets pawns of two neighbouring spaces run into each other", () => {
    for (const { index } of BOARD) {
      const next = (index + 1) % BOARD_SIZE;
      for (const place of EVERY_PLACE)
        for (const other of EVERY_PLACE) {
          // Eight places at a table: both spaces together hold no more.
          if (place.count + other.count > SEATS.length) continue;
          const room =
            (pawnScale(place.count) + pawnScale(other.count)) * BASE * 0.85;
          expect(
            distance(pawnSpot(index, place), pawnSpot(next, other)),
            `${named(place, index)}, ${named(other, next)}`,
          ).toBeGreaterThan(room);
        }
    }
  });

  it("draws most of every figure over its own space", () => {
    for (const count of COUNTS) {
      const figures = PAWNS.map((pawn) => drawnFigure(pawn, pawnScale(count)));
      // The two other sides mirror these.
      for (const tile of SIDES.slice(0, 2))
        for (const place of placesOf(count)) {
          const lotPoint = lotPoints(tile);
          const [x, z] = pawnSpot(tile, place);
          const foot = screenPoint(x, LOT_TOP, z);
          const over = figures.map((figure) => {
            let own = 0;
            let all = 0;
            for (const { at, area } of figure) {
              const [across, deep] = lotPoint(foot[0] + at[0], foot[1] + at[1]);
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
            named(place, tile),
          ).toBeGreaterThan(count === 1 ? 0.9 : count < 5 ? 0.65 : 0.45);
        }
    }
  });

  it("keeps pawns apart on screen, from left to right in their order", () => {
    for (const { index } of BOARD)
      for (const count of COUNTS.slice(1)) {
        const columns = placesOf(count).map((place) => {
          const [x, z] = pawnSpot(index, place);
          return screenPoint(x, LOT_TOP, z)[0];
        });
        // Two sides mirror the others.
        const way = Math.sign(columns[count - 1] - columns[0]);
        // Up to four, nobody hides behind the one in front.
        for (const [place, column] of columns.slice(1).entries())
          expect(
            (column - columns[place]) * way,
            `${place + 1} of ${count} on ${index}`,
          ).toBeGreaterThan(count < 5 ? 0.1 : -1e-9);
      }
  });

  it("stands pawns at the same place before the price on every side", () => {
    const offset = (place: PawnPlace, tile: number) => {
      const [x, z] = pawnSpot(tile, place);
      const [px, pz] = tilePoint(tile, 0, priceBandZ(tile));
      const pawn = screenPoint(x, LOT_TOP, z);
      const price = screenPoint(px, LOT_TOP, pz);
      return [pawn[0] - price[0], pawn[1] - price[1]] as const;
    };
    for (const place of EVERY_PLACE) {
      const [across, up] = offset(place, 4);
      // The prints of sides 1 and 3 slant the other way: their pawns mirror.
      for (const [tile, mirror] of [
        [12, -1],
        [20, 1],
        [28, -1],
      ] as const) {
        const at = offset(place, tile);
        expect(at[0], named(place, tile)).toBeCloseTo(across * mirror, 9);
        expect(at[1], named(place, tile)).toBeCloseTo(up, 9);
      }
    }
  });

  it("never stands a pawn in front of its own space's buildings", () => {
    for (const tile of LOTS) {
      const [bx, bz] = tilePoint(
        tile,
        0,
        buildingBandZ(tile) - screenTop(tile) * (BUILDING_BAND / 2),
      );
      const plot = screenPoint(bx, LOT_TOP, bz);
      for (const place of EVERY_PLACE) {
        const [x, z] = pawnSpot(tile, place);
        const head = screenPoint(x, LOT_TOP + pawnScale(place.count) * 0.72, z);
        // The front edge of the plot, followed to the pawn's own column. On
        // screen, every side of the board rises one unit for each √3 across.
        const lean = tile % 16 < 8 ? -1 : 1;
        const edge = plot[1] + ((head[0] - plot[0]) * lean) / Math.sqrt(3);
        expect(head[1], named(place, tile)).toBeLessThan(edge);
      }
    }
  });

  it("stands corner pawns on the free inner quarter of the corner", () => {
    for (const index of CORNERS) {
      const [cx, cz] = tileCenter(index);
      for (const place of EVERY_PLACE) {
        const [x, z] = pawnSpot(index, place);
        // Closer to the board center than the corner's own center, on both axes.
        expect(Math.abs(x), named(place, index)).toBeLessThan(Math.abs(cx));
        expect(Math.abs(z), named(place, index)).toBeLessThan(Math.abs(cz));
        expect(Math.min(Math.abs(x), Math.abs(z))).toBeGreaterThan(INNER_HALF);
      }
    }
  });

  it("names a pawn over its head only behind somebody on Start", () => {
    // In a full back row somebody waits in front; in the front row, nobody.
    expect(namedAbove(0, { place: 2, count: 8 })).toBe(true);
    expect(namedAbove(0, { place: 3, count: 8 })).toBe(false);
    expect(namedAbove(0, ALONE)).toBe(false);
    // Everywhere else a price stands behind the head.
    for (let tile = 1; tile < BOARD_SIZE; tile++)
      expect(namedAbove(tile, { place: 2, count: 8 })).toBe(false);
  });
});

describe("who stands where", () => {
  const player = (seat: Seat, position: number, bankrupt = false) => ({
    seat,
    position,
    bankrupt,
  });

  it("shares each space among those who stand on it, in the order of seats", () => {
    const places = pawnPlaces([
      player(3, 5),
      player(0, 5),
      player(1, 9),
      player(2, 5),
    ]);
    expect([...places].sort(([a], [b]) => a - b)).toEqual([
      [0, { place: 0, count: 3 }],
      [1, ALONE],
      [2, { place: 1, count: 3 }],
      [3, { place: 2, count: 3 }],
    ]);
  });

  it("keeps no place for a bankrupt player", () => {
    const places = pawnPlaces([player(0, 5, true), player(1, 5)]);
    expect(places.get(0)).toBeUndefined();
    expect(places.get(1)).toEqual(ALONE);
  });

  it("never makes two pawns cross when somebody comes or goes", () => {
    const seats: readonly Seat[] = [0, 2, 3, 5, 7];
    const order = (group: readonly Seat[]) => {
      const places = pawnPlaces(group.map((seat) => player(seat, 12)));
      return [...group].sort(
        (a, b) => (places.get(a)?.place ?? 0) - (places.get(b)?.place ?? 0),
      );
    };
    for (const comer of [1, 4, 6] as const)
      expect(order([...seats, comer]).filter((seat) => seat !== comer)).toEqual(
        order(seats),
      );
  });
});

describe("a walking pawn", () => {
  it("touches the middle of a free space", () => {
    for (const { index } of BOARD)
      expect(passingSpot(index, false)).toEqual(pawnSpot(index, ALONE));
  });

  it("goes round up to three pawns without touching them", () => {
    for (const { index } of BOARD)
      for (const place of [1, 2, 3].flatMap(placesOf))
        expect(
          distance(passingSpot(index, true), pawnSpot(index, place)),
          named(place, index),
        ).toBeGreaterThan(
          (pawnScale(1) + pawnScale(place.count)) * BASE * 0.85,
        );
  });

  it("walks from space to space without a long jump", () => {
    for (const { index } of BOARD) {
      const next = (index + 1) % BOARD_SIZE;
      const stops = (tile: number) => [
        passingSpot(tile, false),
        passingSpot(tile, true),
        ...EVERY_PLACE.map((place) => pawnSpot(tile, place)),
      ];
      for (const from of stops(index).slice(0, 2))
        for (const to of stops(next)) {
          expect(distance(from, to), `from ${index}`).toBeGreaterThan(0.3);
          expect(distance(from, to), `from ${index}`).toBeLessThan(2.4);
        }
    }
  });
});
