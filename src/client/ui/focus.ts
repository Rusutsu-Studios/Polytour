import { useEffect } from "react";

/** What the player has to answer over the board: first the button that is there. */
const ACTIONS = [
  ".match-end-panel .button",
  ".decision-compact .button",
  ".corner-sheet select",
  ".sale-tile-quote",
  ".flat-board [data-sale='true']",
  ".corner-sheet .button",
];
/** The board itself: zoom keys work from it, and the tools come next. */
const BOARD = ".canvas-layer[tabindex]";

/** The last thing the player touched was a pointer, not a key. */
let byPointer = false;
/** Answers that held the focus and were not given: a moment may interrupt them. */
const waiting = new WeakSet<Element>();
/** One of them is gone: the answer that comes back after the moment takes it. */
let owed = false;

function focusFirst(selectors: readonly string[]): boolean {
  for (const selector of selectors) {
    // A button that only explains why it waits is no answer.
    const target = document.querySelector<HTMLElement>(
      `${selector}:not([aria-disabled="true"])`,
    );
    target?.focus({ preventScroll: true });
    if (!target || document.activeElement !== target) continue;
    if (target.matches(ACTIONS.join())) owed = false;
    return true;
  }
  return false;
}

const isFree = () => {
  const { activeElement } = document;
  return (
    !activeElement ||
    activeElement === document.body ||
    activeElement.matches(BOARD)
  );
};

/** The current answer, or the board when there is nothing to answer. */
export const focusHome = () => focusFirst([...ACTIONS, BOARD]);

/**
 * Gives focus back to where it was before a dialog. A drawer that was hidden
 * under the dialog is only shown again in the next frame. When that control is
 * gone, the current answer takes the focus, never the page itself.
 */
export function restoreFocus(previous: HTMLElement | null) {
  const known =
    previous?.isConnected &&
    previous !== document.body &&
    !previous.matches(":disabled");
  if (known) {
    previous.focus();
    if (document.activeElement === previous) return;
  }
  requestAnimationFrame(() => {
    const { activeElement } = document;
    if (activeElement && activeElement !== document.body) return;
    if (known) previous.focus();
    if (document.activeElement === document.body) focusHome();
  });
}

/**
 * When the player has something to answer and holds no other control, that
 * answer takes the focus, so a whole game can be played on the keys. A player
 * on the mouse keeps the board: its zoom keys go on working under the pointer.
 * An answer that held the focus before a moment has it again after.
 */
export function useAnswerFocus(answer: string | null) {
  useEffect(() => {
    if (answer && (owed || !byPointer) && isFree()) focusFirst(ACTIONS);
  }, [answer]);
}

/** When the control in use goes away, the focus never falls back to the page. */
export function useKeptFocus() {
  useEffect(() => {
    let last: Element | null = null;
    const pointer = ({ target }: PointerEvent) => {
      byPointer = true;
      // Continuing past a moment is no choice of another place.
      if (target instanceof Element && !target.closest("dialog")) owed = false;
    };
    const given = ({ target }: MouseEvent) => {
      const answer =
        target instanceof Element && target.closest(ACTIONS.join());
      if (answer) waiting.delete(answer);
    };
    const key = () => {
      byPointer = false;
    };
    /** The control in use has left the page, perhaps under a dialog just opened. */
    const gone = () => {
      if (!last || last.isConnected) return false;
      if (waiting.has(last)) owed = true;
      return true;
    };
    const enter = ({ target }: FocusEvent) => {
      gone();
      last = target instanceof Element ? target : null;
      if (last?.matches(ACTIONS.join())) waiting.add(last);
    };
    const lost = new MutationObserver(() => {
      if (!gone()) return;
      last = null;
      // What replaces it may take the focus in this same frame.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body)
          focusFirst(byPointer ? [BOARD] : [...ACTIONS, BOARD]);
      });
    });
    lost.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("click", given, true);
    document.addEventListener("focusin", enter);
    return () => {
      lost.disconnect();
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("click", given, true);
      document.removeEventListener("focusin", enter);
    };
  }, []);
}
