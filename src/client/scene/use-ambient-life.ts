import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import type { PublicState } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import type { AmbientLife } from "./ambient.js";

/** Ambient life renders at this rate between game animations. */
const AMBIENT_FRAME_MS = 1000 / 30;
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
  const { reducedMotion } = useDirector();
  const { invalidate } = useThree();
  const visible = useVisible();
  const covered = useDialogOpen(preview);
  const alive = !reducedMotion && !lowGraphics;
  const free =
    visible &&
    (preview
      ? !covered
      : state?.status === "active" && state.pause?.kind !== "paused");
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
    const timer = window.setInterval(() => invalidate(), AMBIENT_FRAME_MS);
    return () => window.clearInterval(timer);
  }, [pace, invalidate]);
  return useMemo(() => ({ alive, clock }), [alive, clock]);
}
