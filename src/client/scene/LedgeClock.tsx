import { useEffect, useMemo } from "react";
import MatchClock from "../ui/MatchClock.js";
import type { MatchClockState } from "../ui/match-clock.js";
import { type LedgeView, ledgeOnPage } from "./time-ledge.js";
import "./LedgeClock.css";

/**
 * The time left, printed on the ledge at the board's front corner. It is page
 * text laid on that face with the scene's own projection, like the prices of a
 * forced sale: sharp at every zoom and graphics level, found by screen readers,
 * and the board does not render for each second.
 */
export default function LedgeClock({
  clock,
  width,
  height,
  zoom,
  pan,
  orientation,
  scale,
  ui,
  onShown,
}: LedgeView & {
  clock: MatchClockState;
  /** Tells whether the ledge is on screen; the page shows the time otherwise. */
  onShown?: (shown: boolean) => void;
}) {
  const style = useMemo(() => {
    const place = ledgeOnPage({
      width,
      height,
      zoom,
      pan,
      orientation,
      scale,
      ui,
    });
    if (!place) return null;
    const { matrix, ...box } = place;
    return {
      ...box,
      transform: `translate(-50%, -50%) matrix(${matrix
        .map((value) => value.toFixed(4))
        .join(", ")}, 0, 0)`,
    };
  }, [width, height, zoom, pan, orientation, scale, ui]);
  const shown = style !== null;
  useEffect(() => {
    if (width && height) onShown?.(shown);
  }, [shown, width, height, onShown]);
  if (!style) return null;
  return <MatchClock clock={clock} className="ledge-clock" style={style} />;
}
