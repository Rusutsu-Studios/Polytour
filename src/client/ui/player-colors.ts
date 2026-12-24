/**
 * One colour per place: red, blue, yellow and green for the first four, then
 * mint, black, orange and pink. They differ in lightness as well as in hue, also
 * for people who confuse red with green, so half of them carry dark text.
 * On its own, so that tools/pawns can paint the pieces without a browser.
 */
export const PLAYER_COLORS = [
  "#d4141c",
  "#2a5de8",
  "#ffd91a",
  "#137c46",
  "#70e6cf",
  "#21252d",
  "#f7861f",
  "#f67ac8",
] as const;
