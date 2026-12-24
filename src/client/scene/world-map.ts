import type { CountryId } from "../../shared/board/index.js";
import type { Vec2 } from "./board-layout.js";

// The travel map printed in the middle of the board: an original, simplified
// world drawn by hand as longitude and latitude points, moved where a truer coast
// would read worse. Only silhouettes that read at a glance are kept; the painter
// rounds every corner of these outlines.

type Land = {
  readonly outline: readonly Vec2[];
  /** A land far from the middle meridian, drawn upright around this point. */
  readonly center?: Vec2;
};

/** Continents and islands, each a closed outline of [longitude, latitude]. */
export const LANDS: readonly Land[] = [
  // North and Central America. At their true coordinates they would lean along
  // the edge of the diamond, so these points stand them more upright.
  {
    outline: [
      [-134, 40.5],
      [-140, 45.5],
      [-134.5, 48],
      [-135.5, 51.5],
      [-131.5, 54],
      [-136.5, 58.5],
      [-134, 61],
      [-139.5, 64.5],
      [-122.5, 62.5],
      [-112, 58],
      [-106, 55],
      [-93.5, 50.5],
      [-84, 49.5],
      [-92, 55],
      [-102, 60],
      [-103, 63.5],
      [-88, 61.5],
      [-74, 57],
      [-62, 54],
      [-65, 51],
      [-72.5, 50],
      [-63, 48],
      [-69.5, 45],
      [-73.5, 42.5],
      [-73, 38],
      [-75.5, 34],
      [-73.5, 31],
      [-64, 23],
      [-72, 26.5],
      [-78, 30.5],
      [-84, 29.5],
      [-89, 28],
      [-86, 24],
      [-79.5, 19],
      [-76.5, 18.5],
      [-76.5, 22.5],
      [-71.5, 21],
      [-70.5, 17.5],
      [-73.5, 16.5],
      [-68, 13.5],
      [-69, 9],
      [-70, 5.5],
      [-74, 12],
      [-80.5, 16],
      [-89.5, 20.5],
      [-97.5, 26],
      [-104.5, 29],
      [-94.5, 22.5],
      [-99.5, 24.5],
      [-108, 29.5],
      [-116, 33.5],
      [-121.5, 38],
      [-123, 41.5],
      [-130, 42.5],
    ],
  },
  // Greenland, a little west of its place to leave Europe clear.
  {
    center: [-84, 72],
    outline: [
      [-80, 61],
      [-90, 66],
      [-93, 71],
      [-108, 76],
      [-96, 82],
      [-66, 82],
      [-60, 76],
      [-68, 70],
      [-76, 67],
    ],
  },
  // Cuba and Hispaniola.
  {
    outline: [
      [-70, 19],
      [-66, 21.5],
      [-51.5, 17.5],
      [-60.5, 18],
    ],
  },
  // South America.
  {
    outline: [
      [-79, 6],
      [-73, 10],
      [-61, 9],
      [-51, 6],
      [-50, -0.5],
      [-42, -1.5],
      [-33, -5.5],
      [-36, -11],
      [-39, -15],
      [-39.5, -21],
      [-50, -25],
      [-52, -31],
      [-62, -35],
      [-64, -39],
      [-71, -40],
      [-74, -47],
      [-78, -51],
      [-74, -56],
      [-87, -53],
      [-84, -45],
      [-78, -34],
      [-72, -20],
      [-76, -15],
      [-82, -6],
      [-81, 0],
      [-77, 4],
    ],
  },
  // Africa.
  {
    outline: [
      [-7, 35],
      [3, 37],
      [11, 38.5],
      [11, 32],
      [19, 30],
      [23, 34],
      [33, 31.5],
      [36, 25],
      [38, 18],
      [43, 11],
      [53, 13],
      [48, 3],
      [40, -3],
      [39, -8],
      [42, -16],
      [35, -20],
      [35.5, -26],
      [31, -32],
      [25, -35],
      [17, -35.5],
      [15, -26],
      [11, -17],
      [14, -9],
      [8, 0],
      [10, 5],
      [4, 5.5],
      [-2, 4.5],
      [-9, 3.5],
      [-14, 9],
      [-18.5, 15],
      [-17, 23],
      [-11, 30],
    ],
  },
  // Madagascar.
  {
    outline: [
      [50, -10],
      [51, -17],
      [46.5, -28],
      [42.5, -23],
      [44.5, -16],
    ],
  },
  // Europe and Asia, clockwise from Lisbon along the Mediterranean.
  {
    outline: [
      [-9.5, 37.2],
      [-5, 36.4],
      [0, 38],
      [1, 41],
      [4, 43.5],
      [8.5, 44.8],
      [11, 42.5],
      [16, 39.5],
      [16, 36.5],
      [19.5, 40.5],
      [12.5, 43.5],
      [12, 46.5],
      [16, 44],
      [20, 41],
      [22, 35.5],
      [24.5, 38.5],
      [23, 41],
      [28, 40.5],
      [26, 37],
      [30, 36],
      [36.5, 37],
      [34.5, 31],
      [34, 28.5],
      [38, 23],
      [42, 13],
      [45, 12],
      [53, 16],
      [61, 22.5],
      [56, 25.5],
      [51, 24],
      [47, 31],
      [54, 26.5],
      [66, 25.5],
      [72, 21],
      [73, 15],
      [77.5, 6],
      [80, 14],
      [87, 22],
      [92, 23],
      [94, 15.5],
      [98, 16],
      [98, 8],
      [104, 0],
      [104, 6],
      [99.5, 12],
      [103, 11.5],
      [106, 8],
      [110, 13],
      [106, 20],
      [111, 21],
      [118, 23],
      [122.5, 29],
      [120, 35],
      [123, 37.5],
      [118, 39],
      [122, 41],
      [125.5, 39],
      [125.5, 33.5],
      [130.5, 34.5],
      [128, 40],
      [132, 43],
      [138, 45],
      [141, 53],
      [133, 54],
      [146, 58.5],
      [167.5, 60.5],
      [174, 59.5],
      [158, 55.5],
      [146, 50],
      [161, 53.5],
      [180.5, 58.5],
      [202, 61],
      [223.5, 65],
      [226, 67.5],
      [202, 69.5],
      [162, 70],
      [140, 74],
      [128, 72],
      [106, 79],
      [82, 73],
      [70, 74],
      [66, 68],
      [54, 69.5],
      [45, 68],
      [41, 63.5],
      [33, 65],
      [42, 67.5],
      [28, 72],
      [16, 70],
      [10, 63.5],
      [4, 61.5],
      [6, 57],
      [11, 60],
      [13, 54.5],
      [17, 57],
      [16.5, 61.5],
      [22, 67],
      [27, 65.5],
      [21, 62],
      [23, 59.5],
      [30, 60.5],
      [22, 58],
      [20, 53.5],
      [12, 53.5],
      [11, 58.5],
      [7.5, 57],
      [9, 53.5],
      [4, 52.5],
      [0, 49.5],
      [-6, 48.5],
      [-1, 46.5],
      [-1.5, 43],
      [-10, 44],
    ],
  },
  // Great Britain.
  {
    outline: [
      [-40, 52],
      [1, 49.5],
      [2, 52],
      [-4.5, 55.5],
      [-3, 58.5],
      [-41.5, 66.5],
      [-41.5, 62.5],
      [-6, 54],
      [-41.5, 56.5],
    ],
  },
  // Ireland.
  {
    outline: [
      [-45, 54.5],
      [-39.5, 54.5],
      [-40.5, 58],
      [-48.5, 59.5],
    ],
  },
  // Honshu with its southern islands, then Hokkaido.
  {
    outline: [
      [129, 30],
      [133, 32.5],
      [137, 33],
      [142, 35],
      [143, 40],
      [140.5, 42.5],
      [139, 38],
      [132, 36],
      [128.5, 33.5],
    ],
  },
  {
    outline: [
      [139, 41.5],
      [147, 43],
      [141.5, 47],
    ],
  },
  // Sumatra, Java, Borneo, Sulawesi, the Philippines and New Guinea.
  {
    outline: [
      [93, 7],
      [101, 2],
      [107, -5],
      [105, -7],
      [98, 0],
    ],
  },
  {
    outline: [
      [104, -6],
      [116, -7],
      [117, -10],
      [106, -8.5],
    ],
  },
  {
    outline: [
      [108, 1],
      [113, 3],
      [117, 9],
      [120, 4],
      [117, -5],
      [110, -4],
    ],
  },
  {
    outline: [
      [119, 2],
      [126, 2],
      [122, -1],
      [124, -6],
      [118.5, -6],
    ],
  },
  {
    outline: [
      [120, 20],
      [123, 17],
      [127, 9],
      [126, 4],
      [121, 10],
    ],
  },
  {
    outline: [
      [129, 1],
      [136, -3],
      [142, -2],
      [150, -6],
      [152, -12],
      [144, -8.5],
      [137, -9],
      [134, -4],
    ],
  },
  // Australia and Tasmania, brought closer to Asia to clear the edge.
  {
    center: [118, -20],
    outline: [
      [97, -21],
      [106, -18],
      [110, -12.5],
      [115, -10.5],
      [121, -10.5],
      [120, -17],
      [125, -18],
      [126.5, -8],
      [131, -17],
      [136, -22],
      [139, -28],
      [135, -38],
      [130, -40],
      [124, -38.5],
      [121, -33],
      [115, -30.5],
      [108, -34],
      [100, -36.5],
      [99, -29],
    ],
  },
  {
    outline: [
      [127.5, -40.5],
      [133, -40.5],
      [131, -45],
    ],
  },
];

