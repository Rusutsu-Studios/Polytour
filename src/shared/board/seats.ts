/** Every table place. A saved room can offer fewer; see the Worker's places. */
export const SEATS = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export type Seat = (typeof SEATS)[number];

/** The screen corner a place belongs to, and its rank from that corner. */
export type SeatPlace = {
  readonly side: "left" | "right";
  readonly edge: "top" | "bottom";
  /** 0 sits in the corner itself; 1 stands beside it, toward the middle. */
  readonly rank: 0 | 1;
};

/**
 * Places 0 to 3 keep the four corners of every existing room. The next four
 * join them two by two, on opposite corners first, so a table of five or six
 * stays balanced around the board.
 */
export const SEAT_PLACES: Readonly<Record<Seat, SeatPlace>> = {
  0: { side: "left", edge: "bottom", rank: 0 },
  1: { side: "left", edge: "top", rank: 0 },
  2: { side: "right", edge: "top", rank: 0 },
  3: { side: "right", edge: "bottom", rank: 0 },
  4: { side: "left", edge: "bottom", rank: 1 },
  5: { side: "right", edge: "top", rank: 1 },
  6: { side: "left", edge: "top", rank: 1 },
  7: { side: "right", edge: "bottom", rank: 1 },
};

/**
 * Clockwise around the screen, from the bottom-left corner: up the left side,
 * then down the right one. Tables of up to four players read 0, 1, 2, 3.
 */
export const TABLE_ORDER: readonly Seat[] = [0, 4, 6, 1, 2, 5, 7, 3];
