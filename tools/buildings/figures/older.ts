import { arch, base, type Kit, type P3, round, square, TOP } from "../kit.ts";

// What stands in rooms saved with the older rules: one Hotel for all their cities,
// and the landmark above it.

/** A framed window on the wall facing `turn`. */
const window = (k: Kit, at: P3, turn: number, w = 5, h = 6.6) =>
  k.at(
    ...at,
    () => {
      k.box("stone", 0, -1, 0.1, w + 2, 1.1, 1.2, 0.25);
      k.box("wall", 0, 0, 0, w + 1.5, h + 0.9, 0.8, 0.25);
      k.pane("glass", 0, 0.1, 0.45, square(w, h), 0, 0.12);
    },
    turn,
  );
/** The same windows on two opposite walls. */
const both = (k: Kit, build: () => void) => {
  build();
  k.at(0, 0, 0, build, 180);
};

/** The grand hotel: a tall main house between two lower wings. */
export function grandHotel(k: Kit) {
  base(k, "stone");
  k.at(0, TOP - 0.4, 3, () => {
    k.box("marble", 0, 0, 0, 40, 41, 28, 0.8);
    k.mirror(() => {
      k.box("marble", 28.6, 0, 0, 19, 23, 23, 0.7);
      k.box("wall", 28.6, 22.4, 0, 20.4, 1.5, 24.4, 0.4);
      k.taper("own", 28.4, 23.8, 0, 21.4, 25.4, 9, 11, 7.6, 0.8);
      k.box("gold", 28.4, 31.2, 0, 9.2, 0.8, 11.2, 0.2);
      for (const x of [-9, 9])
        k.box("wall", 28.6 + x, 0, 11, 1.6, 22.6, 1.6, 0.3);
    });
    // String courses, corners and a deep cornice.
    k.box("wall", 0, 13.6, 0, 41.4, 1.4, 29.4, 0.4);
    k.box("wall", 0, 27, 0, 41, 1, 29, 0.3);
    k.mirror(() => {
      for (const z of [-13.4, 13.4])
        k.box("wall", 19.4, 0, z, 2.2, 41, 2.2, 0.4);
    });
    k.box("wall", 0, 40, 0, 43.6, 2.2, 31.6, 0.6);
    k.taper("own", 0, 42, 0, 42.4, 30.4, 27, 13, 9.8, 1);
    k.box("gold", 0, 51.4, 0, 27.4, 1, 13.4, 0.3);
    k.taper("deep", 0, 52.2, 0, 26, 12, 15, 0, 3.6, 0.5);
    k.turn(
      "gold",
      0,
      55,
      0,
      [
        [1.6, 0],
        [0.8, 1.6],
        [0.7, 4],
        [2, 6],
        [0.7, 8],
        [0, 11.4],
      ],
      10,
      { bevel: 0.1 },
    );
    both(k, () => {
      for (const x of [-13, 0, 13])
        for (const y of [16.4, 29.4]) window(k, [x, y, 14], 0);
      for (const x of [-32.4, -24.6, 24.6, 32.4])
        for (const y of [3.4, 13.2]) window(k, [x, y, 11.5], 0, 3.8, 5.4);
      for (const z of [-6.6, 6.6])
        for (const y of [29.4]) window(k, [20, y, z], 90, 4.6);
      for (const z of [-5.4, 5.4])
        for (const y of [3.4, 13.2]) window(k, [38.1, y, z], 90, 3.8, 5.4);
    });
    for (const x of [-13, 13]) window(k, [x, 3.6, 14], 0, 5, 7);
    for (const x of [-13, 0, 13]) window(k, [x, 3.6, -14], 180, 5, 7);
    // Dormers, front and back.
    both(k, () => {
      for (const x of [-10.5, 10.5]) {
        k.box("wall", x, 42.4, 11.4, 5.6, 5, 6, 0.4);
        k.pane("glass", x, 43.4, 14.4, round(3, 3.6, 5), 0, 0.12);
        k.gable("own", x, 47.2, 11.4, 7.2, 2.8, 7.4, 0.4);
      }
    });
    // The door under a glass canopy in the owner's colour, on a red carpet's width.
    k.box("stone", 0, 0.2, 16.4, 14, 1.4, 6, 0.4);
    k.slab("wall", 0, 0.6, 14.2, arch(8, 10.4, 1.6), 1.4, { bevel: 0.3 });
    k.pane("dark", 0, 1.4, 14, round(8, 9.6, 8), 0, 0.3);
    k.box("own", 0, 1.4, 18, 5, 0.4, 3, 0.1);
    k.at(
      0,
      12.4,
      17.4,
      () => k.box("own", 0, 0, 0, 16, 1.3, 7.4, 0.4),
      [12, 0, 0],
    );
    k.mirror(() => {
      k.rod("gold", [6.8, 0.8, 20], [6.8, 12, 20], 0.5, 7);
      k.bush(13.4, 18.6, 0.2, 2.5);
      k.bush(28.6, 15.4, 0.2, 2.6);
    });
  });
}

