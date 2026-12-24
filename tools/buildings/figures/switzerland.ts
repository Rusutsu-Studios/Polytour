import { base, type Kit, type P3, round, square, TOP } from "../kit.ts";

/** A cross-section of water: height, drift, half widths along x and z. */
type Section = readonly [y: number, drift: number, wide: number, deep: number];

/** Water through oval sections, drawn as one smooth body. */
function plume(k: Kit, x: number, z: number, sections: readonly Section[]) {
  const fine: Section[] = [];
  const steps = 3;
  sections.slice(1).forEach((end, i) => {
    const [before, start] = [sections[Math.max(0, i - 1)], sections[i]];
    const after = sections[Math.min(sections.length - 1, i + 2)];
    for (let s = i ? 1 : 0; s <= steps; s++) {
      const t = s / steps;
      fine.push(
        start.map((p, axis) => {
          const [a, b, c] = [before[axis], end[axis], after[axis]];
          return (
            p +
            0.5 *
              t *
              (b -
                a +
                t * (2 * a - 5 * p + 4 * b - c + t * (3 * (p - b) + c - a)))
          );
        }) as unknown as Section,
      );
    }
  });
  const sides = 14;
  k.skin(
    "spray",
    Array.from({ length: sides }, (_, i) => {
      const turn = (i / sides) * Math.PI * 2;
      return fine.map(
        ([y, drift, wide, deep]): P3 => [
          x + drift + Math.sin(turn) * Math.max(0.05, wide),
          y,
          z + Math.cos(turn) * Math.max(0.05, deep),
        ],
      );
    }),
    { closed: true, smooth: true },
  );
}

