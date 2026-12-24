import { base, disc, type Kit, type P2, pointed, round, TOP } from "../kit.ts";

/** A pinnacle: square foot, sharp cap. */
const pinnacle = (
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) => {
  k.box("wall", x, y, z, w + 0.8, 1.2, w + 0.8, 0.3);
  k.taper("wall", x, y + 1, z, w * 0.86, w * 0.86, 0, 0, h, 0.35);
};

/** The marble cathedral: one wide stepped front, few big pinnacles, a golden top. */
export function milan(k: Kit) {
  base(k, "stone");
  k.box("wall", 0, TOP - 0.4, 4, 78, 2, 37, 0.6);
  k.box("wall", 0, TOP + 1.2, 3.4, 75, 1.4, 34, 0.5);
  const y = TOP + 2.4;
  // Behind the front: a nave between two pairs of aisles, lower and lower.
  k.box("marble", 0, y - 1, 1.4, 23, 33, 23, 0.5);
  k.gable("own", 0, y + 31.4, 1.4, 26, 9.5, 24.5, 0.7);
  k.mirror(() => {
    for (const [x, w, h, slope] of [
      [17, 14, 24, 7.8],
      [28.5, 13, 15.4, 7.6],
    ]) {
      k.box("marble", x, y - 1, 1.4, w, h + 1, 23, 0.5);
      k.box("wall", x, y + h - 0.6, 1.4, w + 1, 1.2, 24, 0.3);
      k.slab(
        "own",
        x,
        y + h,
        1.4,
        [
          [-6.6, 0],
          [slope, 0],
          [slope, 1.8],
          [-6.6, 7],
        ],
        24,
        { bevel: 0.6 },
      );
    }
    // The flank: tall windows between buttresses under pinnacles.
    for (const z of [-8.4, 3]) {
      k.box("wall", 35.6, y - 1, z, 3.8, 18, 4, 0.5);
      pinnacle(k, 35.6, y + 17, z, 4.6, 8.6);
    }
    for (const z of [-2.7, 8.4]) {
      k.at(
        35,
        0,
        z,
        () => {
          k.slab("wall", 0, y + 1, 0.2, [...pointed(7, 14.4)], 0.9, {
            bevel: 0.2,
          });
          k.pane("glass", 0, y + 1.8, 0.65, pointed(5, 12), 0, 0.12);
        },
        90,
      );
    }
    pinnacle(k, 23.4, y + 23.6, -2.6, 4.4, 8.4);
    // The back, with a round choir between two windows.
    k.pane("glass", 28, y + 1.4, -10.1, pointed(6, 12), 180, 0.3);
    k.pane("glass", 17.4, y + 1.4, -10.1, pointed(6, 18), 180, 0.3);
    k.box("wall", 23, y - 1, -10.6, 3.6, 24, 3, 0.4);
    pinnacle(k, 23, y + 22.6, -10.6, 4, 7.4);
  });
  k.turn(
    "marble",
    0,
    y - 1,
    -8,
    [
      [8.2, 0],
      [8.2, 21],
      [0, 21],
    ],
    10,
    { bevel: 0.4 },
  );
  k.turn(
    "own",
    0,
    y + 19.8,
    -8,
    [
      [9.4, 0],
      [9.2, 1.2],
      [0, 8.4],
    ],
    10,
    { bevel: 0.3 },
  );
  for (const t of [144, 180, 216])
    k.at(
      0,
      0,
      -8,
      () => k.pane("glass", 0, y + 3, 8.2, pointed(3.8, 13), 0, 0.2),
      t,
    );

  // The front: pink marble between white piers under one stepped gable.
  const front = 14.6;
  const half: P2[] = [
    [36, 0],
    [36, 19.4],
    [24, 26],
    [24, 29],
    [12, 35.6],
    [12, 38.4],
    [0, 46.6],
  ];
  const mirrored = (points: P2[]) =>
    points.map(([a, b]): P2 => [-a, b]).reverse();
  k.slab(
    "marble",
    0,
    y - 1,
    front,
    [...half, ...mirrored(half.slice(0, -1))],
    5,
    { bevel: 0.5 },
  );
  // A white border climbs along the steps.
  for (const [a, b] of [
    [half[1], half[2]],
    [half[3], half[4]],
    [half[5], half[6]],
  ])
    for (const s of [-1, 1])
      k.slab(
        "wall",
        0,
        y - 1.6,
        front + 0.5,
        [
          [s * a[0], a[1]],
          [s * b[0], b[1]],
          [s * b[0], b[1] + 2.4],
          [s * a[0], a[1] + 2.4],
        ],
        6.6,
        { bevel: 0.5 },
      );
  const face = front + 2.5;
  const door = (x: number, w: number, h: number) => {
    k.slab("wall", x, y - 0.6, face, round(w + 3.4, h + 2.4, 8), 1.2, {
      bevel: 0.3,
    });
    k.slab("gold", x, y - 0.4, face + 0.5, round(w + 1.3, h + 1, 8), 0.9, {
      bevel: 0.2,
    });
    k.pane("dark", x, y - 0.2, face + 0.95, round(w, h, 8), 0, 0.12);
  };
  door(0, 9.4, 15.4);
  // The gilded rose window.
  k.slab("wall", 0, y + 28, face, disc(8, 18), 1.4, { bevel: 0.35 });
  k.slab("gold", 0, y + 28, face + 0.8, disc(7, 18), 1, { bevel: 0.25 });
  k.pane("glass", 0, y + 28, face + 1.3, disc(5.7, 18), 0, 0.12);
  for (let i = 0; i < 4; i++)
    k.at(
      0,
      y + 28,
      face + 1.6,
      () => k.box("gold", 0, -5.8, 0, 0.9, 11.6, 0.6, 0.15),
      [0, 0, i * 45],
    );
  k.slab("gold", 0, y + 28, face + 1.8, disc(1.7, 10), 0.8, { bevel: 0.2 });
  k.mirror(() => {
    door(18, 5.6, 10);
    door(30, 5.2, 8.6);
    // The owner's banners between the piers.
    k.slab(
      "own",
      18,
      y + 12.6,
      face + 0.6,
      [
        [-3, 3.2],
        [0, 0],
        [3, 3.2],
        [3, 12.4],
        [-3, 12.4],
      ],
      0.9,
      { bevel: 0.25 },
    );
    k.box("gold", 18, y + 24.8, face + 0.7, 7.2, 1, 1.3, 0.25);
    for (const [x, h, cap] of [
      [36, 23, 10.4],
      [24, 32, 11],
      [12, 41, 11.6],
    ]) {
      k.box("wall", x, y - 1, front + 0.8, 4.8, h, 7, 0.6);
      k.box("wall", x, y - 1.2, front + 1, 6, 3, 8, 0.5);
      pinnacle(k, x, y + h - 1, front + 0.8, 5.2, cap);
    }
  });
  k.turn(
    "gold",
    0,
    y + 46.4,
    front,
    [
      [1.9, 0],
      [1.2, 1.4],
      [0.5, 5.6],
      [0, 6],
    ],
    8,
    { bevel: 0.2 },
  );

  // The lantern over the crossing, its spire and the golden figure on top.
  k.turn(
    "wall",
    0,
    y + 33,
    -1.4,
    [
      [8, 0],
      [8, 8.6],
      [9, 8.8],
      [9, 10.6],
      [0, 10.6],
    ],
    8,
  );
  k.at(0, 0, -1.4, () => {
    k.around(8, () =>
      k.pane("glass", 0, y + 36, 8, pointed(3.8, 6.4), 0, 0.12),
    );
    k.around(4, () => pinnacle(k, 0, y + 43.2, 7.4, 3, 6.4), 45);
  });
  k.turn(
    "wall",
    0,
    y + 43.4,
    -1.4,
    [
      [6, 0],
      [3.6, 5],
      [2.7, 12],
      [1.2, 20.6],
      [0, 20.6],
    ],
    8,
    { bevel: 0.3 },
  );
  k.turn(
    "gold",
    0,
    y + 63.6,
    -1.4,
    [
      [2.2, 0],
      [1.5, 1.2],
      [2, 3],
      [1.3, 5.8],
      [0, 6.2],
    ],
    9,
    { bevel: 0.2 },
  );
  k.ball("gold", 0, y + 70.2, -1.4, 1.4, 8, 5);
}
