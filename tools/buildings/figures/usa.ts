import {
  arch,
  base,
  disc,
  type Kit,
  type P3,
  round,
  square,
  TOP,
} from "../kit.ts";

/** The tower of nine tubes behind an elevated railway. */
export function chicago(k: Kit) {
  base(k, "road");
  const y = TOP;
  k.box("stone", 0, y - 0.6, -2, 78, 1.6, 24, 0.4);
  const [cx, cz, side] = [-6, -2, 8.4];
  k.box("night", cx, y, cz, 31, 9, 27, 0.7);
  k.box("own", cx, y + 8.8, cz, 32.4, 2, 28.4, 0.5);
  const tubes = [
    [40, 52, 40],
    [66, 66, 52],
    [40, 52, 30],
  ];
  tubes.forEach((row, i) => {
    row.forEach((h, j) => {
      const [x, z] = [cx + (j - 1) * side, cz + (i - 1) * side];
      k.box("night", x, y + 8, z, side - 0.1, h - 8, side - 0.1, 0.5);
      k.box("own", x, y + h - 0.2, z, side + 0.6, 1.8, side + 0.6, 0.5);
      for (const [turn, dx, dz] of [
        [0, 0, 1],
        [90, 1, 0],
        [180, 0, -1],
        [-90, -1, 0],
      ]) {
        const beside = tubes[i + dz]?.[j + dx] ?? 0;
        const foot = Math.max(12, beside + 2.6);
        if (h - foot < 5) continue;
        for (const s of [-1, 1])
          k.at(
            x,
            0,
            z,
            () =>
              k.pane(
                "glass",
                s * 1.95,
                y + foot,
                side / 2 - 0.05,
                square(2.5, h - foot - 1.6),
                0,
                0.25,
              ),
            turn,
          );
        // Dark belts of plant floors.
        for (const belt of [27, 47])
          if (belt > foot + 1 && belt < h - 3)
            k.at(
              x,
              0,
              z,
              () =>
                k.box("own", 0, y + belt, side / 2, side + 0.4, 2, 0.8, 0.2),
              turn,
            );
      }
    });
  });
  for (const x of [cx - side, cx]) {
    k.box("wall", x, y + 67.4, cz, 3, 2, 3, 0.4);
    k.rod("wall", [x, y + 69, cz], [x, y + 73.6, cz], 0.8, 7, 0.4);
  }
  // Lower neighbours in brick, one with a water tank.
  k.box("brick", 26, y, -6, 18, 26, 15, 0.6);
  k.box("sand", 26, y + 25.6, -6, 19.4, 1.8, 16.4, 0.5);
  for (const f of [3, 10, 17]) {
    for (const x of [-5, 0, 5])
      for (const s of [0, 180])
        k.at(
          26,
          0,
          -6,
          () => k.pane("glass", x, y + f, 7.5, square(3.2, 4.6), 0, 0.25),
          s,
        );
    for (const z of [-4, 0, 4])
      k.pane("glass", 35, y + f, -6 + z, square(2.8, 4.6), 90, 0.25);
  }
  tank(k, 23, y + 27.2, -6);
  k.box("brick", -32, y, -4, 17, 19, 18, 0.6);
  k.box("own", -32, y + 18.8, -4, 18.4, 2, 19.4, 0.6);
  for (const f of [3, 10.4]) {
    for (const x of [-4.6, 0, 4.6])
      for (const s of [0, 180])
        k.at(
          -32,
          0,
          -4,
          () => k.pane("glass", x, y + f, 9, square(3, 5), 0, 0.25),
          s,
        );
    for (const z of [-5, 0, 5])
      k.pane("glass", -40.5, y + f, -4 + z, square(3, 5), -90, 0.25);
  }
  // The railway on its posts.
  for (const x of [-36, -22, -8, 6, 20, 34]) {
    for (const z of [14.4, 21.4])
      k.box("steel", x, y - 0.4, z, 1.8, 10.6, 1.8, 0.3);
    k.box("steel", x, y + 9, 18, 2.6, 1.8, 10, 0.3);
  }
  k.box("steel", 0, y + 10.6, 18, 82, 1.7, 9.6, 0.4);
  for (const x of [-22.5, 0, 22.5]) {
    k.box("own", x, y + 12.6, 18, 21.6, 3, 6.6, 0.6);
    k.box("wall", x, y + 15.4, 18, 21.6, 3.4, 6.6, 0.5);
    k.box("steel", x, y + 18.6, 18, 20.6, 1.1, 5.8, 0.4);
    for (const i of [-3, -2, -1, 0, 1, 2, 3])
      for (const s of [0, 180])
        k.at(
          x,
          0,
          18,
          () =>
            k.pane("glass", i * 2.9, y + 15.8, 3.3, square(2.1, 2.3), 0, 0.15),
          s,
        );
  }
  k.pane("glass", 33.3, y + 15.4, 18, square(4.6, 2.8), 90, 0.15);
}

