import { cardSubject, SURPRISE_CARDS } from "../ui/CardArt.js";

// The painted subjects of the cards printed on every Surprise space. They are
// fetched and decoded once for all the spaces and all the boards of a visit, and
// a print is never changed: the board makes new ones when they arrive.

/** One subject for each of the SURPRISE_CARDS, in the same order. */
export type SurprisePictures = readonly ImageBitmap[];

/** The waits between two attempts, while a board shows the plain cards. */
export const RETRY_DELAYS_MS = [1_000, 4_000, 15_000, 60_000] as const;

let pictures: SurprisePictures | null = null;
let loading = false;
let failures = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
const boards = new Set<() => void>();

async function load() {
  clearTimeout(retry);
  loading = true;
  try {
    pictures = await Promise.all(
      SURPRISE_CARDS.map(async (card) => {
        const response = await fetch(cardSubject(card));
        return createImageBitmap(await response.blob());
      }),
    );
    for (const repaint of boards) repaint();
  } catch {
    // The plain cards stay until a later attempt, or until another board asks.
    if (boards.size > 0 && failures < RETRY_DELAYS_MS.length)
      retry = setTimeout(load, RETRY_DELAYS_MS[failures++]);
  } finally {
    loading = false;
  }
}

/** Null until every picture is there. */
export const surprisePictures = () => pictures;

/** Asks for the pictures and tells a board when it can print them. */
export function onSurprisePictures(repaint: () => void) {
  boards.add(repaint);
  failures = 0;
  if (!pictures && !loading) void load();
  return () => {
    boards.delete(repaint);
    if (boards.size === 0) clearTimeout(retry);
  };
}
