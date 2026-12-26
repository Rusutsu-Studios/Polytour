import { type Direction, oneOfEach, paintersOrder } from "./painters-order.js";
import { seeThroughOrder } from "./see-through-order.js";

// Runs beside the page: see `Painter`.

export type PainterJob = {
  readonly id: number;
  /** All that is known of each corner, its place first. */
  readonly figures: readonly {
    readonly array: Float32Array;
    readonly itemSize: number;
  }[];
  /** Three corners for each triangle, when the mesh lists them; else as they come. */
  readonly corners: Uint32Array | null;
  readonly eyes: readonly Direction[];
  readonly doubleSided: boolean;
  /** What never shows comes first, and is counted: see `seeThroughOrder`. */
  readonly seeThrough: boolean;
};
export type PainterAnswer = {
  readonly id: number;
  /** How many corners, from the first one, are those of triangles that never show. */
  readonly hidden: number;
  /** The corners of the triangles, in their order. */
  readonly corners: Uint32Array<ArrayBuffer>;
};

self.addEventListener("message", ({ data }: MessageEvent<PainterJob>) => {
  const { id, figures, eyes, doubleSided, seeThrough } = data;
  const [{ array: position }] = figures;
  const corners =
    data.corners ??
    oneOfEach(
      Uint32Array.from({ length: position.length / 3 }, (_, corner) => corner),
      figures,
    );
  const shape = { position, corners, eyes, doubleSided };
  const { order, hidden } = seeThrough
    ? seeThroughOrder(shape)
    : { order: paintersOrder(shape), hidden: 0 };
  const answer: PainterAnswer = {
    id,
    hidden: hidden * 3,
    corners: Uint32Array.from(
      { length: order.length * 3 },
      (_, at) => corners[order[Math.floor(at / 3)] * 3 + (at % 3)],
    ),
  };
  self.postMessage(answer, { transfer: [answer.corners.buffer] });
});
