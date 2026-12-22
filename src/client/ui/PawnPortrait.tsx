import type { ReactNode } from "react";
import type { Seat } from "../../shared/engine/index.js";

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
      <ellipse className="avatar-ivory" cx="50" cy="17" rx="4.6" ry="3.2" />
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
      <circle className="avatar-ivory" cx="50" cy="15" r="8" />
      <path className="avatar-fold" d="M57 12a8 8 0 0 1-10 10.5" />
      <rect
        className="avatar-ivory"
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
        className="avatar-ivory"
        d="M31 43.5c10 4.5 28 4.5 38 0l4 5c-11 6-35 6-46 0z"
      />
      <circle className="avatar-ivory" cx="50" cy="8" r="5.5" />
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
        className="avatar-ivory"
        d="M29.3 41c11 5 30 5 41.4 0L70 50c-9 5-31 5-40 0z"
      />
    </>
  ),
};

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
      <ellipse className="avatar-ivory" cx="50" cy="88" rx="20" ry="6.5" />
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
      <path className="avatar-smile" d="M43 75q7 6.5 14 0" />
      {HATS[seat]}
    </svg>
  );
}
