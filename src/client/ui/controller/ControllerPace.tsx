import { useEffect, useSyncExternalStore } from "react";
import { director } from "../../director/director.js";
import { inStep } from "../../net/in-step.js";
import { createPace } from "./pace.js";

const pace = createPace({
  standing: director.getSnapshot,
  revealStarter: () => director.revealStarter(),
  step: inStep,
});

/** What the television is showing, for a phone that has no board. */
export function usePace() {
  return useSyncExternalStore(pace.subscribe, pace.getSnapshot);
}

/**
 * Keeps a controller in step with the television. It stands before the match
 * opens, because the wheel that names the first player is its first event.
 */
export default function ControllerPace() {
  useEffect(() => director.registerPresenter(pace.presenter), []);
  return null;
}
