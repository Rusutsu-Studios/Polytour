import { type RefObject, useLayoutEffect, useState } from "react";
import { interfaceZoom } from "../board-view.js";
import { getSettings, useSettings } from "../settings/store.js";

type Spots = typeof import("./board-spots.js");
let spots: Spots | undefined;
let loading: Promise<void> | undefined;

/**
 * The projection shares the 3D board's own code, so it arrives with it. The flat
 * board is measured on the page: a computer that draws nothing else is spared it.
 */
export async function loadBoardSpots(): Promise<void> {
  if (getSettings().graphics === "toaster") return;
  loading ??= import("./board-spots.js")
    .then((loaded) => {
      spots = loaded;
    })
    .catch(() => {
      // Without it the board simply stays where it is.
    });
  return loading;
}

/** Where a space stands inside the still board stage, whatever draws it. */
function findLot(stage: HTMLElement, tile: number) {
  const flat = stage.querySelector<HTMLElement>(".flat-board");
  if (flat) {
    const button = flat.querySelectorAll<HTMLElement>("button")[tile];
    if (!button) return null;
    // From the stage, which may be sliding, and in window pixels whatever zoom
    // the flat board has.
    const still = stage.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    return {
      x: box.left - still.left + box.width / 2,
      right: box.right - still.left,
      bottom: box.bottom - still.top,
      tip: box.top - still.top + 4,
    };
  }
  // Only once it has drawn: without WebGL the flat board takes its place.
  const layer = stage.querySelector<HTMLElement>(
    '.canvas-layer[data-scene-ready="true"]',
  );
  if (!layer || !spots) return null;
  const read = (name: string) => Number(layer.dataset[name] ?? 0) || 0;
  const [top, right, bottom, left] = (layer.dataset.boardRoom ?? "")
    .split(" ")
    .map(Number);
  return spots.lotSpot(tile, {
    width: layer.clientWidth,
    height: layer.clientHeight,
    room: layer.dataset.boardRoom ? { top, right, bottom, left } : null,
    zoom: read("boardZoom") || 1,
    yaw: read("boardYaw"),
    pitch: read("boardPitch"),
    pan: { x: read("boardPanX"), y: read("boardPanY") },
    ui: interfaceZoom(),
  });
}

/**
 * Where a piece stands, as its stylesheet says in `--dock`: at the foot of the
 * window, or beside the board on a phone held sideways. "clear" already leaves
 * the board a room of its own.
 */
function dockOf(piece: HTMLElement) {
  return getComputedStyle(piece).getPropertyValue("--dock").trim();
}

/** Air between a space and what covers the foot of the window. */
const CLEARANCE = 34;
/** On a phone the ribbon of the piece already counts, and height is dear. */
const PHONE_CLEARANCE = 6;
/** Beside the board, the name over the space needs its half as well. */
const SIDE_CLEARANCE = 40;

/**
 * Keeps the spaces of a decision in sight: while `piece` covers the foot of the
 * window, the whole board slides up just enough for the lowest of them to stand
 * clear of it (or sideways, when the piece stands beside the board), and slides
 * back when the decision is over. The picture moves, never the camera, so the
 * player's own framing is left alone.
 *
 * Returns where to pin a marker over the first space, in the pixels of `piece`;
 * a leaving piece keeps its last one.
 */
export function useBoardFocus(
  piece: RefObject<HTMLElement | null>,
  tiles: readonly number[],
  active: boolean,
): { x: number; y: number } | null {
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null);
  const wanted = tiles.join();
  // Another board, drawn elsewhere on the screen: the spaces are found again.
  const flat = useSettings().graphics === "toaster";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `flat` says which board is on screen.
  useLayoutEffect(() => {
    const stage = document.querySelector<HTMLElement>(".board-stage");
    const element = piece.current;
    if (!active || !wanted || !stage || !element) return;
    let current = true;
    // A page that opens on a decision still waits for its board.
    const arrivals = new MutationObserver(() => place());
    arrivals.observe(stage, {
      childList: true,
      subtree: true,
      attributeFilter: ["data-scene-ready"],
    });
    const place = () => {
      if (!current) return;
      const lots = wanted
        .split(",")
        .map((tile) => findLot(stage, Number(tile)))
        .filter((lot) => lot !== null);
      if (lots.length === 0) return;
      arrivals.disconnect();
      const zoom = element.currentCSSZoom ?? 1;
      const dock = dockOf(element);
      const clearance = dock ? PHONE_CLEARANCE : CLEARANCE;
      if (dock === "clear") {
        stage.style.translate = "";
        setSpot({ x: lots[0].x / zoom, y: lots[0].tip / zoom });
        return;
      }
      if (dock === "side") {
        const edge = element.getBoundingClientRect().left - SIDE_CLEARANCE;
        const shift = Math.max(
          0,
          Math.round(Math.max(...lots.map((lot) => lot.right)) - edge),
        );
        stage.style.translate = shift ? `${-shift}px 0` : "";
        setSpot({ x: (lots[0].x - shift) / zoom, y: lots[0].tip / zoom });
        return;
      }
      // Measured where the piece will rest, not where its arrival has it now.
      const arrival = new DOMMatrix(getComputedStyle(element).transform).f;
      const edge =
        element.getBoundingClientRect().top - (arrival + clearance) * zoom;
      const lift = Math.max(
        0,
        Math.round(Math.max(...lots.map((lot) => lot.bottom)) - edge),
      );
      stage.style.translate = lift ? `0 ${-lift}px` : "";
      setSpot({ x: lots[0].x / zoom, y: (lots[0].tip - lift) / zoom });
    };
    if (spots) place();
    else void loadBoardSpots().then(place);
    // Follows the window, and a piece that grows once its text is laid out.
    const watcher = new ResizeObserver(place);
    watcher.observe(stage);
    watcher.observe(element);
    return () => {
      current = false;
      watcher.disconnect();
      arrivals.disconnect();
      stage.style.translate = "";
    };
  }, [piece, wanted, active, flat]);
  return spot;
}
