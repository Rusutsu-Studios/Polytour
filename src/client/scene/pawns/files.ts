import type { PawnId } from "../../../shared/board/index.js";
import piecesUrl from "./pieces.bin?url";
import { type Piece, type Pieces, readPieces } from "./pieces.js";
import reflectionsUrl from "./reflections.png";

let pieces: Pieces | undefined;
let reflections: HTMLImageElement | undefined;

async function fetchPieces() {
  const answer = await fetch(piecesUrl);
  if (!answer.ok) throw new Error(`The pieces did not load: ${answer.status}`);
  pieces = readPieces(await answer.arrayBuffer());
}

async function fetchReflections() {
  const image = new Image();
  image.src = reflectionsUrl;
  await image.decode();
  reflections = image;
}

let coming: Promise<void> | undefined;
/** The gloss of the pieces and of the buildings, once per page, whoever asks first. */
export function loadReflections() {
  coming ??= fetchReflections().catch((error) => {
    coming = undefined;
    throw error;
  });
  return coming;
}

/** The pieces and their gloss, once per page: the board waits for both. */
export async function loadPawns() {
  await Promise.all([pieces ? null : fetchPieces(), loadReflections()]);
}

const missing = () => new Error("The board opened before its pieces.");

export function pieceOf(pawn: PawnId): Piece {
  if (!pieces) throw missing();
  return pieces[pawn];
}

export function reflectionsImage() {
  if (!reflections) throw missing();
  return reflections;
}
