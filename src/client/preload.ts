import { audioWanted } from "./audio/useGameAudio.js";
import { whenBoardReady } from "./ui/board-ready.js";
import { preloadBuildings } from "./ui/CityIllustration.js";

/** A slow computer may never run smoothly under a living board: long enough. */
const CALM_MS = 3000;
/** The longest a busy page puts off the next download. */
const PATIENCE_MS = 500;

const calm = () =>
  new Promise<unknown>((resolve) => {
    if ("requestIdleCallback" in window)
      requestIdleCallback(resolve, { timeout: PATIENCE_MS });
    else setTimeout(resolve, 200);
  });

const matchView = () => import("./ui/MatchView.js");
/** The code of a match, the most awaited first. */
const CODE: readonly (() => Promise<unknown>)[] = [
  matchView,
  () => import("./ui/board-spots.js"),
  preloadBuildings,
  // The code alone: no sound is fetched or started before a first click.
  async () => audioWanted() && import("./audio/audio.js"),
];

/** As long as a page holds its pictures, the browser never asks for them again. */
const pictures: HTMLImageElement[] = [];

function fetchPicture(url: string) {
  return new Promise<unknown>((resolve) => {
    const image = new Image();
    image.fetchPriority = "low";
    image.onload = resolve;
    // A missing one is asked for again where it is shown.
    image.onerror = resolve;
    image.src = url;
    pictures.push(image);
  });
}

async function fetchMatch() {
  for (const load of CODE) {
    await calm();
    // Without it, what needs the file asks for it again.
    await load().catch(() => {});
  }
  const { MATCH_PICTURES } = await matchView();
  for (const url of MATCH_PICTURES) {
    await calm();
    await fetchPicture(url);
  }
}

let started = false;

/**
 * Quietly fetches what a match needs while the player reads the first page, or
 * plays, so that the match opens at once and each moment has its picture. It
 * starts once the board is drawn and the page is calm, takes one file at a time,
 * and leaves alone a visitor whose browser asks to save data.
 */
export function preloadMatch() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  if (started || connection?.saveData) return;
  started = true;
  whenBoardReady({ calmMs: CALM_MS }, () => {
    // A new version may have replaced the files: everything still loads on use.
    fetchMatch().catch(() => {});
  });
}
