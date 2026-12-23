import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import layer from "./notice/tint-victory.webp";
import picture from "./notice/victory.webp";
import { tintMatrix } from "./tint.js";

/** The champion on her podium, in the winner's colour (docs/CARD_ART.md). */
export default function VictoryArt({ seat }: { seat: Seat }) {
  return (
    <svg
      className="victory-art"
      viewBox="0 0 640 867"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <filter
        id="tint-victory"
        x="0"
        y="0"
        width="1"
        height="1"
        colorInterpolationFilters="sRGB"
      >
        <feColorMatrix values={tintMatrix(PLAYER_COLORS[seat])} />
      </filter>
      <image href={picture} width="640" height="867" />
      <image
        href={layer}
        width="640"
        height="867"
        filter="url(#tint-victory)"
      />
    </svg>
  );
}
