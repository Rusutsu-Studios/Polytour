import { type CSSProperties, useLayoutEffect, useState } from "react";
import { type BoardWindow, boardAside, type SheetDock } from "./sheet-dock.js";

function measure(): BoardWindow {
  const ui = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue("--ui-zoom"),
  );
  return {
    width: window.innerWidth,
    height: window.innerHeight,
    ui: Number.isFinite(ui) ? ui : 1,
  };
}

/** The stage's own variables: BoardScene.css moves the board with them. */
export function useBoardAside(dock: SheetDock | null): CSSProperties {
  const [view, setView] = useState(measure);
  useLayoutEffect(() => {
    const update = () => setView(measure());
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const { x, y, scale } = boardAside(view, dock);
  return {
    "--aside-x": `${Math.round(x)}px`,
    "--aside-y": `${Math.round(y)}px`,
    "--aside-scale": scale,
  } as CSSProperties;
}
