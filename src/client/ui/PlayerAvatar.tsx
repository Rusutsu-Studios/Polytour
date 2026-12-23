import type { CSSProperties } from "react";
import { useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import PawnPortrait, { type Mood } from "./PawnPortrait.js";
import "./PlayerAvatar.css";

/** Cosmetic appearance is independent of the player's seat and room role. */
export type AvatarAppearance =
  | { kind: "pawn" }
  | { kind: "portrait"; src: string };

export default function PlayerAvatar({
  seat,
  mood,
  appearance,
}: {
  seat: Seat;
  mood?: Mood;
  /** Future avatar selections can supply a portrait to this shared renderer. */
  appearance?: AvatarAppearance;
}) {
  const [failedPortrait, setFailedPortrait] = useState<string | null>(null);
  const portrait = appearance?.kind === "portrait" ? appearance.src : null;
  const showPortrait = Boolean(portrait && portrait !== failedPortrait);
  return (
    <div
      className="player-avatar"
      data-avatar-kind={showPortrait ? "portrait" : "pawn"}
      aria-hidden="true"
      style={{ "--player-color": PLAYER_COLORS[seat] } as CSSProperties}
    >
      {showPortrait && portrait ? (
        <img
          className="avatar-portrait"
          src={portrait}
          alt=""
          onError={() => setFailedPortrait(portrait)}
        />
      ) : (
        <PawnPortrait seat={seat} mood={mood} />
      )}
    </div>
  );
}
