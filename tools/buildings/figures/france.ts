import {
  arch,
  base,
  disc,
  type Kit,
  type P2,
  type P3,
  round,
  shift,
  square,
  TOP,
} from "../kit.ts";

/** The white basilica on its green hill, a crowned tower at each corner. */
export function lyon(k: Kit) {
  base(k, "leaf");
  k.taper("leaf", 0, TOP - 1, 4, 80, 36, 70, 29, 7, 2);
  k.taper("stone", 0, TOP + 5, 4, 67, 27, 65, 25, 2.4, 0.6);
  const y = TOP + 7;
  k.box("wall", 0, y, 4, 54, 24, 18, 0.7);
  k.box("wall", 0, y + 22.6, 4, 57, 2.2, 21, 0.6);
  k.at(0, 0, 4, () => k.gable("own", 0, y + 24.6, 0, 22.6, 10.5, 58, 0.8), 90);
  k.box("gold", 0, y + 34.4, 4, 50, 1.2, 1.4, 0.3);
  for (const s of [0, 180])
    k.at(
      0,
      0,
      4,
      () => {
        // Three tall windows between buttresses.
        for (const x of [-11.5, 0, 11.5]) {
          k.slab("stone", x, y + 3.4, 9.2, arch(5.6, 15.4, 1.1, 6), 1, {
            bevel: 0.2,
          });
          k.pane("glass", x, y + 3.4, 9, round(5.6, 15.4, 6), 0, 0.3);
        }
        for (const x of [-5.8, 5.8, -17.4, 17.4])
          k.taper("wall", x, y, 9.8, 3, 3.6, 2.4, 1.8, 21, 0.4);
      },
      s,
    );
  // The porch: three arches under a gilded gable, on the short side.
  k.at(
    27,
    0,
    4,
    () => {
      k.slab("wall", 0, y, 1.4, square(17, 17), 4, {
        holes: [-5.1, 0, 5.1].map((x) => shift(round(3.8, 11, 5), x, 0.8)),
      });
      k.box("dark", 0, y + 0.4, 0.4, 15.6, 12, 1, 0.1);
      k.gable("own", 0, y + 16.6, 1.4, 19, 5.6, 5.6, 0.5);
      k.slab("gold", 0, y + 18.6, 4.2, disc(1.7, 10), 0.8, { bevel: 0.2 });
    },
    90,
  );
  for (const x of [-28, 28])
    for (const z of [-6.4, 14.4]) {
      k.turn(
        "wall",
        x,
        TOP + 3,
        z,
        [
          [6, 0],
          [5.4, 5],
          [5.1, 37],
          [0, 37],
        ],
        8,
      );
      k.turn(
        "stone",
        x,
        y + 15,
        z,
        [
          [5.2, 0],
          [5.9, 0.6],
          [5.9, 1.6],
          [5.2, 2.2],
        ],
        8,
        { bevel: 0.2 },
      );
      k.around(1, () => {
        for (let i = 0; i < 8; i += 1)
          k.at(
            x,
            0,
            z,
            () => k.pane("glass", 0, y + 20, 5.2, round(2.6, 8.4, 4), 0, 0.12),
            i * 45,
          );
      });
      k.turn(
        "wall",
        x,
        y + 31.4,
        z,
        [
          [5.2, 0],
          [7, 1.6],
          [7, 4.4],
          [5.4, 4.4],
          [5.4, 3.4],
          [0, 3.4],
        ],
        8,
        { bevel: 0.3 },
      );
      for (let i = 0; i < 8; i++)
        k.at(
          x,
          0,
          z,
          () => k.taper("wall", 0, y + 35.4, 6, 2.8, 2, 1.4, 1.2, 3.4, 0.3),
          i * 45,
        );
      k.turn(
        "own",
        x,
        y + 34.6,
        z,
        [
          [5, 0],
          [3.6, 3.4],
          [0, 6.4],
        ],
        8,
        { bevel: 0.2 },
      );
      k.ball("gold", x, y + 41.8, z, 1.1, 8, 4);
    }
  for (const [x, z, r] of [
    [-14, 21, 2.6],
    [2, 22, 2.2],
    [15, 21, 2.8],
    [-38, 20, 2.4],
  ])
    k.bush(x, z, TOP + 0.6, r);
}