/** Dry regions, printed one shade warmer than the rest of the land. */
export const DRYLANDS: readonly (readonly Vec2[])[] = [
  // The Sahara and Arabia.
  [
    [-25, 32],
    [0, 32],
    [30, 36],
    [44, 38],
    [62, 28],
    [58, 12],
    [40, 8],
    [20, 12],
    [-5, 12],
    [-25, 16],
  ],
  // Central Asia.
  [
    [50, 50],
    [75, 50],
    [112, 48],
    [112, 38],
    [85, 34],
    [68, 38],
    [56, 41],
  ],
  // Southern Africa.
  [
    [8, -16],
    [24, -18],
    [26, -30],
    [10, -32],
  ],
  // The North American West and Mexico.
  [
    [-122, 44],
    [-104, 44],
    [-99, 32],
    [-101, 18],
    [-120, 20],
  ],
  // The Andes and Patagonia.
  [
    [-86, -14],
    [-68, -16],
    [-66, -32],
    [-62, -44],
    [-90, -48],
    [-86, -28],
  ],
  // The Australian interior.
  [
    [100, -20],
    [122, -17],
    [134, -20],
    [136, -31],
    [122, -31],
    [100, -30],
  ],
];

/** Where the route stops in each country of the board. */
export const COUNTRY_STOPS: Readonly<Record<CountryId, Vec2>> = {
  A: [0.5, 47.2],
  B: [11, 42.8],
  C: [-7.5, 43.1],
  D: [9.5, 50],
  E: [8, 46.6],
  F: [-98, 39],
  G: [127.8, 36.8],
  H: [138.5, 36.5],
};

