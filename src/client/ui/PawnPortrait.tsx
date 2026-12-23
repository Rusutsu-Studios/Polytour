import { type ReactNode, useId } from "react";
import type { PawnId } from "../../shared/board/index.js";

type HatId = "cap" | "beanie" | "wizard" | "top-hat";

/** How the figurine takes the news. */
export type Mood = "calm" | "joy" | "sad" | "shock" | "asleep" | "dizzy";

/** What a rounded part is painted with, lit from the upper left. */
type Paint = {
  /** The player's colour, on a ball and on a long part. */
  readonly tone: string;
  readonly bar: string;
  /** The same colour in the shade. */
  readonly deep: string;
  readonly white: string;
  readonly skin: string;
  readonly blush: string;
  readonly glass: string;
  readonly gold: string;
  readonly steel: string;
  /** A soft shadow one part throws on the next. */
  readonly shadow: string;
};
const PAINTS = [
  "tone",
  "bar",
  "deep",
  "white",
  "skin",
  "blush",
  "glass",
  "gold",
  "steel",
  "shadow",
] as const satisfies readonly (keyof Paint)[];

function Paints({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={`${id}tone`} cx="0.34" cy="0.2" r="0.9">
        <stop className="avatar-lit" />
        <stop className="avatar-own" offset="0.42" />
        <stop className="avatar-own" offset="0.6" />
        <stop className="avatar-dim" offset="1" />
      </radialGradient>
      <linearGradient id={`${id}bar`} x1="0.2" y1="0" x2="0.4" y2="1">
        <stop className="avatar-lit" />
        <stop className="avatar-own" offset="0.45" />
        <stop className="avatar-dim" offset="1" />
      </linearGradient>
      <linearGradient id={`${id}deep`} x1="0.2" y1="0" x2="0.5" y2="1">
        <stop className="avatar-own" />
        <stop className="avatar-dim" offset="0.7" />
      </linearGradient>
      <linearGradient id={`${id}white`} x1="0.25" y1="0" x2="0.6" y2="1">
        <stop stopColor="#ffffff" />
        <stop offset="0.5" stopColor="#ffffff" />
        <stop offset="1" stopColor="#cfc6ec" />
      </linearGradient>
      <radialGradient id={`${id}skin`} cx="0.36" cy="0.34" r="0.78">
        <stop stopColor="#ffe6c4" />
        <stop offset="0.5" stopColor="#ffcf9b" />
        <stop offset="1" stopColor="#ee9a63" />
      </radialGradient>
      <radialGradient id={`${id}blush`}>
        <stop stopColor="#ff7d74" stopOpacity="0.75" />
        <stop offset="1" stopColor="#ff7d74" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}glass`} x1="0.1" y1="0" x2="0.7" y2="1">
        <stop stopColor="#c8f2ff" />
        <stop offset="0.45" stopColor="#5cb9e6" />
        <stop offset="1" stopColor="#23619c" />
      </linearGradient>
      <radialGradient id={`${id}gold`} cx="0.36" cy="0.28" r="0.85">
        <stop stopColor="#fff3b0" />
        <stop offset="0.5" stopColor="#ffc928" />
        <stop offset="1" stopColor="#d98200" />
      </radialGradient>
      <linearGradient id={`${id}steel`} x1="0.2" y1="0" x2="0.4" y2="1">
        <stop stopColor="#c3cde0" />
        <stop offset="0.5" stopColor="#8390ab" />
        <stop offset="1" stopColor="#4f5b78" />
      </linearGradient>
      <radialGradient id={`${id}shadow`}>
        <stop stopColor="#2a1a5e" stopOpacity="0.42" />
        <stop offset="0.6" stopColor="#2a1a5e" stopOpacity="0.2" />
        <stop offset="1" stopColor="#2a1a5e" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** Each person wears the hat of its figurine (`scene/models.ts`). */
const HATS: Record<HatId, (paint: Paint) => ReactNode> = {
  // A cap with its visor and button.
  cap: (paint) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M21 54C17 27 31 15 50 15s33 12 29 39c-18-6-40-6-58 0z"
      />
      <path
        className="avatar-seam"
        d="M50 16v32M31 22c-5 8-6 16-6 26M69 22c5 8 6 16 6 26"
      />
      <path
        className="avatar-gloss"
        d="M29 38c1-9 6-15 13-18 2 1 1 2 0 3-5 4-8 9-9 16-1 3-4 2-4-1z"
      />
      <ellipse
        className="avatar-pale"
        cx="50"
        cy="15"
        rx="6"
        ry="3.6"
        fill={paint.white}
      />
      <path
        className="avatar-edge"
        fill={paint.bar}
        d="M16 54c10-13 58-13 68 0 4 6-1 11-8 9-16-5-36-5-52 0-7 2-12-3-8-9z"
      />
      <path className="avatar-gloss" d="M25 51c9-5 25-6 37-4-13 0-26 2-36 6z" />
    </>
  ),
  // A woollen hat with a turned-up edge and a pompon.
  beanie: (paint) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M22 52C19 29 33 19 50 19s31 10 28 33z"
      />
      <path
        className="avatar-seam"
        d="M36 24c-4 7-5 14-5 22M50 20v26M64 24c4 7 5 14 5 22M43 21c-2 8-3 16-3 25M57 21c2 8 3 16 3 25"
      />
      <path
        className="avatar-gloss"
        d="M29 38c1-7 5-12 11-15 2 1 1 2 0 3-4 4-6 8-7 13-1 2-4 2-4-1z"
      />
      <circle
        className="avatar-pale"
        cx="50"
        cy="14"
        r="9.5"
        fill={paint.white}
      />
      <path className="avatar-fold" d="M44 11l3 2M50 8v3.5M56 11l-3 2.5" />
      <rect
        className="avatar-pale"
        x="17"
        y="43"
        width="66"
        height="16"
        rx="8"
        fill={paint.white}
      />
      <path
        className="avatar-fold"
        d="M27 47.5v7M35 47v8M43 47v8M51 47v8M59 47v8M67 47v8M75 47.5v7"
      />
    </>
  ),
  // A pointed hat with a round brim.
  wizard: (paint) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.bar}
        d="M6 50c0-6 20-10 44-10s44 4 44 10-20 10-44 10S6 56 6 50z"
      />
      <path className="avatar-gloss" d="M12 49c4-3 13-5 22-6-8 2-15 4-19 7z" />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M25 48c11-9 19-25 25-42 6 17 14 33 25 42-10 7-40 7-50 0z"
      />
      <path
        className="avatar-gloss"
        d="M36 38c5-7 8-14 11-22 1 0 2 1 1 3-2 7-4 14-7 20-2 3-6 2-5-1z"
      />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M31 42.5c10 4.5 28 4.5 38 0l6 6c-12 6.5-38 6.5-50 0z"
      />
      <path
        className="avatar-thin"
        fill={paint.gold}
        d="m50 44 2 3.6 4 .7-2.8 3 .5 4.1-3.7-1.8-3.7 1.8.5-4.1-2.8-3 4-.7z"
      />
      <circle
        className="avatar-pale"
        cx="50"
        cy="7.5"
        r="6.2"
        fill={paint.white}
      />
    </>
  ),
  // A top hat with its ribbon.
  "top-hat": (paint) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.bar}
        d="M8 51c0-6 19-10 42-10s42 4 42 10-19 10-42 10S8 57 8 51z"
      />
      <path className="avatar-gloss" d="M13 50c4-3 12-5 20-6-7 2-13 4-17 7z" />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M24 14h52l-5 36c-9 5-33 5-42 0z"
      />
      <path
        className="avatar-gloss"
        d="M31 23c3 1 5 1 6 1l1 13c-1 1-4 1-5 0z"
      />
      <ellipse
        className="avatar-edge"
        cx="50"
        cy="14"
        rx="26"
        ry="5.5"
        fill={paint.deep}
      />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M27.7 39c12 5 32.6 5 44.6 0L71 49.5c-9 5-33 5-42 0z"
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
  on = "fur",
}: {
  left: number;
  right: number;
  y: number;
  size?: number;
  mood: Mood;
  /** Skin, a coat in the player's colour, or a dark screen that lights them. */
  on?: "skin" | "fur" | "screen";
}) {
  const screen = on === "screen";
  // Dark eyes in a dark coat need a lighter ground.
  const socket = (x: number) =>
    on === "fur" && (
      <ellipse
        className="avatar-socket"
        cx={x}
        cy={y}
        rx={size * 1.45}
        ry={size * 1.65}
      />
    );
  const lids = {
    joy: `m${-size} 2q${size}${-size * 1.8} ${size * 2} 0`,
    asleep: `m${-size} 0q${size} ${size * 1.2} ${size * 2} 0`,
    dizzy: `m${-size * 0.9} ${-size * 0.9}l${size * 1.8} ${size * 1.8}m0${-size * 1.8}l${-size * 1.8} ${size * 1.8}`,
  };
  const eyes = [left, right].map((x) =>
    mood === "joy" || mood === "asleep" || mood === "dizzy" ? (
      <g key={x}>
        {socket(x)}
        <path
          className={screen ? "avatar-screen-line" : "avatar-lid"}
          d={`M${x} ${y}${lids[mood]}`}
        />
      </g>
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
        {socket(x)}
        <ellipse
          className="avatar-eye"
          cx={x}
          cy={y}
          rx={size}
          ry={size * 1.25}
        />
        <circle
          className="avatar-glint"
          cx={x + size * 0.32}
          cy={y - size * 0.48}
          r={size * 0.4}
        />
        <circle
          className="avatar-glint"
          cx={x - size * 0.36}
          cy={y + size * 0.52}
          r={size * 0.2}
        />
      </g>
    ),
  );
  // An animal has no eyebrows to be sad with: it sheds a tear.
  return mood === "sad" && on === "fur" ? (
    <>
      {eyes}
      <path
        className="avatar-tear"
        d={`M${right + size} ${y + size}c4.5 6.5 5 11 .5 11.5s-5-4-.5-11.5z`}
      />
    </>
  ) : (
    eyes
  );
}

const MOUTHS: Record<Mood, ReactNode> = {
  calm: <path className="avatar-smile" d="M42.5 74.5q7.5 7 15 0" />,
  joy: (
    <>
      <path
        className="avatar-mouth"
        d="M39.5 72c4 1.8 17 1.8 21 0 .8 9-4.5 14-10.5 14s-11.3-5-10.5-14z"
      />
      <path
        d="M44.5 82.5c2.5-3 8.5-3 11 0-1.5 2-3.4 3-5.5 3s-4-1-5.5-3z"
        fill="#ff8a8f"
      />
    </>
  ),
  sad: (
    <>
      <path
        className="avatar-smile"
        d="M43.5 80q6.5-6 13 0M33 59.5l8.5-3M67 59.5l-8.5-3"
      />
      <path
        className="avatar-tear"
        d="M71 66c4.5 6.5 5 11 .5 11.5S66.5 73.5 71 66z"
      />
    </>
  ),
  shock: <ellipse className="avatar-mouth" cx="50" cy="80" rx="4.6" ry="5.4" />,
  asleep: (
    <ellipse className="avatar-mouth" cx="50" cy="78" rx="3.2" ry="2.6" />
  ),
  dizzy: <path className="avatar-smile" d="M40 79q3.3-4.5 6.6 0t6.6 0 6.6 0" />,
};

/** The four figurines that share one body and differ by their hat. */
function Person({
  hat,
  mood,
  paint,
}: {
  hat: HatId;
  mood: Mood;
  paint: Paint;
}) {
  return (
    <>
      {/* The bust goes on below the frame, for the crew that hops over an edge. */}
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M9 116c0-22 15-32 41-32s41 10 41 32v32H9z"
      />
      <path
        className="avatar-seam"
        d="M27 118c0-8 1-13 4-17M73 118c0-8-1-13-4-17"
      />
      <ellipse cx="50" cy="91" rx="31" ry="9" fill={paint.shadow} />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M27 88c0-6 10-9 23-9s23 3 23 9-10 9-23 9-23-3-23-9z"
      />
      <ellipse
        className="avatar-warm"
        cx="22.5"
        cy="65"
        rx="4.8"
        ry="6.4"
        fill={paint.skin}
      />
      <ellipse
        className="avatar-warm"
        cx="77.5"
        cy="65"
        rx="4.8"
        ry="6.4"
        fill={paint.skin}
      />
      <circle
        className="avatar-warm"
        cx="50"
        cy="62"
        r="28"
        fill={paint.skin}
      />
      <ellipse cx="50" cy="55" rx="31" ry="10" fill={paint.shadow} />
      <circle cx="32" cy="75" r="7.5" fill={paint.blush} />
      <circle cx="68" cy="75" r="7.5" fill={paint.blush} />
      <Eyes mood={mood} left={39} right={61} y={66} size={4} on="skin" />
      {MOUTHS[mood]}
      {HATS[hat](paint)}
    </>
  );
}

/** Its mouth turns down, or wavers. */
const isLow = (mood: Mood) => mood === "sad" || mood === "dizzy";

/** What a machine without a face feels, in signs over it. */
function Sign({ mood, paint }: { mood: Mood; paint: Paint }) {
  if (mood === "sad")
    return (
      <path
        className="avatar-tear"
        d="M80 12c7 10 8 17 .8 17.8S72 23 80 12zM68 4c4.5 6.5 5 11 .5 11.5S63.5 11.5 68 4z"
      />
    );
  if (mood !== "dizzy") return null;
  const star =
    "m0-6.5 1.9 4.1 4.5.5-3.300 3 .9 4.4L0 3.300l-4 2.200.9-4.4-3.300-3 4.5-.5z";
  return (
    <>
      {[
        [19, 17],
        [80, 14],
        [88, 33],
      ].map(([x, y]) => (
        <path
          key={x}
          className="avatar-thin"
          fill={paint.gold}
          transform={`translate(${x} ${y}) scale(1.3)`}
          d={star}
        />
      ))}
    </>
  );
}

/** The other figurines, seen from the front like the model on the board. */
const FIGURES: Record<
  Exclude<PawnId, HatId>,
  (paint: Paint, mood: Mood) => ReactNode
> = {
  dog: (paint, mood) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M16 120c0-28 13-41 34-41s34 13 34 41z"
      />
      <path fill={paint.white} d="M33 120c0-20 6-29 17-29s17 9 17 29z" />
      <ellipse cx="50" cy="84" rx="29" ry="8" fill={paint.shadow} />
      <circle
        className="avatar-edge"
        cx="50"
        cy="48"
        r="31.5"
        fill={paint.tone}
      />
      <path
        className="avatar-gloss"
        d="M33 32c4-6 10-9 16-9 1 1 0 2-1 2-5 2-9 5-12 9-2 2-4 0-3-2z"
      />
      <path
        className="avatar-edge"
        fill={paint.deep}
        d="M26 25C12 21 3 35 5 53c1 13 9 20 16 14 8-7 10-26 5-42zM74 25c14-4 23 10 21 28-1 13-9 20-16 14-8-7-10-26-5-42z"
      />
      <path
        className="avatar-gloss"
        d="M12 40c1-5 4-8 7-9 1 1 1 2 0 3-2 2-4 5-4 8-1 2-4 1-3-2z"
      />
      <ellipse
        className="avatar-pale"
        cx="50"
        cy="62"
        rx="19.5"
        ry="14.5"
        fill={paint.white}
      />
      <path
        className="avatar-smile"
        d={
          mood === "sad"
            ? "M50 61v3M42 71.5q8-8 16 0"
            : mood === "dizzy"
              ? "M50 61v3M40.5 70q3.2-4.5 6.4 0t6.4 0 6.4 0"
              : "M50 61v4.5q-5 5-10 1M50 65.5q5 5 10 1"
        }
      />
      <path
        d="M41.5 53.5c0-4.5 3.5-6 8.5-6s8.5 1.5 8.5 6c0 5-4.5 8-8.5 8s-8.5-3-8.5-8z"
        fill="#3a2540"
      />
      <ellipse className="avatar-glint" cx="47" cy="51" rx="2.8" ry="1.5" />
      <circle cx="29" cy="59" r="6" fill={paint.blush} />
      <circle cx="71" cy="59" r="6" fill={paint.blush} />
      <Eyes mood={mood} left={36} right={64} y={43} size={4.6} />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M25 80c15 7 35 7 50 0l2 7.5c-16 7.5-38 7.5-54 0z"
      />
      <circle
        className="avatar-thin"
        cx="50"
        cy="92.5"
        r="6.5"
        fill={paint.gold}
      />
    </>
  ),
  car: (paint, mood) => (
    <>
      <rect x="13" y="82" width="20" height="27" rx="8" fill="#2f2b45" />
      <rect x="67" y="82" width="20" height="27" rx="8" fill="#2f2b45" />
      <rect x="33" y="10" width="34" height="16" rx="5" fill="#a8683e" />
      <path d="M33 19h34v2c0 3-2 5-5 5H38c-3 0-5-2-5-5z" fill="#83482a" />
      <path d="M40 10h6v16h-6zM54 10h6v16h-6z" fill="#ffe1a8" />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M26 30c1-6 5-8 10-8h28c5 0 9 2 10 8l7 30H19z"
      />
      <path fill={paint.glass} d="M31 33c0-2 2-3 4-3h30c2 0 4 1 4 3l5 23H26z" />
      <path
        d="M36 30h11l-9 26H27l4-23c0-2 2-3 5-3z"
        fill="#ffffff"
        opacity="0.5"
      />
      <rect
        className="avatar-edge"
        x="7"
        y="53"
        width="86"
        height="42"
        rx="16"
        fill={paint.bar}
      />
      <path
        className="avatar-gloss"
        d="M19 58c16-3 40-3 54-1 1 1 0 2-2 2-17-1-35 0-50 2-3 0-4-2-2-3z"
      />
      <rect x="36" y="69" width="28" height="12" rx="5" fill="#2f2b45" />
      <path
        d="M40 73h20M40 77h20"
        stroke="#8d86ad"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle className="avatar-pale" cx="22" cy="74" r="10.5" fill="#ffffff" />
      <circle className="avatar-pale" cx="78" cy="74" r="10.5" fill="#ffffff" />
      <circle cx="22" cy="74" r="7.5" fill={paint.gold} />
      <circle cx="78" cy="74" r="7.5" fill={paint.gold} />
      <rect
        className="avatar-pale"
        x="5"
        y="87"
        width="90"
        height="11"
        rx="5.5"
        fill={paint.white}
      />
      <Sign mood={mood} paint={paint} />
    </>
  ),
  cat: (paint, mood) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M18 120c0-27 13-39 32-39s32 12 32 39z"
      />
      <path fill={paint.white} d="M35 120c0-19 5-28 15-28s15 9 15 28z" />
      <ellipse cx="50" cy="85" rx="28" ry="7" fill={paint.shadow} />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M15 46 17 9c0-3 3-4 5-2l24 21zM85 46 83 9c0-3-3-4-5-2L54 28z"
      />
      <path d="M22 33l1-15 13 11zM78 33l-1-15-13 11z" fill="#ffa3a0" />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M50 23c22 0 36 12 36 31S72 85 50 85 14 73 14 54s14-31 36-31z"
      />
      <path
        className="avatar-gloss"
        d="M25 40c4-6 10-9 16-10 1 1 0 2-1 2-5 2-9 5-12 9-2 2-5 1-3-1z"
      />
      <path className="avatar-stripe" d="M50 27v10M41 29l2 8M59 29l-2 8" />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M50 60c4-3 21-1 21 8 0 7-13 11-21 5-8 6-21 2-21-5 0-9 17-11 21-8z"
      />
      <path
        className="avatar-smile"
        d={
          mood === "sad"
            ? "M50 64v3M43 73.5q7-7 14 0"
            : mood === "dizzy"
              ? "M50 64v3M41 72q3-4 6 0t6 0 6 0"
              : "M50 64v4q-4 4-8.5 1M50 68q4 4 8.5 1"
        }
      />
      <path
        d="M45 58.5c2-1.5 8-1.5 10 0 1 1-3 6-5 6s-6-5-5-6z"
        fill="#ff8a94"
      />
      <path
        className="avatar-whisker"
        d="M25 62 8 59M25 67.5 8 70M75 62l17-3M75 67.5 92 70"
      />
      <circle cx="26" cy="66" r="6" fill={paint.blush} />
      <circle cx="74" cy="66" r="6" fill={paint.blush} />
      <Eyes mood={mood} left={34} right={66} y={50} size={5.2} />
    </>
  ),
  rocket: (paint, mood) => (
    <>
      <path d="M34 95c0 10 7 14 16 21 9-7 16-11 16-21z" fill="#ff8a1f" />
      <path d="M41 95c1 7 5 9 9 14 4-5 8-7 9-14z" fill="#ffe27a" />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M29 60C14 69 9 84 11 104c7-8 14-11 25-12zM71 60c15 9 20 24 18 44-7-8-14-11-25-12z"
      />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M50 2c18 14 27 34 27 56 0 16-5 29-11 40H34C28 87 23 74 23 58 23 36 32 16 50 2z"
      />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M50 2c9 7 15 15 20 25-12 5-28 5-40 0C35 17 41 9 50 2z"
      />
      <path
        className="avatar-gloss"
        d="M31 40c1-3 3-4 5-3s1 3 0 5c-2 8-2 16-1 24 0 3-4 4-5 0-2-9-1-18 1-26z"
      />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M27 80c14 5 32 5 46 0l-2.5 8c-13 4-28 4-41 0z"
      />
      <circle
        className="avatar-pale"
        cx="50"
        cy="54"
        r="15.5"
        fill={paint.white}
      />
      <circle cx="50" cy="54" r="11" fill={paint.glass} />
      <path
        d="M42.5 53a8 8 0 0 1 9.5-7.5c-4 1.5-6.5 5-7 9.5-1.5 1-3 0-2.5-2z"
        fill="#ffffff"
        opacity="0.85"
      />
      <Sign mood={mood} paint={paint} />
    </>
  ),
  duck: (paint, mood) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M8 120c-2-28 13-41 42-41s44 13 42 41z"
      />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M10 120c-1-17 4-27 14-30 6 9 7 20 3 30zM90 120c1-17-4-27-14-30-6 9-7 20-3 30z"
      />
      <ellipse cx="50" cy="84" rx="30" ry="8" fill={paint.shadow} />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M42 24c-6-10-1-20 10-22 3 0 3 2 2 4-2 4 0 6 4 8 4 3 4 7 2 12z"
      />
      <circle
        className="avatar-edge"
        cx="50"
        cy="51"
        r="34"
        fill={paint.tone}
      />
      <path
        className="avatar-gloss"
        d="M28 38c4-8 11-12 19-13 1 1 0 2-1 2-6 2-11 6-14 12-2 3-5 2-4-1z"
      />
      {!isLow(mood) && (
        <path d="M31 69c8 13 30 13 38 0-8 2-30 2-38 0z" fill="#c55f08" />
      )}
      <path
        d="M28 66c3-8 13-12 22-12s19 4 22 12c1 3-9 7-22 7s-23-4-22-7z"
        fill={paint.gold}
      />
      <path
        d={
          mood === "sad"
            ? "M31 70c10-8 28-8 38 0"
            : mood === "dizzy"
              ? "M31 67q6.3-4.5 12.6 0t12.6 0 12.6 0"
              : "M29 66c12 3 30 3 42 0"
        }
        fill="none"
        stroke="#c56a05"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="M44.5 59.5h2.5M53 59.5h2.5"
        stroke="#a75f12"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="25" cy="60" r="6.5" fill={paint.blush} />
      <circle cx="75" cy="60" r="6.5" fill={paint.blush} />
      <Eyes mood={mood} left={35} right={65} y={45} size={5.2} />
    </>
  ),
  robot: (paint, mood) => (
    <>
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M17 120V99c0-8 6-13 14-13h38c8 0 14 5 14 13v21z"
      />
      <rect
        className="avatar-pale"
        x="33"
        y="96"
        width="34"
        height="24"
        rx="6"
        fill={paint.white}
      />
      <circle cx="43" cy="106" r="4" fill="#ff5a5f" />
      <circle cx="57" cy="106" r="4" fill={paint.gold} />
      <rect x="39" y="78" width="22" height="13" rx="3" fill={paint.steel} />
      <path d="M50 27V12" stroke="#8390ab" strokeWidth="4.5" />
      <circle cx="50" cy="9" r="7" fill="#ff5a5f" />
      <ellipse className="avatar-glint" cx="47.8" cy="6.4" rx="2.2" ry="1.6" />
      <rect x="4" y="42" width="15" height="25" rx="6" fill={paint.steel} />
      <rect x="81" y="42" width="15" height="25" rx="6" fill={paint.steel} />
      <rect
        className="avatar-edge"
        x="12"
        y="24"
        width="76"
        height="60"
        rx="18"
        fill={paint.tone}
      />
      <path
        className="avatar-gloss"
        d="M27 28.5h42c2 0 2 2.5 0 2.5H28c-4 0-6 2-7 4-1 1-3 0-2-2 1-3 4-4.5 8-4.5z"
      />
      <rect x="21" y="36" width="58" height="39" rx="11" fill="#22204a" />
      <path
        d="M32 36h13L31 75c-6-1-10-5-10-11V47c0-6 5-11 11-11z"
        fill="#ffffff"
        opacity="0.1"
      />
      <Eyes mood={mood} left={37} right={63} y={52} size={5.8} on="screen" />
      <path
        d={
          mood === "sad"
            ? "M43 68q7-5 14 0"
            : mood === "dizzy"
              ? "M41 67q3-4 6 0t6 0 6 0"
              : "M42 65.5q8 4.5 16 0"
        }
        fill="none"
        stroke="#8df0dd"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  ),
  boat: (paint, mood) => (
    <>
      <rect x="46" y="5" width="5.5" height="76" rx="2.5" fill="#a8683e" />
      <path
        className="avatar-edge"
        fill={paint.bar}
        d="M51.5 5c8-2 13 3 21 0l-5 6 5 6c-8 3-13-2-21 0z"
      />
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M54 22c20 11 32 29 35 50-12 3-24 3-35 0z"
      />
      <path
        className="avatar-fold"
        d="M59 38c8 6 14 14 18 23M59 53c5 4 9 8 12 13"
      />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M43 28C28 39 18 54 15 72c10 3 19 3 28 0z"
      />
      <path
        className="avatar-gloss"
        d="M37 42c1 0 2 1 1 3-6 6-9 13-11 21-1 2-4 2-3-1 2-9 6-17 13-23z"
      />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M7 79h86c-3 17-11 29-20 35H27C18 108 10 96 7 79z"
      />
      <rect
        className="avatar-pale"
        x="3"
        y="74"
        width="94"
        height="10"
        rx="5"
        fill={paint.white}
      />
      <circle
        cx="50"
        cy="94"
        r="6.5"
        fill="none"
        stroke="#ff5a5f"
        strokeWidth="4.5"
      />
      <path
        d="M50 85.3v4M50 98.7v4M41.3 94h4M54.7 94h4"
        stroke="#ffffff"
        strokeWidth="4.5"
      />
      {/* A strip of sea with rounded ends: the picture is cut on no side. */}
      <path
        d="M3 112v-3c0-8 12-8 20-3 9 6 18 6 27 0s18-6 27 0c8-5 20-5 20 3v3z"
        fill="#45bdf5"
      />
      <path
        d="M4 107c3-6 12-6 19-1 9 6 18 6 27 0s18-6 27 0c7-5 16-5 19 1"
        fill="none"
        stroke="#d9f2ff"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <Sign mood={mood} paint={paint} />
    </>
  ),
  dino: (paint, mood) => (
    <>
      <path
        className="avatar-pale"
        fill={paint.white}
        d="M50 1c2 0 10 15 10 18H40c0-3 8-18 10-18zM25 8c3 0 16 11 16 13L25 29c-1-2-2-21 0-21zM75 8c-3 0-16 11-16 13l16 8c1-2 2-21 0-21zM9 27c3-1 18 3 19 5L18 46C15 45 7 29 9 27zM91 27c-3-1-18 3-19 5l10 14c3-1 11-17 9-19z"
      />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M14 120c0-29 14-42 36-42s36 13 36 42z"
      />
      <path fill={paint.white} d="M32 120c0-21 6-31 18-31s18 10 18 31z" />
      <ellipse cx="50" cy="86" rx="32" ry="7" fill={paint.shadow} />
      <path
        className="avatar-edge"
        fill={paint.tone}
        d="M50 15c20 0 33 12 34 30 0 6 3 10 3 20 0 13-16 20-37 20S13 78 13 65c0-10 3-14 3-20 1-18 14-30 34-30z"
      />
      <path
        className="avatar-gloss"
        d="M26 33c4-7 10-10 17-11 1 1 0 2-1 2-5 2-9 5-12 10-2 3-5 1-4-1z"
      />
      {!isLow(mood) && (
        <path
          className="avatar-pale"
          fill={paint.white}
          d="M20 68c9 5 19 7 30 7s21-2 30-7c-2 9.5-13 13.5-30 13.5S22 77.5 20 68z"
        />
      )}
      <path
        className="avatar-smile"
        d={
          mood === "sad"
            ? "M28 76q22-14 44 0"
            : mood === "dizzy"
              ? "M26 73q8-7 16 0t16 0 16 0"
              : "M21 66q29 17 58 0"
        }
      />
      <ellipse cx="42.5" cy="55" rx="2.3" ry="2.9" className="avatar-nostril" />
      <ellipse cx="57.5" cy="55" rx="2.3" ry="2.9" className="avatar-nostril" />
      <circle cx="24" cy="58" r="6" fill={paint.blush} />
      <circle cx="76" cy="58" r="6" fill={paint.blush} />
      <Eyes mood={mood} left={33} right={67} y={40} size={5.4} />
    </>
  ),
};

function isHat(pawn: PawnId): pawn is HatId {
  return pawn in HATS;
}

/** The player's figurine as a bust, painted in the player's colour. */
export default function PawnPortrait({
  pawn,
  mood = "calm",
}: {
  pawn: PawnId;
  mood?: Mood;
}) {
  const id = useId();
  const paint = Object.fromEntries(
    PAINTS.map((name) => [name, `url(#${id}${name})`]),
  ) as Paint;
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
      <Paints id={id} />
      {isHat(pawn) ? (
        <Person hat={pawn} mood={mood} paint={paint} />
      ) : (
        FIGURES[pawn](paint, mood)
      )}
    </svg>
  );
}
