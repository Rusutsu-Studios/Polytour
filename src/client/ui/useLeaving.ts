import { usePresence } from "motion/react";
import { type RefObject, useLayoutEffect } from "react";

/** The longest of the `leave-` animations. */
export const LEAVE_MS = 160;

/**
 * True once AnimatePresence has let this piece go. It then stays mounted for
 * the `leave-` animations of its stylesheet and not a frame longer: without
 * one, as with reduced motion, it is gone at once. A leaving piece is only a
 * picture: focus, pointer and identifiers already belong to what comes next.
 * The same decision can come back before its piece is gone, so all of it is
 * undone when the piece is taken back.
 */
export function useLeaving(piece: RefObject<HTMLElement | null>): boolean {
  const [present, remove] = usePresence();
  useLayoutEffect(() => {
    const element = piece.current;
    if (present) return;
    if (!element) {
      remove();
      return;
    }
    // Marked first: a dialog that closed unmarked would vanish for a moment,
    // and everything on it would play its entrance again.
    element.dataset.leaving = "true";
    if (element instanceof HTMLDialogElement) element.close();
    element.inert = true;
    // A drawing keeps its own identifiers: its gradients point at them.
    const named = [...element.querySelectorAll("[id]:not(svg *)")].map(
      (part) => [part, part.id] as const,
    );
    for (const [part] of named) part.removeAttribute("id");
    let current = true;
    const exits = element
      .getAnimations({ subtree: true })
      .filter(
        (animation) =>
          animation instanceof CSSAnimation &&
          animation.animationName.startsWith("leave-"),
      )
      .map((animation) => animation.finished);
    void Promise.allSettled(exits).then(() => {
      if (current) remove();
    });
    return () => {
      current = false;
      delete element.dataset.leaving;
      element.inert = false;
      for (const [part, id] of named) part.id = id;
    };
  }, [present, remove, piece]);
  return !present;
}

const show = (dialog: HTMLDialogElement, modal: boolean) =>
  modal ? dialog.showModal() : dialog.show();

/**
 * A native modal that leaves like any other piece. The dialog closes the
 * moment it is let go, so the page under it answers at once; what remains on
 * screen is its last picture. Without `modal`, what stands over the dialog
 * still answers meanwhile.
 */
export function useModal(
  dialog: RefObject<HTMLDialogElement | null>,
  open = true,
  modal = true,
): boolean {
  const leaving = useLeaving(dialog);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    show(element, modal);
    return () => element.close();
  }, [open, dialog, modal]);
  // Taken back while it was leaving, it is open again.
  useLayoutEffect(() => {
    if (open && !leaving && dialog.current && !dialog.current.open)
      show(dialog.current, modal);
  }, [open, leaving, dialog, modal]);
  return leaving;
}
