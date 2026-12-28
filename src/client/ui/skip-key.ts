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

/** Back on the remotes of televisions, which have no Escape. */
const BACK_KEYS = new Set(["GoBack", "BrowserBack", "XF86Back"]);
/** webOS gives its Back key a number and, in older versions, no name. */
const WEBOS_BACK = 461;

/**
 * Back passes on whatever is read on a television, and so does OK when it has no
 * button to press: a note never takes the focus. What was opened comes first.
 */
export function onRemoteSkip(skip: () => void): () => void {
  const listen = (event: KeyboardEvent) => {
    const back = BACK_KEYS.has(event.key) || event.keyCode === WEBOS_BACK;
    const held = document.activeElement;
    const ok =
      event.key === "Enter" && (held === null || held === document.body);
    if ((!back && !ok) || event.repeat) return;
    if (document.querySelector("dialog[open]:not(.show-dialog), .tool-drawer"))
      return;
    event.preventDefault();
    event.stopPropagation();
    skip();
  };
  window.addEventListener("keydown", listen, { capture: true });
  return () => window.removeEventListener("keydown", listen, { capture: true });
}
