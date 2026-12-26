import type { PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import "./PawnPortrait.css";

/**
 * How the piece takes the news. It stands as ever, in duller colours when its
 * player is "away" and in dark grey when they are "out" of the game.
 */
export type Mood = "calm" | "joy" | "sad" | "shock" | "dizzy" | "away" | "out";

/**
 * A piece in the colour of a place, made by tools/pawns. Served by address, not
 * imported: the page asks only for the few it shows, not for all ninety-six.
 */
const portrait = (pawn: PawnId, seat: Seat) =>
  `/assets/pawns/${pawn}-${seat}.webp`;

/**
 * A player's piece, the very one that stands on the board. It has no face: it
 * says its mood by the way it stands and moves.
 */
export default function PawnPortrait({
  pawn,
  seat,
  mood = "calm",
}: {
  pawn: PawnId;
  seat: Seat;
  mood?: Mood;
}) {
  return (
    <img
      className="avatar-pawn"
      data-pawn={pawn}
      data-mood={mood}
      src={portrait(pawn, seat)}
      alt=""
      draggable={false}
    />
  );
}
