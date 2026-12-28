/**
 * The wheel that chooses the first player: its band opens first, then the
 * pointer starts. A phone in front of it waits for both before it says a name.
 */
export const OPENING_MS = 240;

/**
 * The longest a television waits for its board before the wheel. A computer
 * keeps to the time the room reserved, but here the wheel is what everybody came
 * to see, and their phones wait for it.
 */
export const TV_BOARD_WAIT_MS = 8_000;
