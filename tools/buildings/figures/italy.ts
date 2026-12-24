import {
  arch,
  base,
  type Kit,
  type P3,
  round,
  shift,
  square,
  TOP,
} from "../kit.ts";

/** A round tower on a sloped foot under a wider crown with battlements. */
function keep(
  k: Kit,
  x: number,
  z: number,
  r: number,
  h: number,
  roof: number,
) {
  k.turn(
    "basalt",
    x,
    TOP,
    z,
    [
      [r + 2.6, 0],
      [r, 8],
      [r, h],
      [r + 1.8, h + 2.4],
      [r + 1.8, h + 5],
      [0, h + 5],
    ],
    14,
  );
  k.turn(
    "stone",
    x,
    TOP + 8,
    z,
    [
      [r, 0],
      [r + 0.8, 0.5],
      [r + 0.8, 1.5],
      [r, 2],
    ],
    14,
    { bevel: 0.2 },
  );
  const count = 9;
  for (let i = 0; i < count; i++)
    k.at(
      x,
      0,
      z,
      () => k.box("basalt", 0, TOP + h + 4.6, r + 0.7, r * 0.36, 3, 2.2, 0.35),
      (360 / count) * i,
    );
  k.turn(
    "own",
    x,
    TOP + h + 5,
    z,
    [
      [r - 0.2, 0],
      [r * 0.5, roof * 0.55],
      [0, roof],
    ],
    14,
    { bevel: 0.3 },
  );
  k.ball("gold", x, TOP + h + roof + 5.8, z, 1, 8, 4);
  for (const turn of [0, 90, 180, 270])
    k.at(
      x,
      0,
      z,
      () =>
        k.pane("dark", 0, TOP + h * 0.6, r - 0.05, round(2.2, 5, 4), 0, 0.2),
      turn,
    );
}

/** A wall along x with battlements, a walk in the owner's colour behind them. */
function curtain(
  k: Kit,
  slot: "sand" | "basalt",
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  merlons: number,
) {
  k.box(slot, x, TOP - 0.4, z, w, h, d, 0.5);
  k.box("wall", x, TOP + h - 2.6, z, w, 1.3, d + 1.2, 0.3);
  k.box("own", x, TOP + h - 0.8, z, w, 1.2, d - 1, 0.3);
  for (const s of [-1, 1])
    for (let i = 0; i < merlons; i++)
      k.box(
        slot,
        x + ((i + 0.5) / merlons - 0.5) * w,
        TOP + h - 0.8,
        z + s * (d / 2 - 0.8),
        (w / merlons) * 0.56,
        3.6,
        1.8,
        0.35,
      );
}

/** The castle by the sea: dark round towers and a white triumphal arch. */
export function naples(k: Kit) {
  base(k, "stone");
  const y = TOP;
  // The great hall behind, under a hipped roof in the owner's colour.
  k.box("sand", 0, y - 0.4, -6.4, 58, 26, 11.4, 0.6);
  k.box("wall", 0, y + 24.6, -6.4, 60, 1.6, 13, 0.4);
  k.taper("own", 0, y + 26, -6.4, 60, 13, 50, 1, 7.4, 0.5);
  k.at(
    0,
    0,
    -6.4,
    () => {
      for (const x of [-18, -9, 0, 9, 18]) {
        k.pane("dark", x, y + 11.6, 5.7, round(3.8, 8.4, 6), 0, 0.3);
        k.slab("wall", x, y + 11.6, 5.8, arch(3.8, 8.4, 0.9, 7), 0.9, {
          bevel: 0.2,
        });
      }
      k.box("basalt", 0, y - 0.4, 5.4, 58, 7, 2.6, 0.7);
    },
    180,
  );
  curtain(k, "sand", 14.6, 11.6, 24, 21, 7, 5);
  for (const s of [-1, 1])
    k.at(0, 0, 0, () => curtain(k, "sand", -4 * s, s * 28.4, 18, 21, 7, 4), 90);
  keep(k, -31.6, 13.6, 7.6, 33, 12.4);
  keep(k, 0.6, 13.6, 7.6, 36, 13);
  keep(k, 31.6, 13.6, 7.6, 33, 12.4);
  keep(k, 32, -7.6, 6.2, 28, 10.4);
  keep(k, -32, -7.6, 6.2, 28, 10.4);
  // The marble gate between its two towers, two arches one above the other.
  const [x, z] = [-15.5, 14.6];
  k.slab("wall", x, y - 0.4, z, square(15.6, 18.4), 9, {
    holes: [shift(round(8, 13.4, 9), 0, 0.8)],
    bevel: 0.6,
  });
  k.box("dark", x, y, z - 1, 8.6, 14, 1, 0.1);
  k.box("wall", x, y + 17.6, z, 17.6, 1.8, 11, 0.5);
  k.slab("wall", x, y + 19, z - 0.4, square(14.6, 13), 7.6, {
    holes: [shift(round(6.4, 9.6, 8), 0, 0.9)],
    bevel: 0.5,
  });
  k.box("glass", x, y + 19.4, z + 0.6, 7, 10, 1, 0.1);
  k.box("wall", x, y + 31.4, z - 0.2, 16.4, 1.7, 9.6, 0.5);
  k.slab("wall", x, y + 32.8, z - 0.6, round(13.4, 7.4, 10), 6.6, {
    bevel: 0.6,
  });
  k.slab("gold", x, y + 34, z + 2.6, round(6, 4.4, 8), 0.9, { bevel: 0.3 });
  k.ball("gold", x, y + 41.4, z - 0.6, 1.5, 10, 6);
  for (const s of [-1, 1]) {
    k.drum("marble", x + s * 6.2, y + 0.6, z + 5, 1.1, 0.95, 16.6, 10, 0.2);
    k.drum("marble", x + s * 5.4, y + 19.6, z + 3.9, 0.9, 0.8, 11.6, 10, 0.2);
  }
  // Banners in the owner's colour on the wall by the sea gate.
  for (const bx of [10.4, 15.4, 20.4])
    k.slab(
      "own",
      bx,
      y + 5.4,
      15.6,
      [
        [-1.7, 2.2],
        [0, 0],
        [1.7, 2.2],
        [1.7, 11.8],
        [-1.7, 11.8],
      ],
      1,
      { bevel: 0.25 },
    );
  k.palm(9.4, 21, y, 13, 0.6);
  k.palm(21, 21.4, y, 11, 0.55);
}