/**
 * The dotted route, in the order of the board. Each leg bends toward its middle
 * point; the one across the Pacific leaves by one side of the map and comes
 * back by the other.
 */
export const ROUTE: readonly (readonly [Vec2, Vec2, Vec2])[] = [
  [COUNTRY_STOPS.A, [6, 42], COUNTRY_STOPS.B],
  [COUNTRY_STOPS.B, [2, 36], COUNTRY_STOPS.C],
  [COUNTRY_STOPS.C, [-9, 52], COUNTRY_STOPS.D],
  [COUNTRY_STOPS.D, [10.5, 49], COUNTRY_STOPS.E],
  [COUNTRY_STOPS.E, [-40, 64], COUNTRY_STOPS.F],
  [COUNTRY_STOPS.F, [-130, 10], [-170, 6]],
  [[210, 6], [165, 16], COUNTRY_STOPS.G],
  [COUNTRY_STOPS.G, [133, 40], COUNTRY_STOPS.H],
];

// Half the diagonal of the middle square is 1 on both axes of a projected
// point: x runs right and y runs down on screen, before the camera flattens
// the ground.
const DEGREE = 1 / 174;
const HORIZON = -1.4;
// The meridian drawn upright. It passes left of the middle of the square, so
// the score above the dice never covers the crowded west of Europe.
const MERIDIAN = 10;
const MERIDIAN_X = -17;

/**
 * Longitude and latitude to the map: a rounded projection whose parallels
 * shorten toward the poles, so the world fills the diamond the middle square
 * makes on screen and its corners stay open sea.
 */
export function mapPoint(point: Vec2, center?: Vec2): Vec2 {
  const [x, y] = illustrated(point);
  const up = -(y - HORIZON) * DEGREE;
  const [middle, level] = center ? illustrated(center) : [MERIDIAN, 0];
  const across =
    (middle - MERIDIAN) * shorten(level) + (x - middle) * shorten(y);
  return [(across + MERIDIAN_X) * DEGREE, up];
}

/** Length of a degree of longitude at a latitude, 1 on the equator. */
function shorten(latitude: number) {
  return Math.cos((latitude * Math.PI) / 180) ** 1.15;
}

/** The liberties a tourist map takes with distances. */
function illustrated([longitude, latitude]: Vec2): Vec2 {
  // Northern lands at both ends come closer to Europe and the far north is
  // flattened: they would otherwise run off the edge of the diamond.
  const north = clamp01((latitude - 5) / 35);
  const west = (10 + 28 * north) * clamp01((-15 - longitude) / 25);
  const east = 0.3 * north * Math.max(0, longitude - 150);
  const polar = 0.2 * Math.max(0, latitude - 52);
  // Europe is enlarged, so the stops of its five countries stay apart.
  const x = longitude - 12;
  const y = latitude - polar - 42;
  const swell = 1 + 0.9 * Math.exp(-(x * x + y * y) / 600);
  return [12 + x * swell + west - east, 42 + y * swell];
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value));
}
