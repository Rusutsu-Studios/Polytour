import { base, type Kit, type P2, type P3, square, TOP } from "../kit.ts";

/** The white keep on its curved stone foot, golden fish on the ridge. */
export function osaka(k: Kit) {
  base(k, "leaf");
  const y = TOP;
  k.box("water", 0, y - 0.6, 4, 80, 1.1, 36, 0.3);
  k.taper("leaf", 0, y - 0.8, 2, 74, 32, 70, 28, 3, 0.8);
  // The stone foot: two slopes, steeper above.
  k.taper("stone", 0, y + 1.6, 2, 52, 32, 45, 26.6, 5, 0.6);
  k.taper("stone", 0, y + 6.4, 2, 45, 26.6, 41, 23.6, 6, 0.6);
  for (const [x, z, t] of [
    [-14, 0, 0],
    [3, 0, 0],
    [15, 0, 0],
    [-6, 0, 180],
    [9, 0, 180],
  ])
    for (const [dx, h, w] of [
      [0, 3.4, 6],
      [4, 7.2, 5],
    ])
      k.at(
        0,
        0,
        2 + z,
        () =>
          k.at(
            x + dx,
            y + h,
            h < 5 ? 15 : 13.4,
            () => k.box("sand", 0, 0, 0, w, 2.4, 0.9, 0.3),
            [-24, 0, 0],
          ),
        t,
      );
  const storeys: readonly (readonly [
    w: number,
    d: number,
    from: number,
    h: number,
    eaves: number,
    rise: number,
  ])[] = [
    [39, 22, 12, 9.6, 3.4, 4],
    [30, 17, 24.4, 8.2, 3.2, 3.8],
    [23, 13.4, 35.4, 7.4, 3, 3.4],
  ];
  storeys.forEach(([w, d, from, h, out, rise], n) => {
    k.box("wall", 0, y + from, 2, w, h, d, 0.5);
    k.box("dark", 0, y + from + 0.4, 2, w + 0.5, 1.8, d + 0.5, 0.2);
    for (const [turn, across, deep] of [
      [0, w, d],
      [90, d, w],
      [180, w, d],
      [270, d, w],
    ]) {
      const count = Math.max(2, Math.round(across / 6));
      k.at(
        0,
        0,
        2,
        () => {
          for (let i = 0; i < count; i++)
            k.pane(
              "dark",
              (i - (count - 1) / 2) * (across / count),
              y + from + 3.4,
              deep / 2,
              square(2.9, h - 4.6),
              0,
              0.25,
            );
        },
        turn,
      );
    }
    const next = storeys[n + 1] ?? [17, 10.4];
    k.roof(
      "own",
      0,
      y + from + h - 0.4,
      2,
      w + out * 2,
      rise + 1,
      d + out * 2,
      {
        ridge: next[0] - 1,
        flat: next[1] - 1,
        lift: 2.6,
        hollow: 1.35,
        thick: 1.5,
        tiles: Math.round(w / 3.6),
      },
    );
    // White gables in the middle of the slopes.
    if (n < 2)
      for (const t of n ? [90, 270] : [0, 180])
        k.at(
          0,
          0,
          2,
          () => {
            const reach = (n ? w : d) / 2 + out - 1.6;
            const g = n ? 9 : 14;
            k.slab(
              "wall",
              0,
              y + from + h + 0.8,
              reach - 1.6,
              [
                [-g / 2, 0],
                [g / 2, 0],
                [0, g * 0.5],
              ],
              2,
              { bevel: 0.2 },
            );
            k.slab(
              "own",
              0,
              y + from + h + 0.2,
              reach - 3,
              [
                [-g / 2 - 1.8, 0],
                [0, g * 0.5 + 0.8],
                [g / 2 + 1.8, 0],
                [g / 2 + 1.8, 1.7],
                [0, g * 0.5 + 2.7],
                [-g / 2 - 1.8, 1.7],
              ],
              7,
              { bevel: 0.35 },
            );
            k.ball(
              "gold",
              0,
              y + from + h + 1.8 + g * 0.14,
              reach - 0.4,
              0.9,
              7,
              4,
            );
          },
          t,
        );
  });
  // The black and gold lookout at the top.
  k.box("dark", 0, y + 45.4, 2, 17, 7, 10.6, 0.4);
  k.box("gold", 0, y + 46.6, 2, 19.4, 0.9, 13, 0.25);
  for (const [turn, across, deep] of [
    [0, 17, 10.6],
    [90, 10.6, 17],
    [180, 17, 10.6],
    [270, 10.6, 17],
  ])
    k.at(
      0,
      0,
      2,
      () => {
        const count = across > 12 ? 3 : 2;
        for (let i = 0; i < count; i++)
          k.box(
            "gold",
            (i - (count - 1) / 2) * (across / count),
            y + 46.8,
            deep / 2,
            3,
            2.6,
            0.5,
            0.15,
          );
      },
      turn,
    );
  k.roof("own", 0, y + 52, 2, 25, 9.4, 18, {
    ridge: 16,
    flat: 0.8,
    lift: 3,
    hollow: 1.4,
    thick: 1.6,
    tiles: 8,
  });
  k.box("deep", 0, y + 60.8, 2, 17, 1.8, 2.2, 0.5);
  const fish: P2[] = [
    [0, 0],
    [3, 0],
    [4, 2.6],
    [3.4, 5.4],
    [5.4, 9],
    [2.6, 7.8],
    [1, 9.4],
    [1.2, 5.6],
    [0, 3],
  ];
  k.mirror(() =>
    k.at(5.4, y + 62, 2, () =>
      k.slab("gold", 0, 0, 0, fish, 2, { bevel: 0.45 }),
    ),
  );
  // The gate, the bridge and the cherry trees.
  k.box("stone", 27, y + 1.8, 14, 13, 3, 11, 0.5);
  k.box("wall", 27, y + 4.6, 14, 10.4, 6.4, 8, 0.4);
  k.pane("dark", 27, y + 4.8, 18, square(4.6, 5), 0, 0.25);
  k.pane("dark", 32.2, y + 4.8, 14, square(4, 5), 90, 0.25);
  k.roof("own", 27, y + 10.6, 14, 17, 5.6, 14.6, {
    ridge: 8,
    flat: 0.8,
    lift: 1.6,
    hollow: 1.35,
    tiles: 6,
  });
  k.blossom(-31, 13, y + 2, 1.05);
  k.blossom(-33.4, -7, y + 2, 0.95);
  k.blossom(34, -7, y + 2, 1);
  k.pine(27, -10, y + 2, 11);
  k.bush(-24, 17, y + 2, 2.2);
}

