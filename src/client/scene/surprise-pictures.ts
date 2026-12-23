import { cardSubject, SURPRISE_CARDS } from "../ui/CardArt.js";

// The painted subjects of the cards printed on every Surprise space. They are
// fetched and decoded once for all the spaces and all the boards of a visit, and
// a print is never changed: the board makes new ones when they arrive.

/** One subject for each of the SURPRISE_CARDS, in the same order. */
export type SurprisePictures = readonly ImageBitmap[];

let pictures: SurprisePictures | null = null;
let loading = false;
const boards = new Set<() => void>();

async function load() {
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
    // The plain cards stay, and the next board asks again.
  } finally {
    loading = false;
  }
}

/** Null until every picture is there. */
export const surprisePictures = () => pictures;

/** Asks for the pictures and tells a board when it can print them. */
export function onSurprisePictures(repaint: () => void) {
  boards.add(repaint);
  if (!pictures && !loading) void load();
  return () => {
    boards.delete(repaint);
  };
}
