import { addAfterEffect, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import type { PublicState } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import type { AmbientLife } from "./ambient.js";

/** Ambient life renders at this rate between game animations. */
const AMBIENT_FRAME_MS = 1000 / 30;
/** A frame that takes longer than the time between two: the computer cannot follow. */
const SLOW_FRAME_MS = 40;
/** The longest step of one frame: life goes on after a stop, it never catches up. */
const LONGEST_STEP_S = 0.1;

/** Whether the page is on screen. */
function useVisible() {
  const [visible, setVisible] = useState(
    () => document.visibilityState !== "hidden",
  );
  useEffect(() => {
    const changed = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", changed);
    return () => document.removeEventListener("visibilitychange", changed);
  }, []);
  return visible;
}

/** Whether a dialog lies over the page: the settings, the help, the changelog. */
function useDialogOpen(watched: boolean) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!watched) return;
    const look = () => setOpen(document.querySelector("dialog[open]") !== null);
    const changes = new MutationObserver(look);
    changes.observe(document.body, {
      subtree: true,
      childList: true,
      attributeFilter: ["open"],
    });
    look();
    return () => changes.disconnect();
  }, [watched]);
  return watched && open;
}

/**
 * Asks for frames at the ambient rate, and never for one while the last is still
 * being drawn. A computer that cannot follow rests as long as it drew, so that
 * decor never takes the page from the player. Returns how to stop.
 */
function keepDrawing(gl: WebGL2RenderingContext, invalidate: () => void) {
  let drawing: WebGLSync | null = null;
  let begun = 0;
  let restUntil = 0;
  // The page moves on as soon as a frame is sent; the fence says when it is drawn.
  const watch = addAfterEffect(() => {
    if (drawing) return;
    begun = performance.now();
    drawing = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  });
  const timer = window.setInterval(() => {
    const now = performance.now();
    if (drawing) {
      if (gl.getSyncParameter(drawing, gl.SYNC_STATUS) === gl.UNSIGNALED)
        return;
      gl.deleteSync(drawing);
      drawing = null;
      const took = now - begun;
      if (took > SLOW_FRAME_MS) restUntil = now + took;
    }
    if (now >= restUntil) invalidate();
  }, AMBIENT_FRAME_MS);
  return () => {
    window.clearInterval(timer);
    watch();
    gl.deleteSync(drawing);
  };
}

/**
 * The board's idle life: the town's traffic and rides, the stadium's trophy and
 * the airport. It plays during a match, and the same on the empty board of the
 * home page and the lobby. It holds its breath, where it stands, while the match
 * is paused, a dialog covers that empty board, or the tab is hidden; low graphics
 * and reduced motion have none. While it plays, this one driver keeps the
 * demand-rendered canvas ticking for every ambient component.
 */
export function useAmbientLife({
  state,
  preview = false,
  lowGraphics = false,
}: {
  state: PublicState | null;
  preview?: boolean;
  lowGraphics?: boolean;
}): AmbientLife {
  // The room's own pause: a view held in the middle of a roll knows none yet.
  const { reducedMotion, serverState } = useDirector();
  const { gl, invalidate } = useThree();
  const visible = useVisible();
  const covered = useDialogOpen(preview);
  const alive = !reducedMotion && !lowGraphics;
  const free =
    visible &&
    (preview
      ? !covered
      : state?.status === "active" && serverState?.pause?.kind !== "paused");
  const pace = !alive ? "still" : free ? "playing" : "held";
  const clock = useMemo(() => ({ seconds: 0 }), []);
  // Before the decor reads it: a negative priority goes first.
  useFrame((_, delta) => {
    if (pace === "playing") clock.seconds += Math.min(delta, LONGEST_STEP_S);
  }, -1);
  useEffect(() => {
    if (pace !== "playing") {
      // One last frame: held where everything stands, or in the still pose.
      invalidate();
      return;
    }
    return keepDrawing(gl.getContext() as WebGL2RenderingContext, invalidate);
  }, [pace, gl, invalidate]);
  return useMemo(() => ({ alive, clock }), [alive, clock]);
}
