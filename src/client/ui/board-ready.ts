/** A board drawn once, whichever way this device draws it. */
const DRAWN = ':is(.canvas-layer[data-scene-ready="true"], .flat-board)';
/** The match's own board, not the one of the lobby before it. */
export const MATCH_BOARD = `.board-stage ${DRAWN}`;
/** A frame slower than this still belongs to the loading of the scene. */
const CALM_FRAME_MS = 60;
const CALM_FRAMES = 3;

/**
 * Calls `ready` once a board is on screen and the page runs smoothly again, or
 * after `limitMs` when there is a limit. A computer too slow to run smoothly is
 * given `calmMs` from the board on. Returns how to stop waiting.
 */
export function whenBoardReady(
  {
    board = DRAWN,
    limitMs,
    calmMs = Number.POSITIVE_INFINITY,
  }: { board?: string; limitMs?: number; calmMs?: number },
  ready: () => void,
) {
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
  const limit = limitMs === undefined ? undefined : setTimeout(open, limitMs);
  let since = 0;
  let last = 0;
  let calm = 0;
  const breathe = () => {
    const now = performance.now();
    calm = now - last < CALM_FRAME_MS ? calm + 1 : 0;
    last = now;
    if (calm >= CALM_FRAMES || now - since > calmMs) open();
    else frame = requestAnimationFrame(breathe);
  };
  const arrivals = new MutationObserver(() => look());
  const look = () => {
    if (!document.querySelector(board)) return;
    arrivals.disconnect();
    since = performance.now();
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
