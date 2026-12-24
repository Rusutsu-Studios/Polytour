import { type Kit, type P2, round, shift, square } from "../kit.ts";

// A house for each country. All stand on the same step, 25 by 31, and keep one big
// roof in the owner's colour, so a player still counts houses at a glance.

const step = (k: Kit) => k.box("stone", 0, 0, 0, 25, 1.8, 31, 0.6);
const door = (k: Kit, x: number, z: number, slot: "wood" | "deep" = "wood") => {
  k.box("wall", x, 1.4, z + 0.1, 6, 10.4, 0.9, 0.3);
  k.box(slot, x, 1.6, z + 0.5, 4.4, 8.8, 0.9, 0.3);
  k.box("stone", x, 0.4, z + 1.6, 7.4, 1.6, 3.4, 0.4);
};
/** A framed window on the wall facing `turn`. */
const window = (
  k: Kit,
  x: number,
  y: number,
  z: number,
  turn = 0,
  w = 4.6,
  h = 5.6,
) =>
  k.at(
    x,
    y,
    z,
    () => {
      k.box("wall", 0, -0.6, 0.1, w + 1.6, h + 1.2, 0.8, 0.25);
      k.pane("glass", 0, 0, 0.5, square(w, h), 0, 0.12);
    },
    turn,
  );

/** Pale stone under a mansard with dormers. */
function france(k: Kit) {
  step(k);
  k.box("wall", 0, 1.4, 0, 21, 16.4, 26, 0.6);
  k.box("stone", 0, 17, 0, 23.6, 1.6, 28.6, 0.5);
  k.taper("own", 0, 18.4, 0, 22.6, 27.6, 16, 20, 9.6, 0.8);
  k.taper("deep", 0, 27.6, 0, 16.8, 20.8, 0, 9, 3.4, 0.6);
  door(k, 0, 13);
  for (const x of [-7.2, 7.2]) window(k, x, 5.6, 13);
  k.mirror(() => {
    for (const z of [-7.4, 0, 7.4]) window(k, 10.5, 5.6, z, 90);
    k.box("wall", 9.6, 19.6, 0, 4, 6, 6, 0.5);
    k.pane("glass", 11.6, 20.6, 0, round(3.4, 4.4, 4), 90, 0.12);
    k.at(9.4, 25.2, 0, () => k.gable("own", 0, 0, 0, 7.6, 2.6, 6, 0.4), 90);
  });
  k.box("wall", 0, 19.6, 12, 6.4, 6, 4, 0.5);
  k.pane("glass", 0, 20.6, 14, round(3.6, 4.4, 4), 0, 0.12);
  k.gable("own", 0, 25.2, 11.8, 8, 2.8, 5.6, 0.4);
  k.box("brick", 5.6, 24, -7, 3.6, 9, 3.6, 0.4);
}

/** Warm plaster, a low roof with wide eaves and a small lookout. */
function italy(k: Kit) {
  step(k);
  k.box("sand", 0, 1.4, 0, 21, 17.6, 26, 0.6);
  k.box("wall", 0, 18.4, 0, 22.4, 1.2, 27.4, 0.4);
  k.taper("own", 0, 19.2, 0, 26, 31, 6, 11, 5.6, 0.8);
  k.box("sand", 0, 21, -2, 9, 8, 9, 0.5);
  k.taper("own", 0, 28.6, -2, 12.4, 12.4, 0, 0, 4.4, 0.6);
  k.pane("dark", 0, 24.6, 2.5, round(3.6, 3.8, 4), 0, 0.12);
  k.mirror(() => k.pane("dark", 4.5, 24.6, -2, round(3.6, 3.8, 4), 90, 0.12));
  // A loggia of three arches.
  k.slab("wall", 0, 0.6, 13.6, square(21, 11), 2, {
    holes: [-6.6, 0, 6.6].map((x) => shift(round(4.8, 8.6, 5), x, 1.6)),
    bevel: 0.3,
  });
  k.box("dark", 0, 1.8, 13, 19, 8.6, 0.8, 0.1);
  for (const x of [-6, 6]) {
    window(k, x, 12.6, 13, 0, 3.8, 4.6);
    for (const s of [-1, 1])
      k.box("pine", x + s * 3.4, 12.4, 13.4, 1.8, 5, 0.7, 0.2);
  }
  k.mirror(() => {
    for (const z of [-6.6, 6.6]) {
      window(k, 10.5, 11.4, z, 90, 3.8, 5);
      for (const s of [-1, 1])
        k.box("pine", 10.9, 11.2, z + s * 3.4, 0.7, 5.4, 1.8, 0.2);
    }
  });
}

