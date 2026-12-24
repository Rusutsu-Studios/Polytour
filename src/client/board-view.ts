/** A browser preference, independent of the Director's animation playback. */
export const BOARD_ZOOM = { min: 0.8, max: 2, step: 0.1, default: 1 } as const;

/** What CSS grows the pieces around the board by, on this window. */
export function interfaceZoom(): number {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--hud-zoom"),
  );
  return value > 0 ? value : 1;
}

export function clampBoardZoom(value: number): number {
  if (!Number.isFinite(value)) return BOARD_ZOOM.default;
  return (
    Math.round(Math.min(BOARD_ZOOM.max, Math.max(BOARD_ZOOM.min, value)) * 10) /
    10
  );
}
