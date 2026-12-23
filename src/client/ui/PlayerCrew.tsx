import type { CSSProperties } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import PawnPortrait from "./PawnPortrait.js";
import "./PlayerCrew.css";

/** The four figurines peeking over the edge of the piece they stand behind. */
export default function PlayerCrew() {
  return (
    <div className="player-crew" aria-hidden="true">
      {PLAYER_COLORS.map((color, seat) => (
        <span
          key={color}
          style={{ "--player-color": color, "--place": seat } as CSSProperties}
        >
          <PawnPortrait seat={seat as Seat} />
        </span>
      ))}
    </div>
  );
}