/** The striped church on its rock above the harbour, a golden statue on the tower. */
export function marseille(k: Kit) {
  base(k, "water");
  k.taper("sand", -1, TOP - 1, 4, 74, 35, 63, 27, 9, 1.6);
  k.taper("sand", 25, TOP - 1, 13, 22, 17, 13, 9, 6, 1.4);
  k.taper("sand", -30, TOP - 1, -5, 20, 18, 12, 10, 6.4, 1.4);
  k.taper("stone", -1, TOP + 7, 4, 60, 25, 58, 23, 6, 0.8);
  const y = TOP + 13;
  const striped = (
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    rows: number,
  ) => {
    const tall = h / rows;
    for (let i = 0; i < rows; i++)
      k.box(
        i % 2 ? "patina" : "wall",
        x,
        y + tall * i,
        z,
        i % 2 ? w - 0.5 : w,
        tall + 0.1,
        i % 2 ? d - 0.5 : d,
        i % 2 ? 0.1 : 0.35,
      );
  };
  striped(-7, 4, 36, 17, 15, 5);
  k.box("wall", -7, y + 14.6, 4, 38.4, 1.6, 19.4, 0.5);
  k.at(-7, 0, 4, () => k.gable("own", 0, y + 16, 0, 20, 6.6, 38.6, 0.7), 90);
  for (const s of [0, 180])
    for (const x of [-10, 0, 10])
      k.at(
        -7,
        0,
        4,
        () => k.pane("glass", x, y + 4, 8.5, round(4, 8.4, 5), 0, 0.2),
        s,
      );
  // The dome at the far end.
  k.turn(
    "wall",
    -16,
    y + 14,
    4,
    [
      [8.4, 0],
      [8.4, 8.4],
      [9.4, 8.6],
      [9.4, 10],
      [0, 10],
    ],
    12,
  );
  for (let i = 0; i < 8; i++)
    k.at(
      -16,
      0,
      4,
      () => k.pane("glass", 0, y + 16.8, 8.3, round(2.8, 4.8, 4), 0, 0.3),
      i * 45,
    );
  k.dome("own", -16, y + 24, 4, 8.8, 9.6, 14, 5);
  k.turn(
    "gold",
    -16,
    y + 33.2,
    4,
    [
      [1.6, 0],
      [1.1, 1.8],
      [0.5, 4.6],
      [0, 4.8],
    ],
    8,
    { bevel: 0.2 },
  );
  // The bell tower and its statue.
  striped(17, 4, 14.5, 14.5, 24, 7);
  k.box("wall", 17, y + 23.6, 4, 17, 1.8, 17, 0.5);
  for (let i = 0; i < 4; i++)
    k.at(
      17,
      0,
      4,
      () => {
        k.pane(
          i === 0 ? "dark" : "glass",
          0,
          y + (i === 0 ? 0.6 : 5),
          7.2,
          round(5, i === 0 ? 9 : 7, 5),
          0,
          0.25,
        );
        k.slab("wall", 0, y + 25, 5.4, square(12.6, 12.4), 1.8, {
          holes: [-2.9, 2.9].map((x) => shift(round(3.6, 9, 5), x, 1)),
          bevel: 0.3,
        });
      },
      i * 90,
    );
  k.box("dark", 17, y + 25, 4, 8, 11, 8, 0.2);
  k.box("wall", 17, y + 37, 4, 14.4, 1.6, 14.4, 0.5);
  k.turn(
    "wall",
    17,
    y + 38.4,
    4,
    [
      [5.4, 0],
      [4.6, 4],
      [3.4, 5.4],
      [3.4, 6.4],
      [0, 6.4],
    ],
    8,
  );
  k.turn(
    "gold",
    17,
    y + 44.6,
    4,
    [
      [2.4, 0],
      [2.7, 1.4],
      [2, 5],
      [2.3, 7.6],
      [1.1, 9.2],
      [0, 9.4],
    ],
    10,
    { bevel: 0.3 },
  );
  k.ball("gold", 17, y + 54.8, 4, 1.7, 9, 5);
  k.turn(
    "gold",
    17,
    y + 56,
    4,
    [
      [1.9, 0],
      [2.3, 1.1],
      [0, 1.1],
    ],
    8,
    { bevel: 0 },
  );
  // The way up and a little boat.
  for (let i = 0; i < 4; i++)
    k.box("stone", 33 - i * 1.7, TOP + i * 1.9, 4, 5, 2, 8, 0.4);
  boat(k, -28, TOP - 0.4, 19, 25, 0.9);
  k.bush(-33, 12, TOP + 4, 2.4);
  k.bush(8, 19, TOP + 4.6, 2.2);
}

/** A sailing boat, its bow toward +x. */
export function boat(
  k: Kit,
  x: number,
  y: number,
  z: number,
  turn = 0,
  size = 1,
) {
  k.at(
    x,
    y,
    z,
    () => {
      k.at(
        0,
        1.2,
        0,
        () =>
          k.slab(
            "wood",
            0,
            0,
            0,
            [
              [-7, -2.4],
              [3, -2.6],
              [7.6, 0],
              [3, 2.6],
              [-7, 2.4],
            ],
            2.8,
            { bevel: 0.6 },
          ),
        [-90, 0, 0],
      );
      k.rod("sand", [0.6, 2, 0], [0.6, 16.5, 0], 0.5, 6);
      k.slab(
        "own",
        0,
        3.6,
        0,
        [
          [0, 0],
          [0, 12.4],
          [-7.4, 0.6],
        ],
        0.8,
        { bevel: 0.2 },
      );
      k.slab(
        "wall",
        1.4,
        3.6,
        0,
        [
          [0, 0],
          [5.6, 0.4],
          [0, 10.6],
        ],
        0.8,
        { bevel: 0.2 },
      );
    },
    turn,
    size,
  );
}