const BAYS = 24;
/** Bays from the middle of the back to where the high wall slopes, and ends. */
const WHOLE = 4;
const BROKEN = 9;
/** Half the length and half the depth of an oval. */
type Oval = readonly [length: number, depth: number];

/** Turns between the bays of an oval, from the back (0) over +x, equally wide. */
const turns = ([length, depth]: Oval, count: number) => {
  const steps = 2880;
  const run = [0];
  const at = (step: number) => {
    const turn = (step / steps) * Math.PI * 2;
    return [length * Math.sin(turn), depth * Math.cos(turn)];
  };
  for (let step = 1; step <= steps; step++) {
    const [[x, z], [fromX, fromZ]] = [at(step), at(step - 1)];
    run.push(run[step - 1] + Math.hypot(x - fromX, z - fromZ));
  }
  return Array.from({ length: count }, (_, i) => {
    const step = run.findIndex((v) => v >= (i / count) * run[steps] - 1e-9);
    return (step / steps) * Math.PI * 2;
  });
};

/** The round arena: a whole ring, and a higher wall that slopes down to it. */
export function rome(k: Kit) {
  base(k, "own");
  const [cx, cz] = [-2, 4];
  const outer: Oval = [24.4, 18.6];
  const back: Oval = [22, 16.2];
  const floor: Oval = [11.6, 7.8];
  const foot = TOP - 1;
  const storey = 8.2;
  const low = foot + storey * 2 + 1.2;
  const high = foot + storey * 3 + 8;
  const split = 3;
  const table = turns(outer, BAYS * split);
  /** The point of an oval before a column, counted from the back. */
  const on = ([length, depth]: Oval, column: number, y: number): P3 => {
    const turn = table[(column + BAYS * split * 2) % (BAYS * split)];
    return [cx + length * Math.sin(turn), y, cz - depth * Math.cos(turn)];
  };
  /** Columns run counterclockwise seen from above, so from high to low. */
  const ring = (
    from: number,
    to: number,
    profile: (bay: number) => readonly (readonly [Oval, number])[],
  ) => {
    const list: P3[][] = [];
    for (let column = to * split; column >= from * split; column--)
      list.push(
        profile(column / split).map(([oval, y]) => on(oval, column, y)),
      );
    return list;
  };
  const whole = (
    profile: (bay: number) => readonly (readonly [Oval, number])[],
  ) => ring(0, BAYS - 1 / split, profile);
  const grow = ([length, depth]: Oval, by: number): Oval => [
    length + by,
    depth + by,
  ];
  // The step it stands on, then the ring with its rows of seats inside.
  k.skin(
    "stone",
    whole(() => [
      [grow(outer, 0.9), TOP - 2],
      [grow(outer, 0.9), TOP + 0.5],
      [grow(outer, 0.6), TOP + 0.8],
      [outer, TOP + 0.8],
    ]),
    { closed: true },
  );
  k.skin(
    "sand",
    whole(() => [
      [outer, foot],
      [outer, low - 0.5],
      [grow(outer, -0.5), low],
    ]),
    { closed: true },
  );
  k.skin(
    "wall",
    whole(() => [
      [grow(outer, -0.5), low],
      [grow(back, 0.3), low],
    ]),
    { closed: true },
  );
  const rows = 5;
  const sunk = TOP + 4.6;
  k.skin(
    "wall",
    whole(() => {
      const steps: [Oval, number][] = [];
      for (let i = 0; i < rows; i++) {
        const width = (t: number): Oval => [
          back[0] + 0.3 + (floor[0] - back[0]) * t,
          back[1] + 0.3 + (floor[1] - back[1]) * t,
        ];
        const y = low + (sunk - low) * (i / rows);
        steps.push([width((i + 0.12) / rows), y]);
        steps.push([
          width((i + 0.3) / rows),
          low + (sunk - low) * ((i + 1) / rows),
        ]);
      }
      return [[grow(back, 0.3), low], ...steps, [floor, sunk]];
    }),
    { closed: true },
  );
  k.skin(
    "own",
    whole(() => [
      [grow(floor, 0.4), sunk + 0.1],
      [[0.01, 0.01], sunk + 0.1],
    ]),
    { closed: true },
  );
  k.at(cx, sunk + 0.1, cz, () =>
    k.stretch(1.4, 1, 1, () => k.drum("gold", 0, 0, 0, 2.7, 2.7, 0.5, 16, 0.2)),
  );
  // The high wall round the back, in later masonry where it breaks off.
  const crest = (bay: number) => {
    const past = Math.max(0, Math.abs(bay) - WHOLE) / (BROKEN - WHOLE);
    return high + (low - high) * past;
  };
  k.skin(
    "sand",
    ring(-BROKEN, BROKEN, (bay) => [
      [outer, low - 0.6],
      [outer, Math.max(low - 0.5, crest(bay) - 0.5)],
      [grow(outer, -0.5), crest(bay)],
    ]),
  );
  k.skin(
    "wall",
    ring(-BROKEN, BROKEN, (bay) => [
      [grow(outer, -0.5), crest(bay)],
      [back, crest(bay)],
    ]),
  );
  k.skin(
    "iron",
    ring(-BROKEN, BROKEN, (bay) => [
      [back, crest(bay)],
      [back, low - 0.2],
    ]),
  );
  // The owner's crest on the whole part, and the sails that shade the seats.
  k.skin(
    "own",
    ring(-WHOLE, WHOLE, () => [
      [grow(outer, 0.5), high - 1],
      [grow(outer, 0.5), high + 0.7],
      [grow(outer, 0.1), high + 1.1],
      [grow(back, -0.1), high + 1.1],
      [grow(back, -0.5), high + 0.7],
      [grow(back, -0.5), high - 1],
    ]),
    { caps: true },
  );
  for (let bay = -WHOLE; bay < WHOLE; bay++)
    k.skin(
      bay % 2 ? "own" : "deep",
      ring(bay, bay + 1, (at) => {
        const sag = 0.7 * (1 - (2 * (at - bay) - 1) ** 2);
        return [
          [[15.4, 10.6], high - 8.6 - sag],
          [[15.2, 10.4], high - 7.9 - sag],
          [[18.6, 13.2], high - 4.4 - sag],
          [grow(back, 0.2), high + 0.4 - sag * 0.4],
        ].reverse() as [Oval, number][];
      }),
    );
  // Ledges between the storeys.
  const ledge = (y: number): [Oval, number][] => [
    [outer, y - 0.6],
    [grow(outer, 0.8), y],
    [grow(outer, 0.8), y + 0.7],
    [grow(outer, 0.4), y + 1],
    [outer, y + 1],
  ];
  for (const y of [foot + storey + 0.2, low - 1])
    k.skin(
      "wall",
      whole(() => ledge(y)),
      { closed: true },
    );
  k.skin(
    "wall",
    ring(-WHOLE, WHOLE, () => ledge(low + storey + 0.2)),
    { caps: true },
  );
  // An arch in each bay of each storey.
  const window = (bay: number, y: number) => {
    const column = (bay + 0.5) * split;
    const [a, b] = [Math.floor(column), Math.ceil(column)].map((c) =>
      on(outer, c, 0),
    );
    const turn = Math.atan2(-(b[2] - a[2]), b[0] - a[0]) + Math.PI;
    k.pane(
      "dark",
      (a[0] + b[0]) / 2,
      y,
      (a[2] + b[2]) / 2,
      round(3.5, 5.9, 6),
      (turn * 180) / Math.PI,
      0.16,
    );
  };
  for (let bay = 0; bay < BAYS; bay++) {
    window(bay, TOP + 1);
    window(bay, foot + storey + 1.4);
  }
  for (let bay = -WHOLE; bay < WHOLE; bay++) window(bay, low + 0.6);
  // The small arch of triumph on one side, umbrella pines on the other.
  const x = 33.4;
  k.slab("sand", x, TOP - 0.4, 10, square(12.4, 13), 6.4, {
    holes: [shift(round(5, 9.4, 7), 0, 0.8)],
    bevel: 0.5,
  });
  k.box("wall", x, TOP + 12.2, 10, 14, 1.4, 8, 0.4);
  k.box("sand", x, TOP + 13.4, 10, 11.8, 3, 6, 0.5);
  k.box("wall", x, TOP + 16, 10, 13, 1.1, 7.2, 0.4);
  k.parasol(-33.6, -4, TOP - 0.4, 19);
  k.parasol(-32, 15.4, TOP - 0.4, 16);
}
