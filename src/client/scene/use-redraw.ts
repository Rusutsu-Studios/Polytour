import { useFrame, useThree } from "@react-three/fiber";
import { useCallback, useRef, useState } from "react";
import { onTelevision } from "../display.js";

/**
 * Whether an animation of the board is drawn at every refresh of the screen. A
 * television keeps to one refresh in two, as before: its graphics card would have twice
 * the work, and none was measured yet. This line is the whole choice.
 */
const drawsEveryRefresh = () => !onTelevision();

/**
 * How an animation asks for a picture, each time it moves something. For anything that
 * moves once, `invalidate` is enough.
 *
 * GSAP moves the pieces at the start of a refresh, before React Three Fiber draws. Fiber
 * has stopped by then, for nobody asked for a picture after the last one, and it only
 * draws at the next refresh: with `invalidate` alone, an animation shows on one refresh
 * in two. Asked for while a picture is being drawn, the next one follows at once. So the
 * board draws one more after the end of an animation, then rests.
 */
export function useRedraw() {
  const invalidate = useThree((state) => state.invalidate);
  const moving = useRef(false);
  const [steady] = useState(drawsEveryRefresh);
  useFrame(() => {
    if (!moving.current) return;
    moving.current = false;
    invalidate();
  });
  return useCallback(() => {
    moving.current = steady;
    invalidate();
  }, [invalidate, steady]);
}