/** Where the tower's legs pass: height, distance from the middle, half width. */
const LOW_LEGS: readonly P3[] = [
  [7, 12.4, 3],
  [9.4, 10.8, 2.75],
  [12.4, 9.2, 2.5],
  [16, 7.8, 2.3],
  [20.4, 6.7, 2.15],
];
const HIGH_LEGS: readonly P3[] = [
  [21, 5.9, 2],
  [25.4, 4.9, 1.8],
  [30.4, 4, 1.65],
  [36, 3.2, 1.5],
];
const NECK: readonly P3[] = [
  [36.4, 2.9, 1.4],
  [42, 2.1, 1.25],
  [48, 1.45, 1.15],
  [54, 1.05, 1.1],
];

/** The iron tower on its four splayed legs, between two clipped gardens. */
export function paris(k: Kit) {
  base(k, "own");
  const z = 4;
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as P2[]) {
    k.box("stone", sx * 12.4, TOP - 0.4, z + sz * 12.4, 8.6, 2.6, 8.6, 0.6);
    for (const legs of [LOW_LEGS, HIGH_LEGS, NECK])
      k.post(
        "iron",
        legs.map(([y, away, half]) => [sx * away, y, z + sz * away, half]),
      );
  }
  k.at(0, 0, z, () =>
    k.around(4, () => {
      // The arch between two feet leans with them.
      k.at(
        0,
        9,
        10.8,
        () => {
          const arc = (r: number, h: number): P2[] =>
            Array.from({ length: 11 }, (_, i): P2 => {
              const angle = (i / 10) * Math.PI;
              return [Math.cos(angle) * r, Math.sin(angle) * h];
            });
          k.slab(
            "iron",
            0,
            0,
            0,
            [...arc(9.4, 10.4), ...arc(7.8, 8.4).reverse()],
            1.6,
            { bevel: 0.3 },
          );
        },
        [-19, 0, 0],
      );
      // Crossed irons between the legs of the next two floors.
      for (const [low, high, r] of [
        [HIGH_LEGS[0], HIGH_LEGS[3], 0.62],
        [NECK[0], NECK[2], 0.5],
      ] as [P3, P3, number][])
        for (const s of [-1, 1])
          k.rod(
            "iron",
            [s * low[1], low[0], low[1]],
            [-s * high[1], high[0], high[1]],
            r,
            4,
          );
    }),
  );
  const deck = (y: number, w: number, tall: number) => {
    k.taper("own", 0, y, z, w - 1.6, w - 1.6, w, w, tall, 0.6);
    k.box("gold", 0, y + tall - 0.2, z, w - 1.4, 0.9, w - 1.4, 0.3);
    k.box("own", 0, y + tall + 0.4, z, w - 3, 0.6, w - 3, 0.2);
  };
  deck(18.8, 20, 3.2);
  deck(34.8, 12, 2.6);
  // The four legs close into one shaft under the cabin.
  k.post("iron", [
    [0, 50, z, 2.2],
    [0, 57, z, 1.8],
    [0, 64.6, z, 1.45],
  ]);
  k.taper("iron", 0, 63.6, z, 3, 3, 5.4, 5.4, 1.6, 0.3);
  k.box("wood", 0, 65, z, 4.6, 2.2, 4.6, 0.4);
  k.box("own", 0, 67, z, 6.4, 1.5, 6.4, 0.5);
  k.drum("iron", 0, 68.2, z, 1.1, 0.8, 8, 8, 0.1);
  k.ball("gold", 0, 77, z, 1.5, 10, 6);
  k.slab(
    "own",
    5.6,
    69.8,
    z,
    [
      [-5, 0.4],
      [-1.6, -0.4],
      [1.8, 0.5],
      [5, -0.2],
      [5, 5.4],
      [1.8, 6.1],
      [-1.6, 5.2],
      [-5, 6],
    ],
    1.3,
    { bevel: 0.4 },
  );
  // Lawns with clipped trees on both sides, a round basin between them.
  for (const s of [-1, 1]) {
    const x = s * 29.4;
    k.box("stone", x, TOP - 0.5, z, 20, 1.5, 29, 0.4);
    k.box("leaf", x, TOP + 0.4, z, 18, 1.5, 27, 0.5);
    for (const dx of [-4.8, 4.8])
      for (const dz of [-8.8, 8.8]) {
        k.drum("wood", x + dx, TOP + 1.6, z + dz, 0.8, 0.7, 2.4, 6, 0);
        k.ball("pine", x + dx, TOP + 5.6, z + dz, 3.7, 12, 7, 3.4);
      }
    k.turn(
      "stone",
      x,
      TOP + 1.4,
      z,
      [
        [4.6, 0],
        [4.6, 1.3],
        [3.7, 1.3],
        [3.7, 0.9],
        [0, 0.9],
      ],
      16,
      { bevel: 0.2 },
    );
    k.drum("water", x, TOP + 2, z, 3.7, 3.7, 0.5, 16, 0);
    k.ball("foam", x, TOP + 3, z, 1.1, 8, 5, 1.6);
  }
}
