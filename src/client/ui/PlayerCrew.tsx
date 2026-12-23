import type { CSSProperties } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import PawnPortrait, { type Mood } from "./PawnPortrait.js";
import "./PlayerCrew.css";

const EVERY_SEAT: readonly Seat[] = [0, 1, 2, 3];

/** The figurines peeking over the edge of the piece they stand behind. */
export default function PlayerCrew({
  seats = EVERY_SEAT,
  mood = () => "calm",
}: {
  seats?: readonly Seat[];
  mood?: (seat: Seat) => Mood;
}) {
  return (
    <div className="player-crew" aria-hidden="true">
      {seats.map((seat) => (
        <span
          key={seat}
          data-mood={mood(seat)}
          style={
            {
              "--player-color": PLAYER_COLORS[seat],
              "--place": seat,
            } as CSSProperties
          }
        >
          <PawnPortrait seat={seat} mood={mood(seat)} />
        </span>
      ))}
    </div>
  );
}
