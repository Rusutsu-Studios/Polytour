import type { CSSProperties } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { playerStyle } from "./board-display.js";
import PawnPortrait, { type Mood } from "./PawnPortrait.js";
import { useSeatPawns } from "./seat-pawns.js";
import "./PlayerCrew.css";

const FIRST_SEATS: readonly Seat[] = [0, 1, 2, 3];

/** The figurines peeking over the edge of the piece they stand behind. */
export default function PlayerCrew({
  seats = FIRST_SEATS,
  mood = () => "calm",
}: {
  seats?: readonly Seat[];
  mood?: (seat: Seat) => Mood;
}) {
  const pawns = useSeatPawns();
  return (
    <div className="player-crew" aria-hidden="true">
      {seats.map((seat, place) => (
        <span
          key={seat}
          data-mood={mood(seat)}
          style={{ ...playerStyle(seat), "--place": place } as CSSProperties}
        >
          <PawnPortrait pawn={pawns[seat]} mood={mood(seat)} />
        </span>
      ))}
    </div>
  );
}
