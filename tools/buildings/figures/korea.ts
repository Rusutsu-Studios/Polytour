import { base, type Kit, round, square, TOP } from "../kit.ts";

/** The tower on its green hill by the sea, a painted pavilion below. */
export function busan(k: Kit) {
  base(k, "water");
  const y = TOP;
  k.taper("sand", 0, y - 1, 2, 76, 31, 70, 26, 4, 1.2);
  k.taper("leaf", -16, y + 2, 1, 42, 27, 24, 13, 8, 2);
  k.box("stone", -16, y + 9.6, 1, 17, 1.8, 12, 0.5);
  const x = -16;
  k.turn(
    "wall",
    x,
    y + 11,
    1,
    [
      [6, 0],
      [4.4, 3],
      [3.2, 8],
      [2.9, 41],
      [0, 41],
    ],
    12,
    { bevel: 0.4 },
  );
  for (const t of [45, 135, 225, 315])
    k.at(x, 0, 1, () => k.box("stone", 0, y + 12, 3.2, 1.3, 38, 1.6, 0.3), t);
  // The lookout: a flared crown of glass between two rings.
  k.turn(
    "wall",
    x,
    y + 48,
    1,
    [
      [3, 0],
      [7.4, 4.4],
      [7.4, 5.8],
      [0, 5.8],
    ],
    12,
    { bevel: 0.3 },
  );
  k.turn(
    "glass",
    x,
    y + 53.4,
    1,
    [
      [6.8, 0],
      [8.4, 5.4],
      [0, 5.4],
    ],
    12,
    { bevel: 0.1 },
  );
  for (let i = 0; i < 12; i++)
    k.at(
      x,
      0,
      1,
      () => k.rod("wall", [0, y + 53.4, 6.9], [0, y + 59, 8.6], 0.4, 4),
      i * 30,
    );
  k.turn(
    "own",
    x,
    y + 58.6,
    1,
    [
      [9.6, 0],
      [9.6, 1.6],
      [6.6, 4.2],
      [3, 6],
      [0, 6],
    ],
    12,
    { bevel: 0.4 },
  );
  k.turn(
    "wall",
    x,
    y + 64.4,
    1,
    [
      [2.6, 0],
      [2.2, 3],
      [0, 3],
    ],
    10,
    { bevel: 0.2 },
  );
  k.rod("gold", [x, y + 67, 1], [x, y + 73, 1], 0.7, 7, 0.25);
  // The octagonal pavilion.
  k.at(20, 0, 5, () => {
    k.turn(
      "stone",
      0,
      y + 1,
      0,
      [
        [16, 0],
        [16, 4],
        [14.8, 4],
        [14.8, 6.4],
        [0, 6.4],
      ],
      8,
    );
    for (let i = 0; i < 8; i++) {
      k.around(
        1,
        () => {
          k.drum("patina", 0, y + 7, 12.2, 1.25, 1.15, 13, 8, 0.2);
          k.box("bloom", 0, y + 18.4, 12, 3.4, 1.8, 1.6, 0.3);
        },
        i * 45 + 22.5,
      );
      k.around(
        1,
        () => {
          k.box("patina", 0, y + 18.2, 11.2, 9.6, 2.2, 1.2, 0.3);
          k.box("own", 0, y + 9.4, 11.2, 8, 0.9, 0.7, 0.15);
        },
        i * 45,
      );
    }
    k.drum("wall", 0, y + 7, 0, 5.4, 5.4, 12, 8, 0.3);
    for (const t of [0, 90, 180, 270])
      k.around(
        1,
        () => k.pane("glass", 0, y + 8.4, 5.4, square(3.2, 7), 0, 0.2),
        t,
      );
    octagon(k, y + 20, 17.6, 9.6, 5.4);
    k.turn(
      "wall",
      0,
      y + 28.6,
      0,
      [
        [5.8, 0],
        [5.8, 4],
        [0, 4],
      ],
      8,
      { bevel: 0.2 },
    );
    octagon(k, y + 32, 9.4, 7.4, 0);
    k.turn(
      "gold",
      0,
      y + 38.8,
      0,
      [
        [1.6, 0],
        [2.2, 1.4],
        [1.4, 2.8],
        [1.7, 4],
        [0, 6.6],
      ],
      8,
      { bevel: 0.2 },
    );
  });
  for (const [px, pz, h] of [
    [-33, -5, 14],
    [-32, 9, 13],
    [-2, -8, 13],
    [-26, 13.6, 10],
    [36, -9, 14],
    [2, 15, 9],
  ])
    k.pine(px, pz, y + 2.6, h);
  k.turn(
    "stone",
    -37,
    y - 1,
    21,
    [
      [2.4, 0],
      [1.8, 2.6],
      [0, 3.2],
    ],
    7,
    { bevel: 0.3 },
  );
  k.turn(
    "stone",
    37,
    y - 1,
    21.6,
    [
      [2, 0],
      [1.5, 2.2],
      [0, 2.6],
    ],
    7,
    { bevel: 0.3 },
  );
}

