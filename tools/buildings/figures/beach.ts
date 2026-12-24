import type { Kit, P2, P3 } from "../kit.ts";

/** Still water with round corners, fuller than an oval so all the stilts stand in it. */
const lagoon = (w: number, d: number): P2[] =>
  Array.from({ length: 24 }, (_, i): P2 => {
    const angle = (i / 24) * Math.PI * 2;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    const full = 1 / (x ** 4 + z ** 4) ** 0.25;
    return [(x * full * w) / 2, (z * full * d) / 2];
  });

/**
 * The bungalow of a bought beach: a villa on stilts over a small lagoon, under its
 * owner's roof. The parasol begins just beyond it, on either side.
 */
export function hut(k: Kit) {
  const flat = (build: () => void, y: number) =>
    k.at(0, y, 2, build, [-90, 0, 0]);
  flat(
    () =>
      k.slab("foam", 0, 0, 0, lagoon(51.5, 45.5), 1, {
        bevel: 0.4,
        back: false,
      }),
    0.5,
  );
  flat(
    () =>
      k.slab("water", 0, 0, 0, lagoon(46.5, 40.5), 1, {
        bevel: 0.3,
        back: false,
      }),
    0.9,
  );
  const deck = 9.2;
  for (const x of [-18, 0, 18])
    for (const z of [-14, 12]) {
      k.drum("wood", x, 0.6, z, 1.5, 1.3, deck - 1.4, 7, 0);
      k.drum("foam", x, 1.3, z, 2.3, 2, 0.25, 9, 0);
    }
  k.box("sand", 0, deck - 2.2, -1.5, 42, 2.2, 34, 0.6);
  // Boards of the terrace, and three steps down to the water.
  for (let x = -18; x <= 18; x += 4.5)
    k.box("wood", x, deck - 0.2, 11.6, 0.5, 0.35, 7, 0);
  for (const step of [0, 1, 2])
    k.box(
      "sand",
      -8.5,
      deck - 4.4 - step * 1.8,
      16.8 + step * 2.8,
      9,
      1.8,
      3.4,
      0.4,
    );
  // The cabin.
  const [z, front] = [-4, 7.5];
  k.box("wall", 0, deck, z, 33, 13, 23, 0.7);
  k.box("wall", -8.5, deck, front, 8, 10.6, 0.9, 0.3);
  k.box("wood", -8.5, deck, front + 0.4, 6.2, 9.4, 0.9, 0.3);
  k.ball("gold", -6.4, deck + 4.4, front + 1, 0.55, 6, 4);
  k.box("wall", 5.8, deck + 0.8, front, 16.4, 8.2, 0.9, 0.3);
  for (const x of [2, 9.6])
    k.pane("glass", x, deck + 2, front + 0.3, [
      [-3.3, 0],
      [3.3, 0],
      [3.3, 5.8],
      [-3.3, 5.8],
    ]);
  k.mirror(() => {
    k.box("wall", 16.5, deck + 1.2, z, 0.9, 7.6, 10, 0.3);
    k.pane(
      "glass",
      16.6,
      deck + 2.4,
      z,
      [
        [-4, 0],
        [4, 0],
        [4, 5.2],
        [-4, 5.2],
      ],
      90,
    );
  });
  k.box("wall", 0, deck + 1.2, z - 11.5, 12, 7.6, 0.9, 0.3);
  k.pane(
    "glass",
    0,
    deck + 2.4,
    z - 11.8,
    [
      [-5, 0],
      [5, 0],
      [5, 5.2],
      [-5, 5.2],
    ],
    180,
  );
  // Straw hangs out under two hollow roofs, and a cap closes the ridge.
  const eaves = 21.8;
  k.taper("sand", 0, eaves - 1.6, z, 44.6, 36.6, 43, 35, 2.8, 0.5);
  const straw = (
    y: number,
    w: number,
    d: number,
    h: number,
    ridge: number,
    deep: number,
  ) =>
    k.roof("own", 0, y, z, w, h, d, {
      ridge,
      flat: deep,
      lift: 0.8,
      hollow: 1.12,
      thick: 1.4,
    });
  straw(eaves + 1, 43.4, 35.4, 8.4, 22, 14);
  straw(eaves + 7.8, 28.4, 21.4, 9.4, 12, 2.6);
  k.box("sand", 0, eaves + 16.4, z, 14.8, 2.2, 4.4, 0.7);
  // A surfboard leans on the terrace.
  const board = (
    slot: "own" | "wall",
    wide: number,
    long: number,
    thick: number,
  ) =>
    k.at(
      16,
      11.4,
      15.8,
      () => k.stretch(wide, long, thick, () => k.ball(slot, 0, 0, 0, 1, 12, 8)),
      [-7, 0, 0] as P3,
    );
  board("own", 3.4, 10.6, 1.2);
  board("wall", 0.9, 9.6, 1.42);
}
