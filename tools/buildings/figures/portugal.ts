import {
  arch,
  base,
  disc,
  type Kit,
  type P2,
  round,
  shift,
  square,
  TOP,
} from "../kit.ts";
import { boat } from "./france.ts";

/** The white gate of the old town, a stork nesting on its bell turret. */
export function faro(k: Kit) {
  base(k, "stone");
  const y = TOP;
  k.slab("wall", 0, y - 1, 4, square(25, 31), 20, {
    holes: [shift(round(9.6, 17, 7), 0, 1.4)],
    bevel: 0.6,
  });
  k.box("dark", 0, y, 8, 10.4, 17, 1, 0.1);
  k.box("dark", 0, y, -1, 10.4, 17, 1, 0.1);
  for (const s of [0, 180])
    k.at(
      0,
      0,
      4,
      () => {
        k.slab("sand", 0, y, 10.2, arch(9.6, 17.2, 1.8, 8), 1.2, {
          bevel: 0.3,
        });
        k.mirror(() => {
          k.box("sand", 10, y, 11, 4.2, 2.6, 4, 0.4);
          k.drum("sand", 10, y + 2.4, 11, 1.6, 1.4, 17.4, 10);
          k.box("sand", 10, y + 19.4, 11, 4.4, 1.8, 4, 0.4);
        });
        k.box("sand", 0, y + 20.8, 10.6, 26.6, 2.2, 4.6, 0.5);
        k.slab(
          "wall",
          0,
          y + 22.8,
          10.4,
          [
            [-13.6, 0],
            [13.6, 0],
            [13.6, 1.6],
            [0, 8.6],
            [-13.6, 1.6],
          ],
          3.4,
          { bevel: 0.5 },
        );
        k.slab("gold", 0, y + 26.2, 12.2, disc(1.9, 12), 0.8, { bevel: 0.2 });
      },
      s,
    );
  k.box("sand", 0, y + 29.4, 4, 26.6, 2, 19, 0.5);
  // The turret, its bell, and the stork's nest.
  k.box("wall", 0, y + 31, 4, 13.6, 3, 12, 0.5);
  for (const s of [0, 90, 180, 270])
    k.at(
      0,
      0,
      4,
      () =>
        k.slab("wall", 0, y + 33.8, 4.4, square(10.8, 11), 1.8, {
          holes: [shift(round(5.6, 8.4, 6), 0, 1)],
          bevel: 0.35,
        }),
      s,
    );
  k.turn(
    "gold",
    0,
    y + 37,
    4,
    [
      [2.4, 0],
      [1.6, 1.6],
      [1.2, 3.6],
      [0, 4.4],
    ],
    10,
    { bevel: 0.2 },
  );
  k.box("sand", 0, y + 44.6, 4, 12.8, 1.6, 12.8, 0.4);
  k.dome("own", 0, y + 46, 4, 5.6, 5, 12, 4);
  k.turn(
    "wood",
    0,
    y + 49.6,
    4,
    [
      [2.6, 0],
      [4.4, 1.6],
      [4.2, 2.6],
      [2.8, 2.2],
      [0, 1.8],
    ],
    10,
    { bevel: 0.2 },
  );
  k.at(0, y + 51.6, 4, () => {
    for (const z of [-0.8, 0.8])
      k.rod("bloom", [0, 0, z], [0, 4.6, z], 0.35, 5);
    k.at(
      0,
      6.4,
      0,
      () => k.stretch(1.5, 1, 1, () => k.ball("wall", 0, 0, 0, 2.6, 10, 6)),
      [0, 0, 14],
    );
    k.at(-3.4, 6, 0, () => k.ball("dark", 0, 0, 0, 1.7, 8, 5), [0, 0, 20]);
    k.rod("wall", [2.8, 7.2, 0], [4.4, 11, 0], 0.8, 7, 0.65);
    k.ball("wall", 4.6, 11.8, 0, 1.35, 8, 5);
    k.rod("own", [5.4, 11.8, 0], [9.6, 10.8, 0], 0.65, 6, 0.15);
  });
  // Low white houses, a pyramid of a roof over every room.
  k.mirror(() => {
    for (const [x, z, w, d, h] of [
      [22, 9, 16, 17, 13],
      [35, 10.4, 11.4, 14, 10],
      [21, -7, 15, 14, 11],
      [34, -6, 13, 15, 12.6],
    ]) {
      k.box("wall", x, y, z, w, h, d, 0.6);
      k.box("glass", x, y, z, w + 0.5, 2.2, d + 0.5, 0.3);
      k.box("wall", x, y + h - 0.2, z, w + 1.4, 1.2, d + 1.4, 0.4);
      k.taper("own", x, y + h + 0.8, z, w + 1, d + 1, 0, 0, 7.4, 0.6);
      const front = z > 0;
      k.pane(
        "glass",
        x - w * 0.24,
        y + 4.4,
        z + (front ? 1 : -1) * d * 0.5,
        square(3.2, 4.6),
        front ? 0 : 180,
        0.2,
      );
      k.pane(
        "dark",
        x + w * 0.2,
        y + 0.4,
        z + (front ? 1 : -1) * (d * 0.5 + 0.2),
        round(3.8, 7.6, 5),
        front ? 0 : 180,
        0.2,
      );
      if (x > 30)
        for (const s of [-1, 1])
          k.pane(
            "glass",
            x + w / 2,
            y + 4.4,
            z + s * d * 0.22,
            square(3, 4.6),
            90,
            0.2,
          );
    }
  });
  k.palm(-12.4, 20.4, y, 15, 0.62);
  k.palm(13, 21, y, 12, 0.55);
}