/** The tall water jet on the lake, a sailing barge and the white lighthouse. */
export function geneva(k: Kit) {
  base(k, "own");
  const lake = TOP + 0.9;
  k.box("stone", 0, TOP - 0.5, 4, 77, 1.2, 33, 0.4);
  k.box("water", 0, TOP, 4, 75, lake - TOP, 31, 0.3);
  // A column shot straight up that bursts at the top, and the veil of spray the
  // wind carries down on one side.
  const [x, z] = [-14, 1];
  plume(k, x, z, [
    [lake - 0.4, 0, 1.9, 1.9],
    [16, 0, 1.7, 1.7],
    [30, 0, 2, 2],
    [48, -0.4, 2.8, 2.7],
    [62, -1.4, 4, 3.6],
    [70.6, -2.9, 4.6, 4],
    [75.6, -4.2, 3.2, 2.9],
    [78, -5.2, 0.05, 0.05],
  ]);
  plume(k, x, z, [
    [lake - 0.4, -14.4, 6.4, 1.7],
    [20, -13.6, 5.7, 1.8],
    [36, -11.9, 5, 2],
    [52, -9.5, 4.4, 2.3],
    [65, -6.8, 3.8, 2.7],
    [74, -4.2, 2.6, 2.4],
  ]);
  // Threads of water between the two, and drops the wind takes further.
  plume(k, x, z, [
    [33, -5, 0.05, 0.05],
    [41, -5, 0.9, 0.9],
    [54, -4.7, 1.7, 1.6],
    [68, -4.2, 2, 2],
  ]);
  plume(k, x, z, [
    [40, -17.6, 0.05, 0.05],
    [46, -16.6, 0.8, 0.8],
    [56, -13.6, 1.3, 1.3],
    [66, -9.4, 1.4, 1.5],
  ]);
  for (const [dx, y, r] of [
    [-18.4, 35, 0.9],
    [-19.8, 28, 0.7],
    [-5, 29.4, 0.7],
    [-19, 21, 0.6],
  ])
    k.ball("foam", x + dx, y, z, r, 8, 5, r * 1.7);
  for (const [dx, wide, deep] of [
    [0, 4.2, 4.2],
    [-14.4, 9.2, 4.4],
  ])
    k.at(x + dx, lake - 0.3, z, () =>
      k.stretch(wide, 1, deep, () =>
        k.turn(
          "foam",
          0,
          0,
          0,
          [
            [1, 0],
            [0.93, 0.8],
            [0.6, 1.3],
            [0, 1.3],
          ],
          18,
          { bevel: 0 },
        ),
      ),
    );
  // The lighthouse on the keeper's house, at the end of a stone jetty.
  const [lx, lz] = [26.6, -1];
  k.box("stone", 9, TOP - 0.4, -7.6, 26, 3.6, 5.4, 0.5);
  k.box("stone", lx, TOP - 0.4, lz, 20, 4.2, 20, 0.7);
  const foot = TOP + 3.6;
  k.box("wall", lx, foot, lz, 14, 7.4, 14, 0.4);
  for (const turn of [0, 90, 180, 270])
    k.at(
      lx,
      0,
      lz,
      () => {
        if (turn === 0) {
          k.pane("wood", 0, foot + 0.2, 7, round(3, 5.2, 6), 0, 0.2);
          for (const s of [-1, 1])
            k.pane("glass", s * 4.4, foot + 2.2, 7, square(2.2, 2.8), 0, 0.2);
        } else
          for (const s of [-1, 1])
            k.pane("glass", s * 3.2, foot + 2.2, 7, square(2.4, 2.8), 0, 0.2);
      },
      turn,
    );
  k.taper("own", lx, foot + 7, lz, 17.6, 17.6, 6, 6, 5.4, 0.5);
  k.turn(
    "wall",
    lx,
    foot + 9,
    lz,
    [
      [4.7, 0],
      [4.4, 3],
      [3.5, 20.6],
      [0, 20.6],
    ],
    16,
    { bevel: 0.2 },
  );
  for (const [turn, y] of [
    [45, 14.6],
    [-45, 14.6],
    [45, 21.6],
    [-45, 21.6],
    [135, 18],
    [-135, 18],
  ])
    k.at(
      lx,
      0,
      lz,
      () =>
        k.pane(
          "glass",
          0,
          foot + y,
          4.5 - (y - 9) * 0.05,
          round(1.5, 3, 5),
          0,
          0.15,
        ),
      turn,
    );
  k.turn(
    "patina",
    lx,
    foot + 28.6,
    lz,
    [
      [3.5, 0],
      [5.6, 1.6],
      [5.6, 3],
      [0, 3],
    ],
    16,
    { bevel: 0.35 },
  );
  k.drum("lamp", lx, foot + 31.4, lz, 3.1, 3.1, 4.6, 12, 0.1);
  for (let i = 0; i < 6; i++)
    k.at(
      lx,
      0,
      lz,
      () => k.box("patina", 0, foot + 31.4, 3.1, 0.7, 4.6, 0.7, 0),
      i * 60 + 15,
    );
  k.turn(
    "own",
    lx,
    foot + 35.6,
    lz,
    [
      [4.7, 0],
      [4.5, 0.9],
      [3.6, 2.7],
      [2, 4.3],
      [0, 5.2],
    ],
    16,
    { bevel: 0.25 },
  );
  k.ball("gold", lx, foot + 41.6, lz, 1.4, 10, 6);
  // The barge with its two sails.
  k.at(
    6.4,
    lake - 0.6,
    12.4,
    () => {
      const half = 10.4;
      const stations = 12;
      const side = (s: number) =>
        Array.from({ length: stations + 1 }, (_, i): P3[] => {
          const t = ((i / stations) * 2 - 1) * s;
          const wide = Math.max(0.3, 3.4 * (1 - t ** 2) ** 0.7);
          const lift = 2.2 * t * t;
          return [
            [t * half * 0.8, 0, s * wide * 0.6],
            [t * half * 0.95, 2 + lift * 0.6, s * wide],
            [t * half, 3.4 + lift, s * wide],
          ];
        });
      for (const s of [1, -1]) {
        k.skin("wood", side(s), { smooth: true });
        k.skin(
          "gold",
          side(s).map((list): P3[] => {
            const [tx, ty, tz] = list[2];
            return [
              [tx, ty - 0.7, tz + s * 0.1],
              [tx, ty - 0.5, tz + s * 0.5],
              [tx, ty + 0.4, tz + s * 0.5],
              [tx, ty + 0.4, tz - s * 0.3],
            ];
          }),
        );
        // The deck, half of it on each side.
        k.skin(
          "sand",
          side(s).map(([, , [tx, ty, tz]]): P3[] => [
            [tx, ty - 0.2, tz],
            [tx, ty - 0.2, 0],
          ]),
        );
      }
      k.rod("wood", [0.8, 2, 0], [0.8, 24.6, 0], 0.55, 8, 0.4);
      k.slab(
        "own",
        0,
        5,
        0,
        [
          [-0.2, 0.2],
          [-0.2, 18.4],
          [-2.6, 14.4],
          [-6.2, 7],
          [-9.4, 0.8],
          [-4.8, -0.4],
        ],
        1.4,
        { bevel: 0.45 },
      );
      k.slab(
        "own",
        2,
        5,
        0,
        [
          [0, 0.4],
          [4.4, 0],
          [9, 1.6],
          [6.4, 6.4],
          [3, 12],
          [0, 16.2],
        ],
        1.4,
        { bevel: 0.45 },
      );
      k.slab(
        "gold",
        2.6,
        23.4,
        0,
        [
          [-1.8, 0],
          [2.4, 0.8],
          [-1.8, 1.7],
        ],
        0.6,
        { bevel: 0.1 },
      );
    },
    14,
  );
}

