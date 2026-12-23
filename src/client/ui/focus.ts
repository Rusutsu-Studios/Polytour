/**
 * Gives focus back to where it was before a dialog. A drawer that was hidden
 * under the dialog is only shown again in the next frame.
 */
export function restoreFocus(previous: HTMLElement | null) {
  if (!previous?.isConnected) return;
  previous.focus();
  if (document.activeElement === previous) return;
  requestAnimationFrame(() => {
    const { activeElement } = document;
    if (!activeElement || activeElement === document.body) previous.focus();
  });
}
