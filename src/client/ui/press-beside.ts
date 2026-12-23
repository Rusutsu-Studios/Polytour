import { type MouseEvent, useRef } from "react";

/** What lies over the board and answers for itself. */
const OVER_BOARD =
  ".game-tools, .player-roster, .contextual-action > *, .tool-drawer, .moment-dialog[open]";

const send = (type: string, target: Element, x: number, y: number) =>
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerId: 1,
      pointerType: "mouse",
      isPrimary: true,
    }),
  );

/** The board under a point beside a sheet, unless something covers it there. */
function boardAt(x: number, y: number): Element | null {
  for (const element of document.querySelectorAll(OVER_BOARD)) {
    const box = element.getBoundingClientRect();
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom)
      return null;
  }
  return document.querySelector(".board-stage canvas");
}

/**
 * A sheet about a space is modal, but the board beside it stays bright, so it
 * must answer. A press there is given to the scene, which knows the space
 * under the pointer; the hand shows over the spaces as it does without a sheet.
 */
export function pressBoard(x: number, y: number) {
  const board = boardAt(x, y);
  if (!board) return;
  send("pointerdown", board, x, y);
  send("pointerup", board, x, y);
  send("click", board, x, y);
}

/** Handlers of a modal sheet for what happens on its transparent backdrop. */
export function usePressBeside(onPress: (x: number, y: number) => void) {
  const began = useRef(false);
  const over = useRef(false);
  const beside = (event: MouseEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return false;
    const box = event.currentTarget.getBoundingClientRect();
    return (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    );
  };
  return {
    // A press that starts in the sheet and ends beside it is a slip.
    onPointerDown(event: MouseEvent<HTMLElement>) {
      began.current = beside(event);
    },
    onClick(event: MouseEvent<HTMLElement>) {
      if (began.current && beside(event)) onPress(event.clientX, event.clientY);
      began.current = false;
    },
    onPointerMove(event: MouseEvent<HTMLElement>) {
      const { clientX: x, clientY: y } = event;
      const board = beside(event) ? boardAt(x, y) : null;
      if (board) send("pointermove", board, x, y);
      else if (over.current) {
        const left = document.querySelector(".board-stage canvas");
        if (left) send("pointerleave", left, x, y);
      }
      over.current = board !== null;
    },
  };
}
