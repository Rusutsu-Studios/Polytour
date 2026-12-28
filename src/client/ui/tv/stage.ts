/**
 * Every television page is laid out for a window of 1280 by 720, then enlarged
 * to the one it has: whatever the television, its words keep the same share of
 * the screen, large enough to be read from the sofa. Smart televisions often
 * have a window of 960 by 540.
 */
export const TV_STAGE = { width: 1280, height: 720 } as const;
/** The window whose layout the trays keep: they are read from closer. */
const TRAY_STAGE = { width: 1670, height: 940 } as const;

const share = (
  width: number,
  height: number,
  stage: { readonly width: number; readonly height: number },
) => Math.min(width / stage.width, height / stage.height);

/** What a window this size enlarges the pages and the players' cards by. */
export function tvZoom(width: number, height: number): number {
  return Math.min(4, Math.max(0.5, share(width, height, TV_STAGE)));
}

/**
 * The trays only open for somebody who plays on this very computer, a mouse in
 * the hand: they keep the size they have in a normal match on the same window.
 */
export function trayZoom(width: number, height: number): number {
  const zoom = tvZoom(width, height);
  return zoom < 1
    ? zoom
    : Math.min(4, Math.max(1, share(width, height, TRAY_STAGE)));
}

/** Draws the page for a television until the returned function is called. */
export function setTvStage(): () => void {
  const root = document.documentElement;
  const measure = () => {
    const { innerWidth, innerHeight } = window;
    root.style.setProperty(
      "--tv-zoom",
      tvZoom(innerWidth, innerHeight).toFixed(4),
    );
    root.style.setProperty(
      "--tv-tray-zoom",
      trayZoom(innerWidth, innerHeight).toFixed(4),
    );
  };
  measure();
  root.dataset.tv = "true";
  window.addEventListener("resize", measure);
  return () => {
    window.removeEventListener("resize", measure);
    delete root.dataset.tv;
    root.style.removeProperty("--tv-zoom");
    root.style.removeProperty("--tv-tray-zoom");
  };
}
