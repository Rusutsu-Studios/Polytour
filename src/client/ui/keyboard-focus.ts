import { somethingOpen } from "./skip-key.js";

/**
 * The keys that walk through a page. The zoom keys of the board are not among
 * them: they answer without any focus, as long as the mouse is over the board.
 */
const WALKING_KEYS: ReadonlySet<string> = new Set(["Tab", "Enter", " "]);

let byKeyboard = false;

/** Follows whether the last thing pressed was a key or the pointer. */
export function followKeyboard(page: EventTarget): () => void {
  const pressed = (event: Event) => {
    if (WALKING_KEYS.has((event as KeyboardEvent).key)) byKeyboard = true;
  };
  const pointed = () => {
    byKeyboard = false;
  };
  page.addEventListener("keydown", pressed, true);
  page.addEventListener("pointerdown", pointed, true);
  return () => {
    byKeyboard = false;
    page.removeEventListener("keydown", pressed, true);
    page.removeEventListener("pointerdown", pointed, true);
  };
}
if (typeof window !== "undefined") followKeyboard(window);

/** The arrows of a remote control walk too, but only on a television. */
export const startWalking = () => {
  byKeyboard = true;
};
/** Whether somebody walks through the page with the keyboard right now. */
export const walksByKeyboard = () => byKeyboard;

/**
 * Hands the focus to `target` when nothing holds it any more, for somebody who
 * plays by keyboard. A menu, a field or a button that has it keeps it, and a
 * mouse player never sees it move. `place` is where the focus only waits.
 */
export function catchFocus(
  target: HTMLElement | null | undefined,
  place: HTMLElement | null = null,
) {
  const held = document.activeElement;
  const free = held === null || held === document.body || held === place;
  if (byKeyboard && target && target !== held && free && !somethingOpen())
    target.focus();
}