/** The lattice tower above cherry trees, a great gate on the gravel. */
export function tokyo(k: Kit) {
  base(k, "leaf");
  const y = TOP;
  k.box("sand", 21, y - 0.6, 4, 36, 1.4, 35, 0.3);
  k.box("stone", -14, y - 0.6, 3, 34, 2, 32, 0.5);
  const at = [-14, y + 1, 3] as const;
  const line: P3[] = [
    [0, 12.4, 2.9],
    [9, 9.2, 2.5],
    [19, 6.4, 2.2],
    [30, 4.4, 2],
    [41, 3, 1.8],
    [50, 1.9, 1.6],
  ];
  // White and the owner's colour take turns, all the way up.
  line.slice(1).forEach((top, i) => {
    k.legs(i % 2 ? "wall" : "own", ...at, [line[i], top]);
    k.braces(i % 2 ? "wall" : "own", ...at, line[i], top, i < 2 ? 0.75 : 0.6);
    if (i < 4)
      k.box(
        i % 2 ? "own" : "wall",
        at[0],
        at[1] + top[0] - 0.8,
        at[2],
        top[1] * 2 + top[2] * 2,
        1.7,
        top[1] * 2 + top[2] * 2,
        0.4,
      );
  });
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    k.box("stone", at[0] + sx * 12.4, y, at[2] + sz * 12.4, 8, 3, 8, 0.6);
  k.box("wall", at[0], y + 1, at[2], 14, 7, 14, 0.6);
  k.box("own", at[0], y + 7.6, at[2], 15.6, 1.6, 15.6, 0.5);
  for (const t of [0, 90, 180, 270])
    k.at(
      at[0],
      0,
      at[2],
      () => {
        for (const x of [-4, 0, 4])
          k.pane("glass", x, y + 2.4, 7, square(2.8, 4), 0, 0.2);
      },
      t,
    );
  // The two lookouts.
  k.box("own", at[0], at[1] + 28.4, at[2], 17, 2.4, 17, 0.7);
  k.box("glass", at[0], at[1] + 30.6, at[2], 15.4, 4.2, 15.4, 0.4);
  for (const t of [0, 90, 180, 270])
    k.at(
      at[0],
      0,
      at[2],
      () => {
        for (const x of [-4.4, 0, 4.4])
          k.box("wall", x, at[1] + 30.6, 7.7, 0.8, 4.2, 0.6, 0.1);
      },
      t,
    );
  k.box("wall", at[0], at[1] + 34.6, at[2], 17, 2, 17, 0.6);
  k.turn(
    "wall",
    at[0],
    at[1] + 49,
    at[2],
    [
      [3, 0],
      [5, 2],
      [0, 2],
    ],
    10,
    { bevel: 0.3 },
  );
  k.drum("glass", at[0], at[1] + 50.8, at[2], 4.4, 4.4, 2.8, 10, 0.2);
  k.turn(
    "own",
    at[0],
    at[1] + 53.4,
    at[2],
    [
      [5.4, 0],
      [4.8, 1.8],
      [1.6, 3.4],
      [0, 3.4],
    ],
    10,
    { bevel: 0.3 },
  );
  k.rod(
    "wall",
    [at[0], at[1] + 56, at[2]],
    [at[0], at[1] + 64, at[2]],
    1.5,
    8,
    1,
  );
  k.rod(
    "own",
    [at[0], at[1] + 63.6, at[2]],
    [at[0], at[1] + 72, at[2]],
    1,
    8,
    0.3,
  );
  // The gate, standing across the gravel.
  k.at(22, y, 11, () => {
    k.mirror(() => {
      k.box("stone", 9, 0, 0, 5.6, 2, 5.6, 0.5);
      k.rod("own", [9.6, 1.6, 0], [8.4, 23, 0], 1.75, 10, 1.55);
    });
    k.box("own", 0, 16.4, 0, 25, 2.6, 2.4, 0.4);
    k.box("own", 0, 19, 0, 2.2, 3.6, 1.6, 0.3);
    k.slab(
      "own",
      0,
      22.4,
      0,
      [
        [-15.4, 1.4],
        [-8, 0],
        [8, 0],
        [15.4, 1.4],
        [16, 4.2],
        [8, 2.8],
        [-8, 2.8],
        [-16, 4.2],
      ],
      3.8,
      { bevel: 0.5 },
    );
    k.slab(
      "dark",
      0,
      25.2,
      0,
      [
        [-16.4, 1.4],
        [-8, 0],
        [8, 0],
        [16.4, 1.4],
        [17, 3],
        [8, 1.7],
        [-8, 1.7],
        [-17, 3],
      ],
      5,
      { bevel: 0.4 },
    );
    k.box("gold", 0, 18.6, 1.4, 3, 4, 0.8, 0.2);
  });
  // A small shrine behind it.
  k.box("stone", 24, y, -7, 21, 2.4, 14, 0.5);
  k.box("wall", 24, y + 2.2, -7, 14, 8, 9, 0.4);
  for (const x of [-7, -2.4, 2.4, 7])
    k.box("wood", 24 + x, y + 2.2, -2.4, 1.3, 8, 1.3, 0.2);
  k.pane("dark", 24, y + 2.6, -2.5, square(3.6, 6), 0, 0.2);
  for (const z of [-2.4, 2.4])
    k.pane("glass", 31, y + 4, -7 + z, square(3, 4), 90, 0.2);
  k.roof("own", 24, y + 10, -7, 26, 8.4, 19, {
    ridge: 15,
    flat: 0.8,
    lift: 2.4,
    hollow: 1.45,
    tiles: 8,
  });
  k.box("deep", 24, y + 17.8, -7, 16, 1.5, 1.8, 0.4);
  k.blossom(-36, 17.4, y, 1.05);
  k.blossom(-35.6, -8, y, 1.1);
  k.blossom(5.4, 19.4, y, 0.9);
  k.blossom(38, 1, y, 0.95);
  k.drum("stone", 37.4, y, 19, 1.2, 1, 5, 8, 0.2);
  k.box("gold", 37.4, y + 4.8, 19, 2.8, 2.4, 2.8, 0.3);
  k.taper("own", 37.4, y + 7, 19, 5.2, 5.2, 0, 0, 2.4, 0.4);
}
