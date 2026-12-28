import { useSyncExternalStore } from "react";

/** A browser preference, independent of the Director's animation playback. */
export const BOARD_ZOOM = { min: 0.8, max: 2, step: 0.1, default: 1 } as const;

/** What CSS grows the pieces around the board by, on this window. */
export function interfaceZoom(): number {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--hud-zoom"),
  );
  return value > 0 ? value : 1;
}

/** The window's size changes it, and so does moving to or from a television. */
function onInterfaceZoom(changed: () => void): () => void {
  const page = new MutationObserver(changed);
  page.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-tv", "style"],
  });
  window.addEventListener("resize", changed);
  return () => {
    page.disconnect();
    window.removeEventListener("resize", changed);
  };
}
/** The same, for a board that has to be framed again when it changes. */
export const useInterfaceZoom = () =>
  useSyncExternalStore(onInterfaceZoom, interfaceZoom);

export function clampBoardZoom(value: number): number {
  if (!Number.isFinite(value)) return BOARD_ZOOM.default;
  return (
    Math.round(Math.min(BOARD_ZOOM.max, Math.max(BOARD_ZOOM.min, value)) * 10) /
    10
  );
}
