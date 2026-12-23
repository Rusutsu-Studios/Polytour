import type { PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import { playerStyle } from "./board-display.js";
import PawnPortrait, { type Mood } from "./PawnPortrait.js";
import { useSeatPawns } from "./seat-pawns.js";
import "./PlayerAvatar.css";

/** A player's figurine in the colour of their place. */
export default function PlayerAvatar({
  seat,
  pawn,
  mood,
}: {
  seat: Seat;
  /** Only where it differs from the figurine this player has at the table. */
  pawn?: PawnId;
  mood?: Mood;
}) {
  const pawns = useSeatPawns();
  return (
    <div className="player-avatar" aria-hidden="true" style={playerStyle(seat)}>
      <PawnPortrait pawn={pawn ?? pawns[seat]} mood={mood} />
    </div>
  );
}
