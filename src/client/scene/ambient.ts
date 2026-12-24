/** The board's idle life, for every piece of decor that moves by itself. */
export type AmbientLife = {
  /** False on a board without idle life: each piece keeps its tidy still pose. */
  readonly alive: boolean;
  /** How long this board has lived; it stands still while the life is held. */
  readonly clock: { seconds: number };
};

/** Where a piece of decor stands in its movement now. */
export const lifeTime = ({ alive, clock }: AmbientLife) =>
  alive ? clock.seconds : 0;
