import inline from "./pieces.bin?inline";
import { readPieces } from "./pieces.js";

/** The pieces for a unit test, which has no server to fetch them from. */
export function testPieces() {
  const bytes = atob(inline.slice(inline.indexOf(",") + 1));
  return readPieces(
    Uint8Array.from(bytes, (byte) => byte.charCodeAt(0)).buffer,
  );
}
