import type { ReactNode } from "react";
import type { PawnId } from "../../shared/board/index.js";

type HatId = "cap" | "beanie" | "wizard" | "top-hat";

/** Each person wears the hat of its figurine (`scene/models.ts`). */
const HATS: Record<HatId, ReactNode> = {
  // A cap with its visor and button.
  cap: (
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
  beanie: (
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
  wizard: (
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
  "top-hat": (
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

/** How the figurine takes the news. */
export type Mood = "calm" | "joy" | "sad" | "shock" | "asleep" | "dizzy";

const OPEN_EYES = (
  <>
    <ellipse className="avatar-eye" cx="40" cy="66" rx="3.5" ry="4.6" />
    <ellipse className="avatar-eye" cx="60" cy="66" rx="3.5" ry="4.6" />
    <circle className="avatar-glint" cx="41.2" cy="64.3" r="1.3" />
    <circle className="avatar-glint" cx="61.2" cy="64.3" r="1.3" />
  </>
);
const FACES: Record<Mood, ReactNode> = {
  calm: (
    <>
      {OPEN_EYES}
      <path className="avatar-smile" d="M43 75q7 6.5 14 0" />
    </>
  ),
  joy: (
    <>
      <path
        className="avatar-smile"
        d="M35.5 67.5q4.5-7 9 0M55.5 67.5q4.5-7 9 0"
      />
      <path className="avatar-mouth" d="M41 72.5h18c0 13-18 13-18 0z" />
    </>
  ),
  sad: (
    <>
      {OPEN_EYES}
      <path
        className="avatar-smile"
        d="M44 80q6-5.5 12 0M34 60l8-2.6M66 60l-8-2.6"
      />
      <path
        className="avatar-tear"
        d="M70 66c4 6 4.6 10 .6 10.6S66 73 70 66z"
      />
    </>
  ),
  shock: (
    <>
      <circle className="avatar-stare" cx="39.5" cy="66" r="6.4" />
      <circle className="avatar-stare" cx="60.5" cy="66" r="6.4" />
      <circle className="avatar-eye" cx="40.5" cy="66.6" r="2.4" />
      <circle className="avatar-eye" cx="59.5" cy="66.6" r="2.4" />
      <ellipse className="avatar-mouth" cx="50" cy="79.5" rx="4.6" ry="5.4" />
    </>
  ),
  asleep: (
    <>
      <path
        className="avatar-smile"
        d="M35.5 65.5q4.5 5 9 0M55.5 65.5q4.5 5 9 0"
      />
      <ellipse className="avatar-mouth" cx="50" cy="77" rx="3.2" ry="2.6" />
    </>
  ),
  dizzy: (
    <>
      <path
        className="avatar-smile"
        d="m36 62 8 8m0-8-8 8M56 62l8 8m0-8-8 8M41 79q3-4 6 0t6 0 6 0"
      />
    </>
  ),
};

/** Two round eyes with their light, or what the news makes of them. */
function Eyes({
  left,
  right,
  y,
  size = 4.2,
  mood,
  screen = false,
}: {
  left: number;
  right: number;
  y: number;
  size?: number;
  mood: Mood;
  /** Lit on a dark screen instead of drawn on a face. */
  screen?: boolean;
}) {
  const lids = {
    joy: `m${-size} 2q${size}${-size * 1.8} ${size * 2} 0`,
    asleep: `m${-size} 0q${size} ${size * 1.2} ${size * 2} 0`,
    dizzy: `m${-size * 0.9} ${-size * 0.9}l${size * 1.8} ${size * 1.8}m0${-size * 1.8}l${-size * 1.8} ${size * 1.8}`,
  };
  return [left, right].map((x) =>
    mood === "joy" || mood === "asleep" || mood === "dizzy" ? (
      <path
        key={x}
        className={screen ? "avatar-screen-line" : "avatar-smile"}
        d={`M${x} ${y}${lids[mood]}`}
      />
    ) : screen ? (
      <ellipse
        key={x}
        className="avatar-screen"
        cx={x}
        cy={y}
        rx={size}
        ry={mood === "sad" ? size * 0.7 : size * 1.24}
      />
    ) : mood === "shock" ? (
      <g key={x}>
        <circle className="avatar-stare" cx={x} cy={y} r={size * 1.5} />
        <circle className="avatar-eye" cx={x} cy={y} r={size * 0.55} />
      </g>
    ) : (
      <g key={x}>
        <ellipse
          className="avatar-eye"
          cx={x}
          cy={y}
          rx={size}
          ry={size * 1.2}
        />
        <circle
          className="avatar-glint"
          cx={x + size * 0.35}
          cy={y - size * 0.45}
          r={size * 0.36}
        />
      </g>
    ),
  );
}

/** The other figurines, seen from the front like the model on the board. */
const FIGURES: Record<Exclude<PawnId, HatId>, (mood: Mood) => ReactNode> = {
  dog: (mood) => (
    <>
      <path className="avatar-tone" d="M18 114c0-24 12-36 32-36s32 12 32 36z" />
      <path className="avatar-white" d="M34 114c0-16 5-25 16-25s16 9 16 25z" />
      <circle className="avatar-tone" cx="50" cy="48" r="31" />
      <path
        className="avatar-shade"
        d="M25 27C12 25 5 37 7 53c1 11 8 17 14 12 7-6 9-24 4-38zM75 27c13-2 20 10 18 26-1 11-8 17-14 12-7-6-9-24-4-38z"
      />
      <path
        className="avatar-light"
        d="M33 27c5-5 11-7 17-7-7 5-12 11-14 19-5-2-6-7-3-12z"
      />
      <ellipse className="avatar-white" cx="50" cy="62" rx="19" ry="14.5" />
      <path
        d="M42.5 53.5c0-4 3-5.5 7.5-5.5s7.5 1.5 7.5 5.5c0 4.5-4 7.5-7.5 7.5s-7.5-3-7.5-7.5z"
        fill="#2a1a5e"
      />
      <path className="avatar-smile" d="M50 61v4q-5 5-9 1M50 65q5 5 9 1" />
      <Eyes mood={mood} left={37} right={63} y={43} />
      <path
        className="avatar-white"
        d="M27 80c14 7 32 7 46 0l1.5 6.5c-15 7-34 7-49 0z"
      />
      <circle cx="50" cy="91" r="5.5" fill="#f4c24f" />
    </>
  ),
  car: () => (
    <>
      <rect x="35" y="11" width="30" height="15" rx="4" fill="#8b5a3c" />
      <path d="M41 11h5v15h-5zM54 11h5v15h-5z" fill="#ffffff" />
      <rect x="14" y="82" width="18" height="25" rx="7" fill="#26343c" />
      <rect x="68" y="82" width="18" height="25" rx="7" fill="#26343c" />
      <path
        className="avatar-tone"
        d="M27 30c1-5 4-7 9-7h28c5 0 8 2 9 7l6 27H21z"
      />
      <path d="M31 33h38l5 22H26z" fill="#3d6584" />
      <path d="M36 33h11L37 55H29z" fill="#8fc0d8" opacity="0.65" />
      <rect
        className="avatar-tone"
        x="9"
        y="53"
        width="82"
        height="40"
        rx="14"
      />
      <path
        className="avatar-light"
        d="M22 57h56c5 0 8 2 9 5H13c1-3 4-5 9-5z"
      />
      <path className="avatar-shade" d="M36 68h28v11H36z" />
      <path className="avatar-seam" d="M39 71.8h22M39 75.4h22" />
      <circle className="avatar-white" cx="24" cy="73" r="10" />
      <circle className="avatar-white" cx="76" cy="73" r="10" />
      <circle cx="24" cy="73" r="6.5" fill="#ffd978" />
      <circle cx="76" cy="73" r="6.5" fill="#ffd978" />
      <rect
        className="avatar-white"
        x="7"
        y="86"
        width="86"
        height="9"
        rx="4.5"
      />
    </>
  ),
  cat: (mood) => (
    <>
      <path className="avatar-tone" d="M20 114c0-23 12-34 30-34s30 11 30 34z" />
      <path className="avatar-white" d="M36 114c0-15 5-23 14-23s14 8 14 23z" />
      <path className="avatar-tone" d="M17 47 19 8l26 19zM83 47 81 8 55 27z" />
      <path d="M23 33l1-15 12 10zM77 33l-1-15-12 10z" fill="#f3a9a0" />
      <ellipse className="avatar-tone" cx="50" cy="53" rx="35" ry="30" />
      <path
        className="avatar-shade"
        d="M46 24h8l-4 14zM36 26l6 1-1 9zM64 26l-6 1 1 9z"
      />
      <ellipse className="avatar-white" cx="42" cy="66" rx="10.5" ry="8" />
      <ellipse className="avatar-white" cx="58" cy="66" rx="10.5" ry="8" />
      <path d="M45.5 58h9L50 63.5z" fill="#f3a9a0" />
      <path className="avatar-smile" d="M50 63.5v3q-4 4-8 1M50 66.5q4 4 8 1" />
      <path
        className="avatar-white"
        d="M9 57l17 4-.4 1.6L9 59.6zM10 70l16-3.4.3 1.7L10.6 72zM91 57l-17 4 .4 1.6L91 59.6zM90 70l-16-3.4-.3 1.7L89.4 72z"
      />
      <Eyes mood={mood} left={34} right={66} y={49} size={5} />
    </>
  ),
  rocket: () => (
    <>
      <path d="M38 96c1 9 6 12 12 16 6-4 11-7 12-16z" fill="#f7a531" />
      <path d="M44 96c1 5 3 7 6 10 3-3 5-5 6-10z" fill="#ffe08a" />
      <path
        className="avatar-white"
        d="M30 64C17 72 13 84 14 101c7-7 13-9 22-10zM70 64c13 8 17 20 16 37-7-7-13-9-22-10z"
      />
      <path
        className="avatar-tone"
        d="M50 3c17 14 25 33 25 54 0 15-4 28-10 39H35C29 85 25 72 25 57 25 36 33 17 50 3z"
      />
      <path
        className="avatar-shade"
        d="M60 14c10 13 15 28 15 43 0 15-4 28-10 39H54c12-26 14-54 6-82z"
      />
      <path
        className="avatar-white"
        d="M50 3c8 7 14 15 18 24-11 4-25 4-36 0C36 18 42 10 50 3z"
      />
      <path
        className="avatar-white"
        d="M29.5 80c13 4.5 28 4.5 41 0l-2 7c-12 4-25 4-37 0z"
      />
      <circle className="avatar-white" cx="50" cy="53" r="14.5" />
      <circle cx="50" cy="53" r="10" fill="#3d6584" />
      <path
        d="M43 52a7.5 7.5 0 0 1 9-6.500c-4 1.5-6 4.5-6.5 9z"
        fill="#9fdcec"
      />
    </>
  ),
  duck: (mood) => (
    <>
      <path
        className="avatar-tone"
        d="M10 114c-2-22 12-35 40-35s42 13 40 35z"
      />
      <path
        className="avatar-white"
        d="M12 114c0-13 5-21 13-23 5 7 5 15 2 23zM88 114c0-13-5-21-13-23-5 7-5 15-2 23z"
      />
      <path
        className="avatar-tone"
        d="M43 21c-3-8 1-15 9-17-2 5-1 8 3 10 3 2 4 5 3 8z"
      />
      <circle className="avatar-tone" cx="50" cy="51" r="33" />
      <path
        className="avatar-light"
        d="M27 38c4-9 12-14 21-15-8 5-13 12-15 21-5 1-8-1-6-6z"
      />
      <path d="M31 69c8 12 30 12 38 0-8 2-30 2-38 0z" fill="#dd8420" />
      <path
        d="M29 66c4-8 13-11 21-11s17 3 21 11c-5 7-37 7-42 0z"
        fill="#f7a531"
      />
      <path
        d="M45 60.500h2.500M52.5 60.500H55"
        stroke="#a75f12"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <Eyes mood={mood} left={35} right={65} y={45} size={5} />
    </>
  ),
  robot: (mood) => (
    <>
      <path
        className="avatar-tone"
        d="M20 114V99c0-7 5-12 12-12h36c7 0 12 5 12 12v15z"
      />
      <rect
        className="avatar-white"
        x="35"
        y="96"
        width="30"
        height="18"
        rx="4"
      />
      <circle cx="43.5" cy="105" r="3.6" fill="#ef6a55" />
      <circle cx="56.5" cy="105" r="3.6" fill="#f4c24f" />
      <rect x="40" y="78" width="20" height="12" fill="#5c6d78" />
      <path d="M50 26V12" stroke="#5c6d78" strokeWidth="4" />
      <circle cx="50" cy="9" r="6" fill="#ef6a55" />
      <rect
        className="avatar-white"
        x="6"
        y="43"
        width="13"
        height="22"
        rx="5"
      />
      <rect
        className="avatar-white"
        x="81"
        y="43"
        width="13"
        height="22"
        rx="5"
      />
      <rect
        className="avatar-tone"
        x="14"
        y="25"
        width="72"
        height="57"
        rx="15"
      />
      <path
        className="avatar-light"
        d="M29 29h42c4 0 7 1.5 9 4H20c2-2.5 5-4 9-4z"
      />
      <rect x="22" y="37" width="56" height="36" rx="9" fill="#2a1a5e" />
      <Eyes mood={mood} left={37.5} right={62.5} y={52} size={5.5} screen />
      <path
        d="M42 64.500h16"
        stroke="#8df0dd"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  ),
  boat: () => (
    <>
      <path d="M46 6h5v74h-5z" fill="#8b5a3c" />
      <path className="avatar-tone" d="M51 5h20l-6 6 6 6H51z" />
      <path className="avatar-white" d="M53 21c18 12 30 30 34 51H53z" />
      <path className="avatar-fold" d="M58 38c8 6 13 13 17 21" />
      <path className="avatar-tone" d="M43 29C29 40 20 55 17 72h26z" />
      <path
        className="avatar-light"
        d="M39 42c-7 7-12 15-14 24h7c1-9 3-16 7-24z"
      />
      <path
        className="avatar-tone"
        d="M8 78h84c-3 15-11 27-20 32H28C19 105 11 93 8 78z"
      />
      <path
        className="avatar-white"
        d="M6 76c0-2 1-3 3-3h82c2 0 3 1 3 3v5H6z"
      />
      <circle
        cx="50"
        cy="92"
        r="6.5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.5"
      />
      <path
        d="M0 104c8-6 16-6 25 0s17 6 25 0 17-6 25 0 17 6 25 0v10H0z"
        fill="#8fd3e6"
      />
    </>
  ),
  dino: (mood) => (
    <>
      <path
        className="avatar-white"
        d="M50 2l9 15H41zM27 9l14 10-15 8zM73 9 59 19l15 8zM12 27l14 3-9 13zM88 27l-14 3 9 13z"
      />
      <path className="avatar-tone" d="M16 114c0-24 13-36 34-36s34 12 34 36z" />
      <path className="avatar-white" d="M33 114c0-16 6-24 17-24s17 8 17 24z" />
      <ellipse className="avatar-tone" cx="50" cy="44" rx="32" ry="29" />
      <path
        className="avatar-light"
        d="M26 34c4-8 11-13 20-14-7 5-11 11-13 19-5 1-8 0-7-5z"
      />
      <rect
        className="avatar-tone"
        x="17"
        y="47"
        width="66"
        height="35"
        rx="17"
      />
      <path
        className="avatar-white"
        d="M19 67c9 6 20 8 31 8s22-2 31-8c-2 11-14 17-31 17s-29-6-31-17z"
      />
      <path
        className="avatar-shade"
        d="M39 55.500a2.6 2.6 0 1 1 5.2 0 2.6 2.6 0 0 1-5.2 0zM55.8 55.500a2.6 2.6 0 1 1 5.2 0 2.6 2.6 0 0 1-5.2 0z"
      />
      <path className="avatar-smile" d="M27 67q23 13 46 0" />
      <Eyes mood={mood} left={33} right={67} y={38} size={5.2} />
    </>
  ),
};

function isHat(pawn: PawnId): pawn is HatId {
  return pawn in HATS;
}

/** The player's figurine as a bust, in the player's colour. */
export default function PawnPortrait({
  pawn,
  mood = "calm",
}: {
  pawn: PawnId;
  mood?: Mood;
}) {
  return (
    <svg
      className="avatar-pawn"
      viewBox="0 0 100 112"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      focusable="false"
      data-pawn={pawn}
      data-mood={mood}
    >
      {isHat(pawn) ? (
        <>
          {/* The bust goes on below the frame, for the crew that hops over an edge. */}
          <path
            className="avatar-tone"
            d="M12 114c0-20 15-31 38-31s38 11 38 31v30H12z"
          />
          <path
            className="avatar-shade"
            d="M66 85c14 4 22 14 22 29v30H74v-30c1-12-2-22-8-29z"
          />
          <path
            className="avatar-seam"
            d="M28 114c0-7 1-12 4-16M72 114c0-7-1-12-4-16"
          />
          <ellipse className="avatar-white" cx="50" cy="88" rx="20" ry="6.5" />
          <circle className="avatar-skin" cx="50" cy="62" r="27" />
          <path
            className="avatar-cheek-shade"
            d="M74 50a27 27 0 0 1-32 38c20-3 31-17 32-38z"
          />
          <ellipse
            className="avatar-cheek"
            cx="32.5"
            cy="73.5"
            rx="4.8"
            ry="3.2"
          />
          <ellipse
            className="avatar-cheek"
            cx="67.5"
            cy="73.5"
            rx="4.8"
            ry="3.2"
          />
          {FACES[mood]}
          {HATS[pawn]}
        </>
      ) : (
        FIGURES[pawn](mood)
      )}
    </svg>
  );
}
