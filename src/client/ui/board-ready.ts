/** The match's own board, drawn once, whichever way this device draws it. */
const DRAWN =
  '.board-stage :is(.canvas-layer[data-scene-ready="true"], .flat-board)';
/** A frame slower than this still belongs to the loading of the scene. */
const CALM_FRAME_MS = 60;
const CALM_FRAMES = 3;

/**
 * Calls `ready` once the board is on screen and the page runs smoothly again,
 * or after `limitMs`: an opening played over a loading scene is never seen.
 * Returns how to stop waiting.
 */
export function whenBoardReady(limitMs: number, ready: () => void) {
  let frame = 0;
  const stop = () => {
    clearTimeout(limit);
    cancelAnimationFrame(frame);
    arrivals.disconnect();
  };
  const open = () => {
    stop();
    ready();
  };
  const limit = setTimeout(open, limitMs);
  let last = 0;
  let calm = 0;
  const breathe = () => {
    const now = performance.now();
    calm = now - last < CALM_FRAME_MS ? calm + 1 : 0;
    last = now;
    if (calm >= CALM_FRAMES) open();
    else frame = requestAnimationFrame(breathe);
  };
  const arrivals = new MutationObserver(() => look());
  const look = () => {
    if (!document.querySelector(DRAWN)) return;
    arrivals.disconnect();
    breathe();
  };
  arrivals.observe(document.body, {
    subtree: true,
    childList: true,
    attributeFilter: ["data-scene-ready"],
  });
  look();
  return stop;
}