/** The minster above the river: twin towers under domed copper caps. */
export function zurich(k: Kit) {
  base(k, "stone");
  const y = TOP;
  k.box("water", 0, y - 0.6, 20, 80, 1.1, 5.6, 0.2);
  k.box("stone", 0, y - 0.4, 16, 80, 2.4, 3.4, 0.5);
  k.box("sand", -7, y, 1, 50, 22, 18, 0.6);
  k.box("wall", -7, y + 21.4, 1, 52, 1.6, 20, 0.4);
  k.at(-7, 0, 1, () => k.gable("own", 0, y + 23, 0, 21.4, 12.6, 53, 0.8), 90);
  for (const s of [0, 180])
    k.at(
      -7,
      0,
      1,
      () => {
        k.box("sand", s ? 2 : -2, y, 11, 42, 10, 6, 0.5);
        k.taper("own", s ? 2 : -2, y + 9.8, 10.8, 43.4, 7.6, 43.4, 1, 4.6, 0.5);
        for (let i = -2; i <= 2; i++) {
          k.pane(
            "glass",
            (s ? 2 : -2) + i * 8,
            y + 2.6,
            14,
            round(3.6, 5.8, 5),
            0,
            0.2,
          );
          k.pane("glass", i * 9, y + 15, 9, round(3.4, 5.6, 5), 0, 0.2);
        }
      },
      s,
    );
  // The choir at the far end.
  k.turn(
    "sand",
    -31,
    y,
    1,
    [
      [8, 0],
      [8, 15],
      [0, 15],
    ],
    12,
    { bevel: 0.4 },
  );
  k.turn(
    "own",
    -31,
    y + 14.6,
    1,
    [
      [9, 0],
      [0, 7.4],
    ],
    12,
    { bevel: 0.4 },
  );
  for (const t of [-150, -90, -30, 30])
    k.at(
      -31,
      0,
      1,
      () => k.pane("glass", 0, y + 4, 7.8, round(3, 7, 5), 0, 0.3),
      t,
    );
  // The two towers.
  for (const z of [-8, 10.4]) {
    const x = 27;
    k.box("sand", x, y, z, 15.4, 37, 15.4, 0.7);
    for (const h of [14, 26]) k.box("wall", x, y + h, z, 16.6, 1.4, 16.6, 0.4);
    k.box("wall", x, y + 36.6, z, 17.4, 2, 17.4, 0.5);
    for (const t of [0, 90, 180, 270])
      k.at(
        x,
        0,
        z,
        () => {
          for (const s of [-1, 1]) {
            k.pane("glass", s * 3.2, y + 17, 7.7, round(3, 7.4, 5), 0, 0.25);
            k.pane("dark", s * 3.2, y + 28.6, 7.7, round(3.4, 7, 5), 0, 0.25);
          }
          // A pointed gable under the cap.
          k.slab(
            "wall",
            0,
            y + 38.2,
            6.4,
            [
              [-7, 0],
              [7, 0],
              [0, 8.6],
            ],
            2,
            { bevel: 0.4 },
          );
          k.pane("glass", 0, y + 39.4, 7.4, round(3, 4, 5), 0, 0.2);
        },
        t,
      );
    k.turn(
      "patina",
      x,
      y + 38.4,
      z,
      [
        [7.6, 0],
        [7.4, 6],
        [6.6, 10.6],
        [4.4, 14.4],
        [2.4, 16],
        [0, 16.4],
      ],
      8,
      { bevel: 0.3 },
    );
    k.turn(
      "wall",
      x,
      y + 53.6,
      z,
      [
        [2.6, 0],
        [2.4, 4],
        [3.1, 4.4],
        [3.1, 5.2],
        [0, 5.2],
      ],
      8,
      { bevel: 0.2 },
    );
    k.turn(
      "own",
      x,
      y + 58.6,
      z,
      [
        [3, 0],
        [0, 7.4],
      ],
      8,
      { bevel: 0.2 },
    );
    k.ball("gold", x, y + 66.6, z, 1.1, 8, 4);
  }
  k.box("sand", 28, y, 1.2, 12, 24, 6, 0.4);
  k.pane("dark", 34, y + 0.4, 1.2, round(4.6, 11, 6), 90, 0.3);
  k.gable("own", 28, y + 23.6, 1.2, 12, 4, 5, 0.4);
  k.tree(-38, -9, y, 0.9);
  k.tree(39, 15, y + 1, 0.7);
  // A swan-white tour boat on the river.
  k.at(-14, y, 20.4, () => {
    k.at(
      0,
      1.2,
      0,
      () =>
        k.slab(
          "own",
          0,
          0,
          0,
          [
            [-9, -2],
            [6, -2],
            [10, 0],
            [6, 2],
            [-9, 2],
          ],
          2,
          { bevel: 0.4 },
        ),
      [-90, 0, 0],
    );
    k.box("glass", -1.4, 2, 0, 12, 1.9, 3.2, 0.3);
    k.box("wall", -1.4, 3.7, 0, 13, 0.8, 3.8, 0.2);
  });
}
