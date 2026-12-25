import { useEffect, useState } from "react";

/** How long the buttons stay after the last sign of somebody. */
const IDLE_MS = 6_000;

/**
 * Whether somebody is using the television right now: a key of the remote or a
 * mouse that moves. The buttons only show for them, and lose the focus when they
 * go: OK never presses a button that nobody can see.
 */
export function useAwake(): boolean {
  const [awake, setAwake] = useState(true);
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (visible: boolean) => {
      current = visible;
      setAwake(visible);
    };
    const sleep = () => {
      // An open menu comes back to the button that opened it.
      if (document.querySelector("dialog[open]:not(.decision-popup)"))
        return stay();
      const held = document.activeElement;
      if (held instanceof HTMLElement && held.closest(".tv-bar")) held.blur();
      show(false);
    };
    const stay = () => {
      clearTimeout(timer);
      timer = setTimeout(sleep, IDLE_MS);
      if (!current) show(true);
    };
    const moved = (event: PointerEvent) => {
      // The page moving under a still mouse is not somebody.
      if (event.movementX || event.movementY || event.type === "pointerdown")
        stay();
    };
    stay();
    window.addEventListener("pointermove", moved);
    window.addEventListener("pointerdown", moved);
    window.addEventListener("keydown", stay, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", moved);
      window.removeEventListener("pointerdown", moved);
      window.removeEventListener("keydown", stay, true);
    };
  }, []);
  return awake;
}