/** The iron bridge high over the river, a barrel boat under it. */
export function porto(k: Kit) {
  base(k, "water");
  const y = TOP;
  k.mirror(() => {
    k.box("stone", 35, y - 1, 4, 14, 6, 38, 0.8);
    k.box("stone", 29.6, y + 4, 4, 7.6, 32, 11, 0.8);
    k.box("sand", 29.6, y + 35, 4, 9, 2, 13, 0.5);
    k.taper("stone", 27.6, y - 1, 4, 10, 15, 7, 12, 9, 0.8);
  });
  // The great arch: two curved ribs, tied by posts and braces.
  const rib = (r: number, top: number): P2[] =>
    Array.from({ length: 13 }, (_, i): P2 => {
      const a = (i / 12) * Math.PI;
      return [Math.cos(a) * r, 6 + Math.sin(a) * top];
    });
  for (const z of [-1, 9]) {
    k.slab(
      "steel",
      0,
      y,
      z,
      [...rib(26.6, 28), ...rib(22, 23.4).reverse()],
      2.6,
      { bevel: 0.4 },
    );
    k.slab(
      "steel",
      0,
      y,
      z,
      [...rib(19.6, 20.6), ...rib(18, 19).reverse()],
      1.8,
      { bevel: 0.3 },
    );
    for (let i = 1; i < 12; i++) {
      const a = (i / 12) * Math.PI;
      const b = ((i + (i < 6 ? 0.9 : -0.9)) / 12) * Math.PI;
      k.rod(
        "steel",
        [Math.cos(a) * 18.6, y + 6 + Math.sin(a) * 19.8, z],
        [Math.cos(b) * 23, y + 6 + Math.sin(b) * 24.4, z],
        0.55,
        4,
      );
    }
    for (const x of [-18, -12, 12, 18])
      k.box("steel", x, y + 25, z, 1.7, 13, 1.7, 0.2);
  }
  for (const a of [0.24, 0.5, 0.76])
    k.rod(
      "steel",
      [Math.cos(a * Math.PI) * 24, y + 6 + Math.sin(a * Math.PI) * 25.6, -1],
      [Math.cos(a * Math.PI) * 24, y + 6 + Math.sin(a * Math.PI) * 25.6, 9],
      0.9,
      4,
    );
  // The upper deck, in the owner's colour, and its little tram.
  k.box("own", 0, y + 36.6, 4, 84, 3.4, 13.6, 0.7);
  k.box("road", 0, y + 39.8, 4, 83, 0.6, 10.4, 0.1);
  for (const z of [-2, 10]) {
    k.box("wall", 0, y + 42.4, z, 84, 0.9, 0.9, 0.2);
    for (let x = -40; x <= 40; x += 8)
      k.box("wall", x, y + 39.6, z, 1.1, 3, 1.1, 0.2);
  }
  k.box("sand", 9, y + 40.6, 4, 17, 6.6, 6, 0.9);
  k.box("wall", 9, y + 46.6, 4, 16, 1.6, 5.4, 0.6);
  for (const s of [-1, 1])
    for (const x of [3.4, 7.2, 11, 14.8])
      k.pane(
        "glass",
        x,
        y + 43,
        4 + s * 3,
        square(2.6, 2.6),
        s > 0 ? 0 : 180,
        0.15,
      );
  // Tall narrow houses on both banks.
  const house = (
    x: number,
    z: number,
    h: number,
    slot: "wall" | "sand" | "bloom",
  ) => {
    k.box(slot, x, y + 4, z, 8.6, h, 9, 0.5);
    k.at(
      x,
      0,
      z,
      () => k.gable("own", 0, y + 4 + h, 0, 10.6, 4.6, 10, 0.5),
      90,
    );
    for (const f of [5.6, 10.8]) {
      if (f + 4 > h) continue;
      for (const s of [-1, 1])
        k.pane(
          "glass",
          x + s * 2.1,
          y + 4 + f,
          z + 4.5,
          square(2.2, 3.2),
          0,
          0.2,
        );
      for (const s of [-1, 1])
        k.pane(
          "glass",
          x + 4.3,
          y + 4 + f,
          z + s * 2.1,
          square(2.2, 3.2),
          90,
          0.2,
        );
      for (const s of [-1, 1])
        k.pane(
          "glass",
          x + s * 2.1,
          y + 4 + f,
          z - 4.5,
          square(2.2, 3.2),
          180,
          0.2,
        );
    }
    k.pane("dark", x, y + 4, z + 4.5, round(3, 4.6, 4), 0, 0.2);
  };
  house(36, 17, 15, "sand");
  house(-36, 17, 16, "bloom");
  house(36.4, -9, 15, "bloom");
  house(-36.4, -9, 17, "sand");
  // The barrel boat.
  k.at(
    -3,
    y - 0.6,
    15.5,
    () => {
      k.at(
        0,
        1.6,
        0,
        () =>
          k.slab(
            "wood",
            0,
            0,
            0,
            [
              [-13, -1.4],
              [-9, -3.4],
              [8, -3.4],
              [15, 0],
              [8, 3.4],
              [-9, 3.4],
              [-13, 1.4],
            ],
            3,
            { bevel: 0.8 },
          ),
        [-90, 0, 0],
      );
      for (const x of [-5.4, -1.6, 2.2])
        k.at(
          x,
          4.6,
          0,
          () => k.drum("sand", 0, -2.6, 0, 1.7, 1.7, 5.2, 9, 0.3),
          [90, 0, 0],
        );
      k.rod("sand", [5.6, 2.6, 0], [5.6, 21, 0], 0.6, 6);
      k.slab(
        "own",
        5.6,
        7.6,
        0.4,
        [
          [-6.4, 0],
          [6.4, 0],
          [5, 11.4],
          [-5, 11.4],
        ],
        0.9,
        { bevel: 0.25 },
      );
      k.slab("wall", 5.6, 12, 1.1, disc(2.2, 10), 0.5, { bevel: 0.1 });
    },
    0,
  );
}

