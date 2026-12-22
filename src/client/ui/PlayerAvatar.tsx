import type { CSSProperties } from "react";
import type { PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import PawnPortrait from "./PawnPortrait.js";
import "./PlayerAvatar.css";

/** A player's figurine in the colour of their place. */
export default function PlayerAvatar({
  seat,
  pawn,
}: {
  seat: Seat;
  pawn: PawnId;
}) {
  return (
    <div
      className="player-avatar"
      aria-hidden="true"
      style={{ "--player-color": PLAYER_COLORS[seat] } as CSSProperties}
    >
      <PawnPortrait pawn={pawn} />
    </div>
  );
}
