/** What a player opened over the board. */
const OPENED =
  "dialog[open], .tool-drawer, :popover-open:not([role='tooltip'])";

/** Whether the player is busy with something else than the board. */
export const somethingOpen = () => document.querySelector(OPENED) !== null;

/**
 * Escape passes on an event that is not a dialog of its own. What the player
 * opened closes first. Returns how to stop listening.
 */
export function onSkipKey(skip: () => void): () => void {
  const listen = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || somethingOpen()) return;
    event.stopPropagation();
    skip();
  };
  window.addEventListener("keydown", listen, { capture: true });
  return () => window.removeEventListener("keydown", listen, { capture: true });
}
