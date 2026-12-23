import type { CSSProperties, ReactNode } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";

/** Each seat wears the hat of its figurine on the board (`scene/models.ts`). */
const HATS: Record<Seat, ReactNode> = {
  // A cap with its visor and button.
  0: (
    <>
      <path className="avatar-tone" d="M22 54C19 27 34 17 50 17s31 10 28 37z" />
      <path
        className="avatar-light"
        d="M28 46c0-14 7-22 17-25-7 7-10 15-10 25z"
      />
      <path className="avatar-seam" d="M50 18v26M65 22c5 7 7 14 7 22" />
      <path
        className="avatar-shade"
        d="M19 52c10-11 52-11 62 0 4 6-2 10-10 7-13-4-29-4-42 0-8 3-14-1-10-7z"
      />
      <ellipse className="avatar-white" cx="50" cy="17" rx="4.6" ry="3.2" />
    </>
  ),
  // A woollen hat with a turned-up edge and a pompon.
  1: (
    <>
      <path className="avatar-tone" d="M23 50C21 28 35 20 50 20s29 8 27 30z" />
      <path
        className="avatar-light"
        d="M29 44c0-11 6-17 14-20-5 6-7 12-7 20z"
      />
      <path
        className="avatar-seam"
        d="M43 22c-3 7-4 14-4 22M57 22c3 7 4 14 4 22"
      />
      <circle className="avatar-white" cx="50" cy="15" r="8" />
      <path className="avatar-fold" d="M57 12a8 8 0 0 1-10 10.5" />
      <rect
        className="avatar-white"
        x="18"
        y="43"
        width="64"
        height="14"
        rx="7"
      />
      <path
        className="avatar-fold"
        d="M29 47v6M39.5 47v6M50 47v6M60.5 47v6M71 47v6"
      />
    </>
  ),
  // A pointed hat with a round brim.
  2: (
    <>
      <ellipse className="avatar-shade" cx="50" cy="53" rx="41" ry="8" />
      <ellipse className="avatar-tone" cx="50" cy="50" rx="41" ry="8" />
      <path
        className="avatar-tone"
        d="M27 48c10-9 17-26 23-41 6 15 13 32 23 41-9 5-37 5-46 0z"
      />
      <path
        className="avatar-light"
        d="M34 43c7-8 11-18 15-29-1 12-3 22-7 31z"
      />
      <path
        className="avatar-white"
        d="M31 43.5c10 4.5 28 4.5 38 0l4 5c-11 6-35 6-46 0z"
      />
      <circle className="avatar-white" cx="50" cy="8" r="5.5" />
    </>
  ),
  // A top hat with its ribbon.
  3: (
    <>
      <ellipse className="avatar-shade" cx="50" cy="54" rx="39" ry="8" />
      <ellipse className="avatar-tone" cx="50" cy="51" rx="39" ry="8" />
      <path className="avatar-tone" d="M27 16h46l-3 34c-9 5-31 5-40 0z" />
      <path className="avatar-light" d="M31 20h7l1 24-6-1z" />
      <ellipse className="avatar-light" cx="50" cy="16" rx="23" ry="5" />
      <path
        className="avatar-white"
        d="M29.3 41c11 5 30 5 41.4 0L70 50c-9 5-31 5-40 0z"
      />
    </>
  ),
};

type Mood = "glad" | "sorry";

/** The head under its hat, shared by the portrait and the whole figurine. */
function Head({ seat, mood = "glad" }: { seat: Seat; mood?: Mood }) {
  return (
    <>
      <circle className="avatar-skin" cx="50" cy="62" r="27" />
      <path
        className="avatar-cheek-shade"
        d="M74 50a27 27 0 0 1-32 38c20-3 31-17 32-38z"
      />
      <ellipse className="avatar-cheek" cx="32.5" cy="73.5" rx="4.8" ry="3.2" />
      <ellipse className="avatar-cheek" cx="67.5" cy="73.5" rx="4.8" ry="3.2" />
      <ellipse className="avatar-eye" cx="40" cy="66" rx="3.5" ry="4.6" />
      <ellipse className="avatar-eye" cx="60" cy="66" rx="3.5" ry="4.6" />
      <circle className="avatar-glint" cx="41.2" cy="64.3" r="1.3" />
      <circle className="avatar-glint" cx="61.2" cy="64.3" r="1.3" />
      <path
        className="avatar-smile"
        d={mood === "glad" ? "M43 75q7 6.5 14 0" : "M43.5 80.5q6.5-6 13 0"}
      />
      {HATS[seat]}
    </>
  );
}

