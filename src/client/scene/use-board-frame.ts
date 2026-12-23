import gsap from "gsap";
import { type RefObject, useLayoutEffect, useMemo, useRef } from "react";
import { SHEET_MOTION } from "../ui/sheet-motion.js";
import type { BoardInsets, BoardPan } from "./board-framing.js";

/** The free part of the window, and the pan that keeps a space in it. */
export type BoardFrame = BoardInsets & BoardPan;
export type BoardFrameSource = {
  /** The frame on screen now; it changes in place while the board moves. */
  readonly current: Readonly<BoardFrame>;
  subscribe: (redraw: () => void) => () => void;
};

/**
 * Moves the camera frame when a sheet opens or closes, so the picture always
 * fills the window. The renderer and the price tags on the lots read the same
 * frame; React does not render the scene again for each step.
 */
export function useBoardFrame(
  { top, right, bottom, left, x, y }: BoardFrame,
  {
    layer,
    instant,
    size,
  }: {
    layer: RefObject<HTMLElement | null>;
    instant: boolean;
    /** The window: a new size is followed at once. */
    size: string;
  },
): BoardFrameSource {
  const source = useMemo(() => {
    const listeners = new Set<() => void>();
    return {
      current: { top: 0, right: 0, bottom: 0, left: 0, x: 0, y: 0 },
      subscribe(redraw: () => void) {
        listeners.add(redraw);
        return () => {
          listeners.delete(redraw);
        };
      },
      redraw() {
        for (const listener of listeners) listener();
      },
    };
  }, []);
  // What stands under the board follows it: how far its middle is from the
  // middle of the window, in screen pixels.
  useLayoutEffect(() => {
    const { style } = document.documentElement;
    style.setProperty("--board-shift", `${(left - right) / 2}px`);
    return () => {
      style.removeProperty("--board-shift");
    };
  }, [left, right]);
  const framed = useRef<string | null>(null);
  useLayoutEffect(() => {
    const target = { top, right, bottom, left, x, y };
    const moving = (value: boolean) => {
      if (layer.current) layer.current.dataset.boardMoving = String(value);
    };
    const settle = () => {
      Object.assign(source.current, target);
      moving(false);
      source.redraw();
    };
    if (instant || framed.current !== size) {
      framed.current = size;
      settle();
      return;
    }
    const keys = Object.keys(target) as (keyof BoardFrame)[];
    if (keys.every((key) => Math.abs(source.current[key] - target[key]) < 1e-3))
      return settle();
    moving(true);
    const tween = gsap.to(source.current, {
      ...target,
      duration: SHEET_MOTION.duration,
      ease: SHEET_MOTION.ease,
      onUpdate: source.redraw,
      onComplete: settle,
    });
    return () => {
      tween.kill();
    };
  }, [source, layer, instant, size, top, right, bottom, left, x, y]);
  return source;
}
