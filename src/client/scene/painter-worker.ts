import { type Direction, oneOfEach, paintersOrder } from "./painters-order.js";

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
};
export type PainterAnswer = {
  readonly id: number;
  /** The corners of the triangles, in their order. */
  readonly corners: Uint32Array<ArrayBuffer>;
};

self.addEventListener("message", ({ data }: MessageEvent<PainterJob>) => {
  const { id, figures, eyes, doubleSided } = data;
  const [{ array: position }] = figures;
  const corners =
    data.corners ??
    oneOfEach(
      Uint32Array.from({ length: position.length / 3 }, (_, corner) => corner),
      figures,
    );
  const order = paintersOrder({ position, corners, eyes, doubleSided });
  const answer: PainterAnswer = {
    id,
    corners: Uint32Array.from(
      { length: order.length * 3 },
      (_, at) => corners[order[Math.floor(at / 3)] * 3 + (at % 3)],
    ),
  };
  self.postMessage(answer, { transfer: [answer.corners.buffer] });
});