/** Whitewash over a band of blue tiles, and a scalloped chimney. */
function portugal(k: Kit) {
  step(k);
  k.box("wall", 0, 1.4, 0, 21, 17, 26, 0.6);
  k.box("glass", 0, 1.6, 0, 21.6, 4.6, 26.6, 0.3);
  k.box("wall", 0, 5.6, 0, 22, 1, 27, 0.3);
  k.at(0, 0, 0, () => {
    k.gable("own", 0, 18, 0, 25.4, 8.4, 30, 0.8);
  });
  k.gable("wall", 0, 18, 0, 20.6, 7.4, 30.9, 0.4);
  door(k, 0, 13, "deep");
  k.pane("glass", 0, 19.4, 15.4, round(3.6, 4, 5), 0, 0.12);
  for (const x of [-7, 7]) window(k, x, 9, 13, 0, 4, 6);
  k.mirror(() => {
    for (const z of [-7, 0, 7]) window(k, 10.5, 9, z, 90, 4, 6);
  });
  k.drum("wall", 6, 18, -8, 2.4, 2.2, 10.4, 10);
  k.turn(
    "wall",
    6,
    28,
    -8,
    [
      [3, 0],
      [3, 1.4],
      [1.8, 2.2],
      [1.8, 3],
      [0, 4.4],
    ],
    10,
    { bevel: 0.3 },
  );
}

/** Timber framing under a steep gable. */
function germany(k: Kit) {
  step(k);
  k.box("stone", 0, 1.4, 0, 20, 5, 25, 0.5);
  k.box("wall", 0, 5.8, 0, 21, 10.6, 26, 0.5);
  k.gable("wall", 0, 16, 0, 21, 14, 26, 0.4);
  k.slab(
    "own",
    0,
    14.6,
    0,
    [
      [-13.4, 0],
      [0, 17.8],
      [13.4, 0],
      [13.4, 2.6],
      [0, 20.4],
      [-13.4, 2.6],
    ],
    29.6,
    { bevel: 0.6 },
  );
  for (const s of [1, -1])
    k.at(
      0,
      0,
      0,
      () => {
        const z = 13.2;
        for (const [y, w] of [
          [5.8, 21.4],
          [15.4, 21.4],
        ])
          k.box("wood", 0, y, z, w, 1.5, 0.8, 0.2);
        for (const x of [-9.8, -3.8, 3.8, 9.8])
          k.box("wood", x, 6, z, 1.5, 10, 0.8, 0.2);
        k.mirror(() =>
          k.at(
            6.8,
            11.3,
            z,
            () => k.box("wood", 0, -5, 0, 1.3, 10, 0.7, 0.2),
            [0, 0, 28],
          ),
        );
        k.box("wood", 0, 16.6, z, 1.5, 9, 0.8, 0.2);
        k.mirror(() => k.pane("glass", 3, 18, z - 0.2, square(3, 4), 0, 0.1));
      },
      s > 0 ? 0 : 180,
    );
  door(k, 0, 13);
  k.mirror(() => {
    for (const y of [5.8, 14.6]) k.box("wood", 10.6, y, 0, 0.8, 1.5, 26, 0.2);
    for (const z of [-12, -4, 4, 12])
      k.box("wood", 10.6, 6, z, 0.8, 9.4, 1.5, 0.2);
    for (const z of [-8, 0, 8])
      k.pane("glass", 10.6, 7.8, z, square(4.4, 5.4), 90, 0.1);
  });
  k.box("brick", 5, 24, -7, 3.6, 10, 3.6, 0.4);
}