/** The river fort: a tower on the water, watch turrets at every corner. */
export function lisbon(k: Kit) {
  base(k, "water");
  const y = TOP;
  const plan = (grow: number): P2[] => [
    [-34 - grow, -6],
    [-24, -15.4 - grow],
    [8, -15.4 - grow],
    [8, 15.4 + grow],
    [-24, 15.4 + grow],
    [-34 - grow, 6],
  ];
  const deck = (
    slot: "wall" | "stone" | "own",
    grow: number,
    from: number,
    tall: number,
    bevel: number,
  ) =>
    k.at(
      0,
      from + tall / 2,
      4,
      () => k.slab(slot, 0, 0, 0, plan(grow), tall, { bevel }),
      [-90, 0, 0],
    );
  deck("stone", 1.6, y - 1.4, 3.4, 0.6);
  deck("wall", 0, y + 1.6, 12, 0.6);
  deck("stone", 1, y + 12.4, 2, 0.5);
  deck("own", -3.4, y + 14, 1.6, 0.4);
  const turret = (x: number, z: number, from: number, r = 3, h = 9) => {
    k.turn(
      "wall",
      x,
      from - 4.4,
      z,
      [
        [0.4, 0],
        [r, 4],
        [r, 4.4 + h],
        [r + 0.8, 5 + h],
        [0, 5 + h],
      ],
      10,
      { bevel: 0.3 },
    );
    k.dome("own", x, from + h + 0.6, z, r + 0.5, r + 1.2, 10, 4);
    k.ball("gold", x, from + h + r + 2.4, z, 0.8, 7, 4);
    for (const t of [0, 90, 180, 270])
      k.at(
        x,
        0,
        z,
        () =>
          k.pane("dark", 0, from + 2.4, r * 0.95, round(1.8, 4.6, 4), 0, 0.2),
        t,
      );
  };
  for (const s of [-1, 1]) {
    for (const x of [-20, -12, -4, 4]) {
      k.pane(
        "dark",
        x,
        y + 4,
        4 + s * 15.4,
        round(3.4, 5.4, 5),
        s > 0 ? 0 : 180,
        0.2,
      );
      k.taper("stone", x, y + 14, 4 + s * 15, 4.6, 2, 3.6, 1.8, 4.4, 0.4);
    }
    turret(-25, 4 + s * 15, y + 13.4);
    k.taper("stone", -33, y + 14, 4 + s * 5, 2, 4.4, 1.8, 3.4, 4.4, 0.4);
  }
  k.taper("stone", -34, y + 14, 4, 2, 3.4, 1.8, 2.6, 4.4, 0.4);
  // The tower itself, on the land side.
  k.box("stone", 22, y - 1, 4, 32, 4.4, 31, 0.8);
  k.box("wall", 21, y + 2, 4, 25, 40, 25, 0.8);
  for (const h of [16, 29]) k.box("stone", 21, y + h, 4, 26.4, 1.6, 26.4, 0.4);
  for (const t of [0, 90, 180, 270])
    k.at(
      21,
      0,
      4,
      () => {
        // A long balcony on three arches, windows above and below.
        k.box("stone", 0, y + 18.4, 13.4, 17, 1.6, 4, 0.4);
        k.slab("wall", 0, y + 19.8, 14.4, square(16.4, 9.4), 1.4, {
          holes: [-5.2, 0, 5.2].map((x) => shift(round(3.6, 6.4, 5), x, 1.6)),
          bevel: 0.25,
        });
        k.box("dark", 0, y + 20, 12.7, 15, 8, 0.6, 0.1);
        k.taper("own", 0, y + 28.8, 13.8, 18, 5.4, 16, 1.6, 2.6, 0.4);
        for (const x of [-6, 6])
          k.pane("glass", x, y + 7, 12.5, round(3.4, 6.4, 5), 0, 0.25);
        if (t === 90)
          k.pane("dark", 0, y + 3.4, 12.5, round(5.4, 10, 6), 0, 0.3);
        for (const x of [-5.4, 0, 5.4])
          k.pane("glass", x, y + 32.6, 12.5, round(3, 5.6, 5), 0, 0.25);
        for (const x of [-8, -2.7, 2.7, 8])
          k.taper("wall", x, y + 43.4, 12.4, 3.8, 2.2, 3, 2, 4, 0.35);
      },
      t,
    );
  k.box("stone", 21, y + 41.4, 4, 28, 2.4, 28, 0.6);
  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ])
    turret(21 + sx * 12.6, 4 + sz * 12.6, y + 41.6, 2.9, 8);
  k.box("wall", 21, y + 43, 4, 15, 9, 15, 0.6);
  k.box("stone", 21, y + 51.6, 4, 16.6, 1.6, 16.6, 0.4);
  k.taper("own", 21, y + 53, 4, 15, 15, 3, 3, 6, 0.6);
  k.flag(21, y + 58.4, 4, 11, 8);
  boat(k, -36.4, y - 0.6, 20.4, 0, 0.6);
}
