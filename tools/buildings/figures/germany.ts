import {
  arch,
  base,
  disc,
  type Kit,
  type P2,
  round,
  square,
  TOP,
} from "../kit.ts";

/** Brick warehouses on the canal under the copper clock of the harbour. */
export function hamburg(k: Kit) {
  base(k, "water");
  const y = TOP;
  k.box("stone", 0, y - 1, -1, 80, 4.4, 27, 0.7);
  // Warehouses: stepped gables, loading doors one above the other.
  const store = (x: number, w: number, h: number) => {
    k.box("brick", x, y + 3, -1.6, w, h, 22, 0.5);
    k.gable("own", x, y + 2.8 + h, -1.6, w + 1.4, w * 0.62, 21, 0.6);
    for (const s of [0, 180])
      k.at(
        x,
        0,
        -1.6,
        () => {
          const a = w / 2;
          k.slab(
            "brick",
            0,
            y + 3,
            10.6,
            [
              [-a, 0],
              [a, 0],
              [a, h + 1.6],
              [a * 0.66, h + 1.6],
              [a * 0.66, h + w * 0.28],
              [a * 0.34, h + w * 0.28],
              [a * 0.34, h + w * 0.68],
              [-a * 0.34, h + w * 0.68],
              [-a * 0.34, h + w * 0.28],
              [-a * 0.66, h + w * 0.28],
              [-a * 0.66, h + 1.6],
              [-a, h + 1.6],
            ],
            2.6,
            { bevel: 0.45 },
          );
          for (const [px, py] of [
            [a * 0.83, h + 1.6],
            [a * 0.5, h + w * 0.28],
            [0, h + w * 0.68],
            [-a * 0.5, h + w * 0.28],
            [-a * 0.83, h + 1.6],
          ])
            k.box(
              "sand",
              px,
              y + 2.8 + py,
              10.6,
              px === 0 ? a * 0.8 : a * 0.4,
              1.1,
              3.4,
              0.3,
            );
          for (let f = 0; f * 7.4 + 7 < h + 4; f++) {
            k.box("patina", 0, y + 3.6 + f * 7.4, 12, 4, 5.4, 0.6, 0.15);
            for (const d of [-1, 1]) {
              k.box(
                "wall",
                d * a * 0.62,
                y + 4.2 + f * 7.4,
                11.8,
                3.6,
                5,
                0.5,
                0.12,
              );
              k.pane(
                "glass",
                d * a * 0.62,
                y + 4.9 + f * 7.4,
                12.1,
                square(2.5, 3.6),
                0,
                0.12,
              );
            }
          }
          k.pane("dark", 0, y + 4 + h, 11.9, round(3.6, 4.6, 5), 0, 0.2);
          k.rod(
            "dark",
            [0, y + 4 + h + w * 0.42, 11.6],
            [0, y + 4 + h + w * 0.42, 16],
            0.6,
            5,
          );
        },
        s,
      );
  };
  store(-0.4, 17, 23);
  store(17.4, 17, 19);
  store(33, 13.4, 22);
  for (let f = 0; f < 3; f++)
    for (const z of [-7, -1.6, 3.8])
      k.pane("glass", 39.7, y + 5 + f * 7, z, square(3, 4), 90, 0.25);
  // The clock tower.
  const x = -26;
  k.box("sand", x, y + 2.6, 0, 22, 5, 22, 0.7);
  k.box("brick", x, y + 7, 0, 18.4, 32, 18.4, 0.7);
  for (const t of [0, 90, 180, 270])
    k.at(
      x,
      0,
      0,
      () => {
        for (const s of [-1, 1])
          k.box("sand", s * 8.2, y + 7, 8.2, 3.4, 32, 3.4, 0.5);
        k.pane(
          t % 180 ? "glass" : "dark",
          0,
          y + 7.4,
          9.2,
          round(6, 10, 6),
          0,
          0.3,
        );
        k.slab("sand", 0, y + 7.4, 9.5, arch(6, 10, 1.3, 7), 0.9, {
          bevel: 0.2,
        });
        for (const s of [-1, 1])
          k.pane("glass", s * 2.6, y + 21, 9.2, round(2.8, 7.6, 5), 0, 0.3);
        k.slab("wall", 0, y + 37.6 + 5.6, 9.3, disc(4.8, 16), 1.4, {
          bevel: 0.3,
        });
        k.slab("gold", 0, y + 37.6 + 5.6, 9.6, [...disc(5.8, 16)], 1.4, {
          holes: [disc(4.7, 16)],
          bevel: 0.3,
        });
        k.box("dark", 0, y + 43, 10, 0.8, 3.6, 0.4, 0.05);
        k.at(
          0,
          y + 43.2,
          10,
          () => k.box("dark", 0, -0.3, 0, 0.8, 2.6, 0.4, 0.05),
          [0, 0, -100],
        );
      },
      t,
    );
  k.box("sand", x, y + 38.4, 0, 21, 2, 21, 0.6);
  k.taper("patina", x, y + 36.8 + 1, 0, 19, 19, 17, 17, 13, 0.8);
  k.box("gold", x, y + 50.4, 0, 19, 1.4, 19, 0.4);
  k.turn(
    "patina",
    x,
    y + 51.6,
    0,
    [
      [8.4, 0],
      [7.8, 3],
      [5.4, 6.6],
      [4.2, 7.6],
      [0, 7.6],
    ],
    12,
    { bevel: 0.2 },
  );
  for (let i = 0; i < 6; i++)
    k.at(
      x,
      0,
      0,
      () => k.drum("wall", 0, y + 59, 3.4, 0.8, 0.8, 5, 6, 0.1),
      i * 60,
    );
  k.turn(
    "patina",
    x,
    y + 63.6,
    0,
    [
      [4.8, 0],
      [4.4, 1.2],
      [2.6, 3.8],
      [0, 5],
    ],
    12,
    { bevel: 0.2 },
  );
  k.rod("gold", [x, y + 68, 0], [x, y + 72.6, 0], 0.55, 6, 0.2);
  // A harbour tug.
  k.at(14, y - 0.8, 18.4, () => {
    k.at(
      0,
      2,
      0,
      () =>
        k.slab(
          "own",
          0,
          0,
          0,
          [
            [-9.4, -3],
            [5, -3.4],
            [11, 0],
            [5, 3.4],
            [-9.4, 3],
          ],
          3.8,
          { bevel: 0.8 },
        ),
      [-90, 0, 0],
    );
    k.box("wall", -0.6, 3.6, 0, 8.4, 4, 4.6, 0.5);
    k.box("wall", 1, 7.4, 0, 4.4, 3, 4, 0.4);
    k.pane("glass", 1, 8.2, 2, square(3, 1.6), 0, 0.15);
    k.pane("glass", 3.2, 8.2, 0, square(3, 1.6), 90, 0.15);
    k.drum("own", -3.4, 7.4, 0, 1.4, 1.3, 4.6, 9, 0.2);
    k.drum("dark", -3.4, 12, 0, 1.4, 1.4, 1, 9, 0.2);
  });
}