/** A chalet: stone foot, warm wood, one wide low roof and a flowered balcony. */
function switzerland(k: Kit) {
  step(k);
  k.box("wall", 0, 1.4, -0.5, 21, 7, 24, 0.5);
  k.box("wood", 0, 8, -0.5, 21.6, 9.6, 24.6, 0.4);
  k.gable("wood", 0, 17, -0.5, 21.6, 7, 24.6, 0.4);
  k.slab(
    "own",
    0,
    14.8,
    0.6,
    [
      [-14.8, 0],
      [0, 9.6],
      [14.8, 0],
      [14.8, 2.6],
      [0, 12.2],
      [-14.8, 2.6],
    ],
    31,
    { bevel: 0.7 },
  );
  k.box("wood", 0, 8, 13.4, 23, 1.2, 5, 0.3);
  k.box("sand", 0, 11.6, 15.6, 23, 1.1, 0.9, 0.2);
  for (let x = -10; x <= 10; x += 4)
    k.box("sand", x, 8.8, 15.6, 1, 3.2, 0.7, 0.15);
  for (const x of [-6.5, 0, 6.5]) k.ball("bloom", x, 12.6, 15.8, 1.7, 7, 4);
  door(k, 0, 11.6);
  for (const x of [-7, 7]) {
    window(k, x, 3.4, 11.6, 0, 4, 3.8);
    window(k, x, 12, 11.8, 0, 4, 4.4);
  }
  k.pane("dark", 0, 9.4, 11.8, square(4.6, 7), 0, 0.12);
  k.mirror(() => {
    for (const z of [-6.5, 4]) {
      window(k, 10.8, 10.4, z, 90, 4, 4.4);
      window(k, 10.5, 3.2, z, 90, 4, 3.8);
    }
  });
  k.box("stone", 5.4, 19, -7, 4, 9.4, 4, 0.4);
}

/** Clapboard with a porch and a front gable. */
function usa(k: Kit) {
  step(k);
  k.box("wall", 0, 1.4, -1.5, 21, 16.4, 23, 0.5);
  for (let y = 4; y < 17; y += 2.6)
    k.box("stone", 0, y, -1.5, 21.5, 0.5, 23.5, 0.1);
  k.at(
    0,
    0,
    -1.5,
    () => k.taper("own", 0, 17.4, 0, 29, 25, 27.6, 0, 11.6, 0.7),
    90,
  );
  k.at(0, 0, 0, () => {
    k.box("wall", 0, 17, 6.4, 9.4, 5.4, 8, 0.4);
    k.gable("wall", 0, 22, 6.4, 9.4, 5, 8, 0.3);
    k.slab(
      "own",
      0,
      20.4,
      6.8,
      [
        [-6.8, 0],
        [0, 7],
        [6.8, 0],
        [6.8, 1.9],
        [0, 8.9],
        [-6.8, 1.9],
      ],
      9,
      { bevel: 0.4 },
    );
    k.pane("glass", 0, 19, 10.4, round(4, 5.6, 5), 0, 0.15);
  });
  // The porch.
  k.box("stone", 0, 0.8, 13, 23, 1.6, 6, 0.4);
  k.taper("own", 0, 11, 12.6, 25, 8, 22, 3, 3, 0.5);
  for (const x of [-10, -4, 4, 10])
    k.box("wall", x, 2.2, 14.6, 1.4, 9.2, 1.4, 0.25);
  door(k, 0, 10);
  for (const x of [-7, 7]) window(k, x, 4.2, 10, 0, 4, 5);
  k.mirror(() => {
    for (const z of [-8, -1.5, 5]) window(k, 10.6, 6, z, 90, 4, 6);
  });
  k.box("brick", 6.6, 21, -6, 3.8, 11, 3.8, 0.4);
}

/** A timber hall on a stone terrace under a sweeping roof. */
function korea(k: Kit) {
  step(k);
  k.box("stone", 0, 1.2, 0, 22.6, 3.4, 27.6, 0.6);
  k.box("wall", 0, 4.4, -0.5, 17.6, 9.4, 22, 0.3);
  for (const s of [-1, 1])
    for (const x of [-8.6, -2.9, 2.9, 8.6])
      k.box("wood", x, 4.4, s * 11, 1.6, 10, 1.6, 0.25);
  k.mirror(() => {
    for (const z of [-3.7, 3.7]) k.box("wood", 8.8, 4.4, z, 1.4, 10, 1.6, 0.25);
    for (const z of [-7.4, 0, 7.4])
      k.pane("glass", 8.8, 6, z, square(4.4, 6), 90, 0.1);
  });
  for (const x of [-5.8, 5.8])
    k.pane("glass", x, 6, 10.5, square(3.6, 6), 0, 0.12);
  k.box("wood", 0, 4.6, 10.8, 4.2, 8.4, 0.9, 0.2);
  k.box("patina", 0, 13.4, 0, 20.6, 1.8, 25.6, 0.4);
  k.roof("own", 0, 15, 0, 28, 10.5, 34, {
    ridge: 1.6,
    flat: 19,
    lift: 3.4,
    hollow: 1.55,
    hips: "wall",
    tiles: 7,
  });
  k.box("wall", 0, 25, 0, 2.2, 1.8, 20.4, 0.5);
  for (const s of [-1, 1]) k.box("wall", 0, 25.6, s * 10, 2.4, 3, 1.8, 0.5);
  k.box("stone", 0, 0.4, 15, 8, 2.4, 3.6, 0.4);
}