/** A wooden water tank on its legs, as they stand on the roofs. */
function tank(k: Kit, x: number, y: number, z: number) {
  k.legs("wood", x, y, z, [
    [0, 2.5, 0.4],
    [4, 2.2, 0.4],
  ] as P3[]);
  k.drum("wood", x, y + 3.6, z, 3.7, 3.5, 6.4, 12, 0.3);
  k.turn(
    "steel",
    x,
    y + 5.4,
    z,
    [
      [3.65, 0],
      [3.95, 0.2],
      [3.95, 0.8],
      [3.65, 1],
    ],
    12,
    { bevel: 0.1 },
  );
  k.turn(
    "own",
    x,
    y + 9.8,
    z,
    [
      [4.3, 0],
      [0, 3.6],
    ],
    12,
    { bevel: 0.2 },
  );
}

/** The observatory on its hill, three domes among the palms. */
export function losAngeles(k: Kit) {
  base(k, "leaf");
  const y = TOP;
  k.taper("leaf", 0, y - 1, 1, 80, 32, 72, 25, 7, 2);
  k.box("stone", 0, y + 5, 1, 70, 2.2, 23, 0.6);
  const h = y + 7;
  k.box("wall", 0, h, 0, 40, 13, 15, 0.7);
  k.box("sand", 0, h + 12.6, 0, 42, 1.8, 17, 0.5);
  k.box("wall", 0, h, 3, 17, 18, 17, 0.7);
  k.box("sand", 0, h + 17.6, 3, 18.6, 1.8, 18.6, 0.5);
  // The great dome over the entrance.
  k.turn(
    "wall",
    0,
    h + 19,
    1,
    [
      [11, 0],
      [11, 6],
      [11.9, 6.2],
      [11.9, 7.8],
      [0, 7.8],
    ],
    18,
  );
  for (let i = 0; i < 9; i++)
    k.at(
      0,
      0,
      1,
      () => k.pane("glass", 0, h + 20.4, 10.9, square(2.4, 3.6), 0, 0.25),
      i * 40,
    );
  k.dome("own", 0, h + 26.6, 1, 11.2, 12, 18, 6);
  k.turn(
    "gold",
    0,
    h + 38.2,
    1,
    [
      [2.2, 0],
      [1.6, 1.6],
      [0.6, 4],
      [0, 6.4],
    ],
    10,
    { bevel: 0.2 },
  );
  k.slab("dark", 0, h, 11.4, round(6.4, 11, 7), 0.6, { bevel: 0.1 });
  k.slab("gold", 0, h, 11.6, arch(6.4, 11, 1.2, 8), 1, { bevel: 0.25 });
  k.mirror(() => {
    k.pane("glass", 5.9, h + 3, 11.5, square(2.2, 11), 0, 0.2);
    for (const x of [12, 17])
      for (const s of [0, 180])
        k.at(
          0,
          0,
          0,
          () => k.pane("glass", x, h + 2.4, 7.5, square(2.8, 8), 0, 0.25),
          s,
        );
    // The telescopes at both ends, each with its slit open.
    k.turn(
      "wall",
      28,
      h,
      0,
      [
        [8, 0],
        [8, 13],
        [8.9, 13.2],
        [8.9, 14.8],
        [0, 14.8],
      ],
      16,
    );
    k.dome("own", 28, h + 14.6, 0, 8.4, 9, 16, 5);
    for (let i = 0; i < 4; i++)
      k.at(
        28,
        0,
        0,
        () => k.pane("glass", 0, h + 2.6, 7.9, square(2.6, 7.6), 0, 0.3),
        -22 + i * 62,
      );
    const slit: P3[] = [];
    for (let i = 0; i <= 4; i++) {
      const a = 0.35 + (i / 4) * 1.2;
      slit.push([28, h + 14.6 + Math.sin(a) * 9.1, Math.cos(a) * 8.5]);
    }
    slit.slice(1).forEach((p, i) => {
      k.rod("dark", slit[i], p, 1.5, 4);
    });
    // The tube looks out over the city.
  });
  for (const s of [0, 180])
    k.at(
      0,
      0,
      0,
      () => k.pane("glass", 0, h + 5, s ? 7.6 : 7.5, square(8, 7), 0, 0.2),
      s,
    );
  // Steps, path and palms.
  for (let i = 0; i < 4; i++)
    k.box("stone", 0, y + i * 1.7, 20.4 - i * 2, 11, 2, 4, 0.4);
  k.palm(-36, 14, y + 2, 33, 1);
  k.palm(35, 15.4, y + 1.6, 26, 0.95);
  k.palm(-17, 18, y + 1.4, 17, 0.75);
  k.palm(17.4, 18.6, y + 1.2, 14, 0.7);
  k.palm(36.6, -8, y + 2, 28, 0.85);
  for (const [x, z] of [
    [-27, 17],
    [27, 17],
    [10, 19.4],
    [-9.4, 19.6],
  ])
    k.bush(x, z, y + 1.6, 2.4);
}