/** The city gate: twelve great columns under a chariot of four horses. */
export function berlin(k: Kit) {
  base(k, "stone");
  const y = TOP;
  k.box("sand", 0, y - 0.4, 4, 58, 2, 25, 0.5);
  const xs = [-25, -15.4, -5.8, 5.8, 15.4, 25];
  for (const x of xs) {
    k.box("sand", x, y + 1.4, 4, 3.2, 24, 15, 0.4);
    for (const z of [-5, 13]) {
      k.box("sand", x, y + 1.4, z, 5.6, 1.8, 5.6, 0.4);
      k.drum("wall", x, y + 3, z, 2.3, 2, 20.4, 12, 0.3);
      k.turn(
        "sand",
        x,
        y + 22.8,
        z,
        [
          [2.1, 0],
          [3, 1.4],
          [3, 2.4],
          [0, 2.4],
        ],
        12,
        { bevel: 0.2 },
      );
    }
  }
  // Banners of the owner in the passages.
  for (const x of [-20.2, -10.6, 10.6, 20.2])
    k.slab(
      "own",
      x,
      y + 9.4,
      12.6,
      [
        [-2.6, 2.6],
        [0, 0],
        [2.6, 2.6],
        [2.6, 14.6],
        [-2.6, 14.6],
      ],
      0.9,
      { bevel: 0.2 },
    );
  k.box("sand", 0, y + 25, 4, 59, 3.6, 25.6, 0.6);
  k.box("wall", 0, y + 28.4, 4, 57, 4.4, 23.6, 0.5);
  for (let i = -5; i <= 5; i++)
    for (const s of [0, 180])
      k.at(
        0,
        0,
        4,
        () => k.box("sand", i * 5, y + 28.8, 11.8, 1.9, 3.6, 0.9, 0.2),
        s,
      );
  k.box("own", 0, y + 32.6, 4, 61, 2.4, 27.6, 0.8);
  k.box("sand", 0, y + 34.8, 4, 40, 4.6, 19, 0.6);
  k.box("own", 0, y + 39.2, 4, 42, 1.8, 21, 0.6);
  k.box("sand", 0, y + 40.8, 4, 25, 3, 16, 0.6);
  // Four horses side by side, then the driver with wings and staff.
  const horse: P2[] = [
    [-4.6, 0],
    [-3.4, 0],
    [-2.6, 3.8],
    [1.8, 3.6],
    [3.2, 0.8],
    [4.6, 1.6],
    [3.8, 5],
    [4.4, 8.2],
    [6.4, 7.4],
    [7, 8.8],
    [4.6, 12.2],
    [3, 11.6],
    [1.4, 8.2],
    [-3.4, 8],
    [-5.4, 5],
  ];
  for (const x of [-7.8, -2.6, 2.6, 7.8])
    k.at(
      x,
      y + 43.6,
      7.6,
      () => k.slab("patina", 0, 0, 0, horse, 3, { bevel: 0.7 }),
      -90,
    );
  k.turn(
    "patina",
    0,
    y + 43.6,
    -1,
    [
      [4.6, 0],
      [4.2, 5],
      [0, 5],
    ],
    10,
    { bevel: 0.4 },
  );
  k.turn(
    "patina",
    0,
    y + 48.4,
    -1,
    [
      [2.6, 0],
      [1.7, 5],
      [2.1, 8.4],
      [0.9, 10],
      [0, 10],
    ],
    9,
    { bevel: 0.3 },
  );
  k.ball("patina", 0, y + 59.8, -1, 1.7, 8, 5);
  k.mirror(() =>
    k.at(
      1,
      y + 51.6,
      -2.6,
      () =>
        k.slab(
          "patina",
          0,
          0,
          0,
          [
            [0, 0],
            [3.4, 0.6],
            [7.4, 6.4],
            [7.8, 11.6],
            [4.6, 9.4],
            [1.4, 6.4],
          ],
          1.4,
          { bevel: 0.35 },
        ),
      -20,
    ),
  );
  k.rod("gold", [3.6, y + 48, 0.6], [3.6, y + 66, 0.6], 0.55, 6);
  k.slab("gold", 3.6, y + 66.6, 0.6, disc(2.4, 12), 0.9, {
    holes: [disc(1.3, 10)],
    bevel: 0.2,
  });
  // The two guard houses.
  k.mirror(() => {
    k.box("sand", 35, y - 0.4, 6, 13.6, 1.8, 22, 0.4);
    k.box("wall", 36, y + 1, 5, 9.6, 14.4, 17, 0.5);
    for (const z of [-1.4, 4, 9.4, 14.8])
      k.drum("wall", 40.4, y + 1, z, 1.2, 1.1, 14, 8, 0.2);
    for (const x of [31.4, 36])
      k.drum("wall", x, y + 1, 15.4, 1.2, 1.1, 14, 8, 0.2);
    k.box("sand", 35.6, y + 14.8, 6, 13, 2, 21, 0.4);
    k.at(35.6, 0, 6, () => k.gable("own", 0, y + 16.6, 0, 14, 6, 22, 0.6));
    k.pane("dark", 36, y + 1.4, 13.5, round(4, 9, 5), 0, 0.2);
    k.pane("dark", 40.8, y + 1.4, 6.6, round(3.6, 9, 5), 90, 0.2);
  });
}