/** Dark lattice, white plaster, and two roofs one over the other. */
function japan(k: Kit) {
  step(k);
  k.box("wood", 0, 1.4, 0, 20, 9.4, 25, 0.4);
  k.box("wall", 0, 3.4, 0, 20.6, 5.4, 25.6, 0.2);
  for (const s of [-1, 1])
    for (const x of [-9.6, -4.8, 4.8, 9.6])
      k.box("wood", x, 1.6, s * 12.6, 1.2, 9, 1, 0.2);
  k.pane("bloom", 0, 2.4, 12.8, square(8, 7.4), 0, 0.2);
  k.box("own", 0, 7.4, 13.6, 8.4, 3, 0.5, 0.15);
  k.mirror(() => {
    for (const z of [-8, 0, 8]) {
      k.pane("glass", 10.3, 3.8, z, square(5, 4.6), 90, 0.12);
      k.box("wood", 10.5, 1.6, z + 4, 0.8, 9, 1.1, 0.2);
    }
  });
  k.roof("own", 0, 10.6, 0, 28, 5, 33, {
    ridge: 15,
    flat: 20,
    lift: 2,
    hollow: 1.3,
    tiles: 7,
  });
  k.box("wall", 0, 14, 0, 14.4, 7, 19.4, 0.4);
  for (const s of [0, 180])
    k.at(
      0,
      0,
      0,
      () => k.pane("glass", 0, 16.4, 9.7, square(7, 3.4), 0, 0.15),
      s,
    );
  k.mirror(() => {
    for (const z of [-4.6, 4.6])
      k.pane("glass", 7.2, 16.4, z, square(5, 3.4), 90, 0.15);
  });
  k.roof("own", 0, 20.6, 0, 22.4, 8.4, 27.4, {
    ridge: 1.4,
    flat: 16,
    lift: 2.4,
    hollow: 1.4,
    tiles: 6,
  });
  k.box("deep", 0, 28.4, 0, 2, 1.6, 17.4, 0.4);
  for (const s of [-1, 1]) k.ball("gold", 0, 30.4, s * 8.4, 1.2, 7, 4);
}

/** Bare land: the owner's flag on a small stone. */
export function claim(k: Kit) {
  k.turn(
    "stone",
    0,
    0,
    0,
    [
      [12, 0],
      [11, 3],
      [0, 3],
    ],
    14,
  );
  k.turn(
    "gold",
    0,
    2.8,
    0,
    [
      [3.2, 0],
      [1.6, 2],
      [0, 2],
    ],
    10,
    { bevel: 0.3 },
  );
  k.rod("gold", [0, 3, 0], [0, 38, 0], 1.05, 8);
  k.ball("gold", 0, 39.4, 0, 2.2, 10, 6);
  const top: P2[] = [];
  const low: P2[] = [];
  for (let i = 0; i <= 6; i++) {
    const wave = Math.sin((i / 6) * Math.PI * 1.7) * 1.4;
    top.push([i * 3.7, 14.5 + wave - i * 0.35]);
    low.push([i * 3.7, 0 + wave + i * 0.35]);
  }
  k.slab("own", 0.6, 22, 0, [...low, ...top.reverse()], 1.8, { bevel: 0.45 });
}

export const HOUSES = {
  "house-france": france,
  "house-italy": italy,
  "house-portugal": portugal,
  "house-germany": germany,
  "house-switzerland": switzerland,
  "house-usa": usa,
  "house-korea": korea,
  "house-japan": japan,
};