/** A roof with eight hollow sides whose corners turn up. */
function octagon(k: Kit, y: number, r: number, h: number, top: number) {
  k.turn(
    "own",
    0,
    y,
    0,
    [
      [r * 0.94, -0.4],
      [r, 0],
      [r, 1.2],
      [r * 0.72, h * 0.26],
      [r * 0.46, h * 0.58],
      [Math.max(top, 0.9), h],
      [0, h],
    ],
    8,
    { bevel: 0.2 },
  );
  for (let i = 0; i < 8; i++)
    k.around(
      1,
      () => {
        const c = r / Math.cos(Math.PI / 8);
        k.rod(
          "deep",
          [0, y + h * 0.94, Math.max(top, 0.9)],
          [0, y + h * 0.36, c * 0.64],
          0.7,
          5,
        );
        k.rod(
          "deep",
          [0, y + h * 0.36, c * 0.64],
          [0, y + 2.4, c * 1.04],
          0.7,
          5,
          0.9,
        );
      },
      i * 45 + 22.5,
    );
}

/** The great gate: a stone arch under two sweeping roofs. */
export function seoul(k: Kit) {
  base(k, "stone");
  const y = TOP;
  k.taper("stone", 0, y - 0.6, 3, 66, 30, 62, 27, 19, 0.8);
  for (const h of [6, 12])
    k.box("sand", 0, y + h, 3, 65.4 - h * 0.18, 0.7, 29.4 - h * 0.14, 0.2);
  for (const s of [0, 180])
    k.at(
      0,
      0,
      3,
      () => {
        k.slab("dark", 0, y, 14.8, round(13, 14, 8), 0.8, { bevel: 0.1 });
        k.slab("wall", 0, y, 15, [...round(17.4, 16.4, 9)], 1, {
          holes: [],
          bevel: 0.3,
        });
        k.slab("dark", 0, y, 15.4, round(12.4, 13.6, 9), 1, { bevel: 0.15 });
        k.mirror(() =>
          k.at(
            6.6,
            0,
            15.6,
            () => k.slab("own", 2.6, y, 0, square(5.4, 11), 1, { bevel: 0.25 }),
            -52,
          ),
        );
      },
      s,
    );
  // Parapet with small openings.
  for (const s of [-1, 1]) {
    k.box("wall", 0, y + 18, 3 + s * 12.8, 63, 3.6, 2, 0.4);
    for (let x = -27; x <= 27; x += 6)
      k.pane(
        "dark",
        x,
        y + 19,
        3 + s * 13.8,
        square(2, 1.5),
        s > 0 ? 0 : 180,
        0.15,
      );
    k.box("wall", s * 30.4, y + 18, 3, 2, 3.6, 27, 0.4);
  }
  const floor = (
    from: number,
    w: number,
    d: number,
    h: number,
    posts: number,
  ) => {
    k.box("own", 0, from, 3, w - 3, h, d - 3, 0.3);
    for (const [turn, across, deep, n] of [
      [0, w, d, posts],
      [180, w, d, posts],
      [90, d, w, 2],
      [270, d, w, 2],
    ])
      k.at(
        0,
        0,
        3,
        () => {
          for (let i = 0; i <= n; i++)
            k.drum(
              "brick",
              -across / 2 + 0.6 + ((across - 1.2) / n) * i,
              from,
              deep / 2 - 0.8,
              1.05,
              1,
              h,
              7,
              0.1,
            );
          for (let i = 0; i < n; i++)
            k.pane(
              "glass",
              -across / 2 + 0.6 + ((across - 1.2) / n) * (i + 0.5),
              from + 1.2,
              deep / 2 - 1.5,
              square((across / n) * 0.58, h - 3),
              0,
              0.2,
            );
          k.box(
            "patina",
            0,
            from + h - 1.4,
            deep / 2 - 0.3,
            across + 1.4,
            2.4,
            2.6,
            0.4,
          );
          for (let i = 0; i <= n * 2; i++)
            k.box(
              "gold",
              -across / 2 + (across / (n * 2)) * i,
              from + h - 1,
              deep / 2 + 1,
              1,
              1.4,
              0.8,
              0.15,
            );
        },
        turn,
      );
  };
  floor(y + 18, 52, 20, 12.6, 6);
  k.roof("own", 0, y + 31.2, 3, 66, 8.6, 32, {
    ridge: 40,
    flat: 10,
    lift: 3.6,
    hollow: 1.4,
    thick: 1.8,
    hips: "wall",
    tiles: 15,
  });
  floor(y + 37.4, 38, 13, 9.6, 5);
  k.roof("own", 0, y + 47, 3, 53, 11, 26, {
    ridge: 34,
    flat: 0.8,
    lift: 3.6,
    hollow: 1.4,
    thick: 1.8,
    hips: "wall",
    tiles: 12,
  });
  k.box("wall", 0, y + 57.4, 3, 35, 2.4, 2.4, 0.6);
  k.mirror(() => {
    k.taper("wall", 17.6, y + 57.8, 3, 3.4, 2.8, 1.6, 1.8, 5, 0.5);
    // Lanterns by the steps.
    k.box("stone", 37, y, 18, 5, 2, 5, 0.4);
    k.drum("stone", 37, y + 1.8, 18, 1, 0.9, 5, 8, 0.2);
    k.box("gold", 37, y + 6.6, 18, 3.4, 3, 3.4, 0.3);
    k.taper("own", 37, y + 9.4, 18, 6, 6, 0, 0, 2.8, 0.4);
    k.pine(37, -8, y, 15);
  });
  // The name board, without a name.
  k.box("dark", 0, y + 40, 10.4, 8, 5, 0.8, 0.2);
  k.box("gold", 0, y + 41.4, 10.8, 5.6, 0.8, 0.4, 0.1);
  k.box("gold", 0, y + 43, 10.8, 5.6, 0.8, 0.4, 0.1);
}
