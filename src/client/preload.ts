import { isAppleTouch } from "./audio/apple-sound.js";
import { audioWanted } from "./audio/useGameAudio.js";
import { getSettings } from "./settings/store.js";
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

let view: Promise<typeof import("./ui/MatchView.js")> | undefined;
/**
 * The match's own interface, asked for once. A browser never asks again for a
 * module it could not fetch, and a second try can find one without its styles:
 * only a new page repairs that.
 */
export function loadMatchView() {
  view ??= import("./ui/MatchView.js");
  return view;
}

let lost = false;
/** Whether something else of the match was lost on the way: sounds, buildings. */
export const matchFilesLost = () => lost;

/** Nothing is asked for without a network: what fails then is lost for the page. */
const online = () =>
  new Promise<unknown>((resolve) => {
    if (navigator.onLine === false)
      window.addEventListener("online", resolve, { once: true });
    else resolve(null);
  });

/** The code alone: no sound is fetched or started before a first click. */
const loadSounds = async () =>
  audioWanted() &&
  Promise.all([
    import("./audio/audio.js"),
    isAppleTouch(navigator) && import("./audio/web-audio.js"),
  ]);

/** The code of a match, the most awaited first. */
const CODE: readonly (() => Promise<unknown>)[] = [
  loadMatchView,
  async () =>
    getSettings().graphics !== "toaster" && import("./ui/board-spots.js"),
  preloadBuildings,
  loadSounds,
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

async function fetchCode(code: readonly (() => Promise<unknown>)[]) {
  for (const load of code) {
    await calm();
    await online();
    // See `useMatchView` for what a match does about it.
    await load().catch(() => {
      lost = true;
    });
  }
}

async function fetchMatch() {
  await fetchCode(CODE);
  const { MATCH_PICTURES } = await loadMatchView();
  for (const url of MATCH_PICTURES) {
    await calm();
    await fetchPicture(url);
  }
}

const savesData = () => {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return connection?.saveData === true;
};

/** A phone in front of a television has no board: only its sounds are ahead. */
export function preloadSounds() {
  if (!savesData()) void fetchCode([loadSounds]);
}

let started = false;

/**
 * Quietly fetches what a match needs while the player reads the first page, or
 * plays, so that the match opens at once and each moment has its picture. It
 * starts once the board is drawn and the page is calm, takes one file at a time,
 * and leaves alone a visitor whose browser asks to save data.
 */
export function preloadMatch() {
  if (started || savesData()) return;
  started = true;
  whenBoardReady({ calmMs: CALM_MS }, () => {
    // A new version may have replaced the files: `useMatchView` answers for it.
    fetchMatch().catch(() => {});
  });
}