/** The seat's figurine as a bust, in the player's colour. */
export default function PawnPortrait({ seat }: { seat: Seat }) {
  return (
    <svg
      className="avatar-pawn"
      viewBox="0 0 100 112"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      focusable="false"
      data-hat={seat}
    >
      <path className="avatar-tone" d="M12 114c0-20 15-31 38-31s38 11 38 31z" />
      <path
        className="avatar-shade"
        d="M66 85c14 4 22 14 22 29H74c1-12-2-22-8-29z"
      />
      <path
        className="avatar-seam"
        d="M28 114c0-7 1-12 4-16M72 114c0-7-1-12-4-16"
      />
      <ellipse className="avatar-white" cx="50" cy="88" rx="20" ry="6.5" />
      <Head seat={seat} />
    </svg>
  );
}

const ARMS = {
  rest: { left: "M27 97 17 119", right: "M73 97 83 119" },
  cheer: { left: "M27 97 9 77", right: "M73 97 91 77" },
  shrug: { left: "M27 98 7 103", right: "M73 98 93 103" },
} as const;

/**
 * The whole figurine as it stands on the board, for the pictures. It is drawn
 * around its foot: place it with x and y, in the units of the picture.
 */
export function PawnFigure({
  seat,
  x,
  y,
  scale = 0.5,
  arms = "rest",
  mood = "glad",
}: {
  seat: Seat;
  x: number;
  y: number;
  scale?: number;
  arms?: keyof typeof ARMS;
  mood?: Mood;
}) {
  const { left, right } = ARMS[arms];
  const hand = (path: string) => path.split(" ").slice(-2).map(Number);
  const [leftX, leftY] = hand(left);
  const [rightX, rightY] = hand(right);
  return (
    <g
      data-pawn={seat}
      style={{ "--player-color": PLAYER_COLORS[seat] } as CSSProperties}
      transform={`translate(${x} ${y}) scale(${scale}) translate(-50 -152)`}
    >
      <ellipse cx="60" cy="154" rx="46" ry="15" fill="rgb(21 25 30 / 12%)" />
      <path className="avatar-shade" d="M15 147v5a35 12 0 0 0 70 0v-5z" />
      <ellipse className="avatar-tone" cx="50" cy="147" rx="35" ry="12" />
      <ellipse className="avatar-white" cx="50" cy="145" rx="27" ry="8.5" />
      <path
        d="M31 141a10 8 0 0 1 18 1v4H31zM51 142a10 8 0 0 1 18-1v5H51z"
        fill="#294758"
      />
      <path
        className="avatar-tone"
        d="M33 88c-5 14-10 31-8 43 4 11 46 11 50 0 2-12-3-29-8-43z"
      />
      <path
        className="avatar-shade"
        d="M62 86c6 16 6 36 0 52.5 7-1.5 12-4 13-7.5 2-12-3-29-8-43z"
      />
      <path
        className="avatar-arm avatar-arm-tone"
        d={left}
        strokeLinecap="round"
      />
      <path
        className="avatar-arm avatar-arm-shade"
        d={right}
        strokeLinecap="round"
      />
      <circle className="avatar-skin" cx={leftX} cy={leftY} r="7.5" />
      <circle className="avatar-skin" cx={rightX} cy={rightY} r="7.5" />
      <ellipse className="avatar-white" cx="50" cy="89" rx="18.5" ry="6.5" />
      <Head seat={seat} mood={mood} />
    </g>
  );
}