/** The landmark: a stepped tower under a golden spire. */
export function landmark(k: Kit) {
  base(k, "stone");
  k.at(0, TOP - 0.4, 3, () => {
    const tiers = [
      {
        w: 60,
        d: 32,
        h: 16,
        y: 0,
        front: [-22, -11, 11, 22],
        side: [-8, 8],
        rows: [4],
      },
      {
        w: 40,
        d: 26,
        h: 24,
        y: 17.4,
        front: [-13, 0, 13],
        side: [-6, 6],
        rows: [3, 13.4],
      },
      {
        w: 24,
        d: 18,
        h: 13,
        y: 42.6,
        front: [-5.6, 5.6],
        side: [0],
        rows: [3],
      },
    ];
    for (const { w, d, h, y, front, side, rows } of tiers) {
      k.box("marble", 0, y, 0, w, h, d, 0.8);
      k.mirror(() => {
        for (const z of [-1, 1])
          k.box("wall", w / 2 - 0.6, y, z * (d / 2 - 0.6), 2.4, h, 2.4, 0.4);
      });
      both(k, () => {
        for (const x of front)
          for (const row of rows) window(k, [x, y + row, d / 2], 0, 4.4, 7.4);
        for (const z of side)
          for (const row of rows) window(k, [w / 2, y + row, z], 90, 4.4, 7.4);
      });
      k.box("gold", 0, y + h - 0.6, 0, w + 2.4, 0.9, d + 2.4, 0.2);
      k.taper("own", 0, y + h, 0, w + 5, d + 5, w - 2, d - 2, 3, 0.7);
    }
    k.slab("wall", 0, 0.4, 16.4, arch(8.6, 11, 1.6), 1.6, { bevel: 0.3 });
    k.pane("dark", 0, 1, 16.2, round(8.6, 10.4, 8), 0, 0.3);
    k.box("stone", 0, 0.2, 18.6, 14, 1.4, 4.4, 0.4);
    // Finials on the corners of the first two terraces, then the spire.
    for (const [w, d, y] of [
      [57, 29, 18.4],
      [37, 23, 43.6],
    ])
      k.mirror(() => {
        for (const z of [-1, 1])
          k.turn(
            "gold",
            w / 2,
            y,
            (z * d) / 2,
            [
              [1.5, 0],
              [1.5, 1.4],
              [0.7, 2],
              [1.5, 3.4],
              [0, 6.4],
            ],
            8,
            { bevel: 0.1 },
          );
      });
    k.turn(
      "wall",
      0,
      58,
      0,
      [
        [6.4, 0],
        [6.4, 1.8],
        [5, 2.4],
        [4.4, 3],
      ],
      8,
      { bevel: 0.3 },
    );
    k.turn(
      "gold",
      0,
      60.4,
      0,
      [
        [4.2, 0],
        [2.6, 3],
        [1.2, 8],
        [0, 14],
      ],
      8,
      { bevel: 0 },
    );
    k.mirror(() => {
      k.cypress(36, 3, 0.2, 13);
      k.bush(36, 13, 0.2, 2.5);
      k.bush(36, -7, 0.2, 2.5);
    });
  });
}
