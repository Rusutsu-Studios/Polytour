import { useLayoutEffect } from "react";
import { keepAwake } from "../../wake-lock.js";
import { followRemote } from "./remote-navigation.js";
import { setTvStage } from "./stage.js";
import "./tv.css";

/** Everything a page needs to live on a television, while it is on one. */
export function useTelevision(active: boolean) {
  // Before the paint, and before the board measures the pieces around it.
  useLayoutEffect(() => {
    if (!active) return;
    const stops = [setTvStage(), followRemote(), keepAwake()];
    return () => {
      for (const stop of stops) stop();
    };
  }, [active]);
}