/** The great stepped tower under a silver crown, cabs in the street below. */
export function newYork(k: Kit) {
  base(k, "road");
  const y = TOP;
  k.box("stone", 0, y - 0.6, 0, 78, 1.6, 27, 0.4);
  const tiers: readonly (readonly [
    w: number,
    d: number,
    from: number,
    h: number,
  ])[] = [
    [36, 25, 0, 14],
    [28, 21, 13.6, 12],
    [21, 17.6, 25.2, 25],
    [16, 14, 49.8, 6],
  ];
  tiers.forEach(([w, d, from, h], n) => {
    k.box("sand", 0, y + from, 0, w, h, d, 0.7);
    k.box("own", 0, y + from + h - 0.6, 0, w + 1.4, 2, d + 1.4, 0.5);
    for (const [turn, across, deep] of [
      [0, w, d],
      [90, d, w],
      [180, w, d],
      [270, d, w],
    ]) {
      const count = Math.max(2, Math.round(across / 4.6));
      const gap = across / count;
      k.at(
        0,
        0,
        0,
        () => {
          for (let i = 0; i < count; i++) {
            if (n === 0 && turn === 0 && Math.abs(i - (count - 1) / 2) < 1)
              continue;
            k.pane(
              "glass",
              (i - (count - 1) / 2) * gap,
              y + from + 2.4,
              deep / 2,
              square(gap * 0.52, h - 4.4),
              0,
              0.25,
            );
          }
          for (let i = 0; i <= count; i++)
            k.box(
              "wall",
              (i - count / 2) * gap * 0.97,
              y + from + 0.4,
              deep / 2,
              1.1,
              h - 1.4,
              1.1,
              0.2,
            );
        },
        turn,
      );
    }
  });
  // The door.
  k.slab("dark", 0, y, 12.7, square(6.4, 9.4), 0.6, { bevel: 0.1 });
  k.slab(
    "gold",
    0,
    y,
    12.9,
    [
      [-4.4, 0],
      [-3.2, 0],
      [-3.2, 9.2],
      [3.2, 9.2],
      [3.2, 0],
      [4.4, 0],
      [4.4, 10.6],
      [-4.4, 10.6],
    ],
    1.1,
    { bevel: 0.25 },
  );
  // The crown: arches within arches on all four sides, then the needle.
  k.taper("steel", 0, y + 57, 0, 13.4, 12.4, 4.6, 4.6, 10.4, 0.5);
  for (const t of [0, 90, 180, 270])
    k.at(
      0,
      0,
      0,
      () => {
        for (const [w, h, z] of [
          [11.6, 9.4, 6.4],
          [8, 8.4, 5.2 + 1.9],
          [4.6, 6.4, 7.9],
        ] as const) {
          k.slab("steel", 0, y + 56.8, z - 1, round(w, h, 8), 1.6, {
            bevel: 0.35,
          });
          k.slab(
            "glass",
            0,
            y + 56.9,
            z - 0.7,
            round(w * 0.72, h * 0.8, 7),
            1.4,
            { bevel: 0.1 },
          );
        }
      },
      t,
    );
  k.turn(
    "steel",
    0,
    y + 67,
    0,
    [
      [2.5, 0],
      [1.3, 3.4],
      [0.4, 6.6],
      [0, 6.8],
    ],
    8,
    { bevel: 0.2 },
  );
  // Brownstones on both sides, water tanks on top.
  k.mirror(() => {
    k.box("brick", 29.4, y, -3, 18, 21, 19, 0.6);
    k.box("sand", 29.4, y + 20.4, -3, 19.6, 2, 20.6, 0.5);
    for (const f of [2.6, 8.6, 14.6]) {
      for (const x of [-5.4, 0, 5.4])
        for (const s of [0, 180]) {
          if (f < 3 && x === 0 && s === 0) continue;
          k.at(
            29.4,
            0,
            -3,
            () => {
              k.box("sand", x, y + f - 0.9, 9.5, 4.2, 0.9, 1, 0.2);
              k.pane("glass", x, y + f, 9.5, square(3, 4), 0, 0.25);
            },
            s,
          );
        }
      for (const z of [-6, 0, 6])
        k.pane("glass", 38.4, y + f, -3 + z, square(3, 4), 90, 0.25);
    }
    k.pane("dark", 29.4, y + 0.6, 6.5, square(3.4, 6.4), 0, 0.25);
    k.box("own", 29.4, y + 7, 8, 6, 0.9, 3.2, 0.3);
    for (let i = 0; i < 2; i++)
      k.box("stone", 29.4, y + i, 8.6 - i * 1.2, 5, 1.2, 2.6, 0.25);
  });
  tank(k, 32, y + 22.2, -5);
  k.box("own", -29.4, y + 22, -3, 10, 3, 9, 0.6);
  // Cabs and lane marks.
  for (let x = -36; x <= 36; x += 9)
    k.box("wall", x, y - 0.3, 18.8, 4, 0.5, 0.8, 0.05);
  for (const [x, z, t] of [
    [-20, 16.2, 0],
    [12, 21.4, 180],
    [30, 16.2, 0],
  ])
    k.at(
      x,
      y - 0.2,
      z,
      () => {
        k.box("gold", 0, 0.7, 0, 10.4, 2.6, 4.4, 0.7);
        k.taper("gold", -0.4, 3.1, 0, 6.6, 4, 4.8, 3.4, 2.4, 0.5);
        k.pane("glass", -0.4, 3.5, 1.9, square(4.6, 1.4), 0, 0.12);
        k.pane("glass", 0.4, 3.5, -1.9, square(4.6, 1.4), 180, 0.12);
        k.box("wall", -0.4, 5.3, 0, 1.8, 0.9, 1.2, 0.2);
        for (const wx of [-3.1, 3.1])
          for (const s of [-1, 1])
            k.at(wx, 1, s * 2.1, () =>
              k.slab("dark", 0, 0, 0, disc(1.2, 9), 0.8, { bevel: 0.15 }),
            );
      },
      t,
    );
}
