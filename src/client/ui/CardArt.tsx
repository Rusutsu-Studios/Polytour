import type { ReactNode } from "react";
import type { ChanceCard } from "../../shared/engine/index.js";
import "./CardArt.css";

// The palette of styles/tokens.css: SVG attributes cannot read a variable.
const NUIT = "#2a1a5e";
const WHITE = "#ffffff";
const SHADE = "#cfc5f4";
const YELLOW = "#ffc928";
const GOLD = "#e09600";
const PINK = "#ff4f8b";
const VIOLET = "#6b4de6";
const SKY = "#45bdf5";
const SEA = "#2f97cf";
const MINT = "#1fbf8c";
const LEAF = "#2fae5c";
const GRASS = "#8bdc62";
const RED = "#e8352e";
const SAND = "#ffdf94";
const WOOD = "#b9733c";

const PIPS: Record<number, string> = {
  1: "M0 0h0",
  2: "M-11-11h0M11 11h0",
  3: "M-12-12h0M0 0h0M12 12h0",
  4: "M-11-11h0M11-11h0M-11 11h0M11 11h0",
  5: "M-12-12h0M12-12h0M0 0h0M-12 12h0M12 12h0",
  6: "M-11-13h0M11-13h0M-11 0h0M11 0h0M-11 13h0M11 13h0",
};

/** A die face; the catalogue, which has no roll yet, shows a question mark. */
function Die({ value, at }: { value?: number; at: string }) {
  return (
    <g transform={at}>
      <rect x="-25" y="-25" width="50" height="50" rx="13" fill={WHITE} />
      {value === undefined ? (
        <text className="card-art-mark" y="14" fontSize="40" fill={PINK}>
          ?
        </text>
      ) : (
        <path d={PIPS[value]} fill="none" strokeWidth="10" />
      )}
    </g>
  );
}

/** A house seen from the front, standing on `y = 0` and centred on `x = 0`. */
function House({ at, roof }: { at: string; roof: string }) {
  return (
    <g transform={at}>
      <path d="M-20 0v-28h40V0z" fill={WHITE} />
      <path d="M-28-25 0-50l28 25z" fill={roof} />
      <path d="M-7 0v-16H7V0z" fill={YELLOW} />
    </g>
  );
}

function Coin({ at, size = 1 }: { at: string; size?: number }) {
  return (
    <g transform={`${at} scale(${size})`}>
      <circle cy="3" r="14" fill={GOLD} />
      <circle r="14" fill={YELLOW} />
      <path
        d="m0-8 2.4 4.9 5.4.8-3.9 3.8.9 5.4L0 4.4l-4.8 2.5.9-5.4-3.9-3.8 5.4-.8z"
        fill={GOLD}
        stroke="none"
      />
    </g>
  );
}

/** An arrow drawn as a thick ribbon with the same outline as every toy. */
function Arrow({ d, tone = WHITE }: { d: string; tone?: string }) {
  return (
    <g fill="none">
      <path d={d} strokeWidth="13" />
      <path d={d} strokeWidth="7" stroke={tone} />
    </g>
  );
}

function Palm({ at }: { at: string }) {
  return (
    <g transform={at}>
      <path d="M-4 0c0-20 2-33 8-48l7 3C5-31 4-16 5 0z" fill={WOOD} />
      <path
        d="M8-47c-8-12-22-13-32-3 8-2 12 0 14 5-6 3-9 9-8 17 8-10 17-15 26-19zM8-47c4-14 17-20 30-14-8 1-11 5-11 9 8 1 12 7 13 15-10-8-20-10-32-10zM8-47c-5-11-1-22 10-28-2 7 0 10 4 12-4 5-9 9-14 16z"
        fill={LEAF}
      />
    </g>
  );
}

const WAVES =
  "c8-7 16-7 24 0s16 7 24 0 16-7 24 0 16 7 24 0 16-7 24 0 8 4 14 2v44H-10z";

/** One subject per card on its own colour, readable as a thumbnail. */
const ART: Record<ChanceCard, (roll?: number) => [string, ReactNode]> = {
  "Grand Tour": () => [
    SKY,
    <>
      <path d="M-6 126V98c40-16 92-16 132 0v28z" fill={GRASS} />
      <path d="M43 18h7v82h-7z" fill={WOOD} />
      <circle cx="46.5" cy="15" r="6" fill={YELLOW} />
      <path d="M50 24c16-7 28 8 46 1v40c-18 7-30-8-46-1z" fill={WHITE} />
      <path
        d="M50 24c5-2 10-2 15 0v13c-5-2-10-2-15 0zM80 28c5 1 10 0 16-3v13c-6 3-11 3-16 3zM65 37c5 2 10 3 15 4v13c-5-1-10-2-15-4zM50 51c5-2 10-2 15-1v13c-5-1-10-1-15 1zM80 54c5 1 10 0 16-2v13c-6 2-11 3-16 2z"
        fill={NUIT}
        stroke="none"
      />
      <path d="M50 24c16-7 28 8 46 1v40c-18 7-30-8-46-1z" fill="none" />
    </>,
  ],
  Stranded: () => [
    "#ff9a5c",
    <>
      <circle cx="90" cy="34" r="17" fill={YELLOW} />
      <path d={`M-10 88${WAVES}`} fill={SKY} />
      <path d="M14 94c10-20 66-20 78 0z" fill={SAND} />
      <Palm at="translate(48 84) scale(1.05)" />
      <g transform="translate(94 98) rotate(-24)">
        <path d="M-24-12h48c-2 14-10 22-24 22s-22-8-24-22z" fill={RED} />
        <path d="M-3-12v-26" fill="none" strokeWidth="5" />
        <path d="M-3-36c10 1 16 8 18 18L-3-16z" fill={WHITE} />
      </g>
      <path d={`M-10 104${WAVES}`} fill={SEA} />
    </>,
  ],
  "Jet Set": () => [
    SKY,
    <>
      <path
        d="M12 104c-10-3-8-18 4-17 2-12 20-14 25-3 10-5 20 4 15 13 6 3 4 9-3 9H16z"
        fill={WHITE}
      />
      <path
        d="M84 40c-7-2-6-13 3-12 3-9 16-9 19-1 9-2 13 11 4 13z"
        fill={WHITE}
      />
      <g transform="translate(60 60) rotate(-24)">
        <path d="M-4-6-22-40h13L22-6z" fill={PINK} />
        <path d="M-44-4-58-30h13L-26-4z" fill={PINK} />
        <path
          d="M-54 1c-3-8 4-12 12-12h70c16 0 28 6 28 12s-12 13-28 13h-60C-44 14-51 9-54 1z"
          fill={WHITE}
        />
        <path d="M36-8c8 1 13 4 16 8H38z" fill={SKY} />
        <path d="M-28-1h0M-14-1h0M0-1h0M14-1h0" fill="none" strokeWidth="6" />
        <path d="M6 6-16 42H-2L30 7z" fill={PINK} />
      </g>
    </>,
  ],
  "Stadium Call": () => [
    PINK,
    <>
      <path d="M22 60V22M98 60V22" fill="none" strokeWidth="5" />
      <path d="M12 12h20v14H12zM88 12h20v14H88z" fill={YELLOW} />
      <path d="M10 62v22c0 32 100 32 100 0V62z" fill={VIOLET} />
      <path
        d="M27 78v24M45 84v25M75 84v25M93 78v24"
        fill="none"
        stroke={SHADE}
        strokeWidth="5"
      />
      <ellipse cx="60" cy="62" rx="50" ry="25" fill={WHITE} />
      <ellipse cx="60" cy="64" rx="37" ry="16" fill={GRASS} />
      <path
        d="M60 48v32M51 64a9 4.5 0 1 0 18 0 9 4.5 0 1 0-18 0"
        fill="none"
        stroke={WHITE}
      />
    </>,
  ],
  Windfall: () => [
    MINT,
    <>
      <path
        d="M46 20c8 6 20 6 28 0 6-4 11 4 6 10l-9 11H49l-9-11c-5-6 0-14 6-10z"
        fill={SAND}
      />
      <path
        d="M49 44C28 56 16 78 24 94c7 14 65 14 72 0 8-16-4-38-25-50z"
        fill={SAND}
      />
      <path d="M44 40h32v8H44z" fill={PINK} />
      <Coin at="translate(60 76)" size={1.25} />
      <Coin at="translate(101 40) rotate(16)" size={0.86} />
      <Coin at="translate(18 48) rotate(-14)" size={0.72} />
      <Coin at="translate(104 98) rotate(10)" size={0.72} />
    </>,
  ],
  "Parking Fine": () => [
    RED,
    <>
      <path d="M36 60h9v56h-9z" fill={SHADE} />
      <rect x="12" y="14" width="56" height="56" rx="13" fill="#236cce" />
      <text className="card-art-mark" x="40" y="59" fontSize="48" fill={WHITE}>
        P
      </text>
      <g transform="translate(82 76) rotate(9)">
        <path d="M-22-34h44v66l-7-5-8 5-7-5-7 5-8-5-7 5z" fill={WHITE} />
        <path
          d="M-12-20h24M-12-9h24"
          fill="none"
          strokeWidth="5"
          stroke={SHADE}
        />
        <path d="M-12 7h13" fill="none" strokeWidth="6" stroke={RED} />
      </g>
    </>,
  ],
  Birthday: () => [
    YELLOW,
    <>
      <path d="M12 98h96c0 10-20 14-48 14s-48-4-48-14z" fill={WHITE} />
      <path d="M22 66h76v34H22z" fill={PINK} />
      <path
        d="M22 62c0-6 5-10 12-10h52c7 0 12 4 12 10v10c0 8-13 8-13 0 0 12-17 12-17 0 0 7-16 7-16 0 0 12-17 12-17 0 0 8-13 8-13 0z"
        fill={WHITE}
      />
      {[38, 60, 82].map((x) => (
        <g key={x} transform={`translate(${x} 0)`}>
          <path d="M-4 32h8v20h-8z" fill={SKY} />
          <path d="M0 10c8 9 7 17 0 17s-8-8 0-17z" fill="#ff9a5c" />
        </g>
      ))}
    </>,
  ],
  Audit: () => [
    "#ff9a5c",
    <>
      <g transform="translate(50 56) rotate(-7)">
        <path d="M-30-42h42l18 18v62h-60z" fill={WHITE} />
        <path d="M12-42v18h18z" fill={SHADE} />
        <path
          d="M-19-20h18M-19-7h30M-19 6h22"
          fill="none"
          strokeWidth="5"
          stroke={SHADE}
        />
      </g>
      <path d="m88 88 17 18" fill="none" strokeWidth="17" />
      <path d="m88 88 17 18" fill="none" strokeWidth="10" stroke={VIOLET} />
      <circle cx="74" cy="72" r="22" fill="#d9f2ff" strokeWidth="6" />
      <path
        d="M62 68c2-7 7-11 14-11"
        fill="none"
        stroke={WHITE}
        strokeWidth="5"
      />
    </>,
  ],
  "Guardian Angel": () => [
    VIOLET,
    <>
      <path
        d="M54 70C46 40 24 28 6 34c8 4 8 9 5 13 8 1 9 6 7 10 7 0 9 5 8 9 8-2 13 1 28 4zM66 70c8-30 30-42 48-36-8 4-8 9-5 13-8 1-9 6-7 10-7 0-9 5-8 9-8-2-13 1-28 4z"
        fill={WHITE}
      />
      <path
        d="M60 104C36 86 28 72 34 60c6-10 20-9 26 3 6-12 20-13 26-3 6 12-2 26-26 44z"
        fill={PINK}
      />
      <path
        d="M44 62c-3 3-4 7-2 11"
        fill="none"
        stroke={WHITE}
        strokeWidth="5"
      />
      <ellipse cx="60" cy="26" rx="24" ry="9" fill="none" strokeWidth="12" />
      <ellipse
        cx="60"
        cy="26"
        rx="24"
        ry="9"
        fill="none"
        strokeWidth="6"
        stroke={YELLOW}
      />
    </>,
  ],
  Coupon: () => [
    MINT,
    <g key="coupon" transform="translate(60 60) rotate(-12)">
      <path
        d="M-52-30H52v18a12 12 0 0 0 0 24v18H-52V12a12 12 0 0 0 0-24z"
        fill={WHITE}
      />
      <path
        d="M-22-28v56"
        fill="none"
        stroke={SHADE}
        strokeWidth="4"
        strokeDasharray="7 7"
      />
      <path d="M-22-30H-52v18a12 12 0 0 1 0 24v18h30z" fill={YELLOW} />
      <text className="card-art-mark" x="15" y="13" fontSize="35" fill={PINK}>
        -50%
      </text>
    </g>,
  ],
  Earthquake: () => [
    "#ff9a5c",
    <>
      <path d="M-6 126V88h132v38z" fill={WOOD} />
      <path
        d="m62 86-14 14 14 8-8 20h18l8-20-12-8 12-14z"
        fill={NUIT}
        stroke="none"
      />
      <g transform="translate(40 88) rotate(-13)">
        <path d="M-22 0v-34h32L4-18l8 8L6 0z" fill={WHITE} />
        <path d="M-30-30 6-62 16-46 6-30z" fill={RED} />
        <path d="M-14-22h11v11h-11z" fill={SKY} />
      </g>
      <g transform="translate(84 88) rotate(14)">
        <path d="M22 0v-34h-28l-8 14 8 10-6 10z" fill={WHITE} />
        <path d="M30-30-6-62l-6 18 8 14z" fill={RED} />
        <path d="M3-22h11v11H3z" fill={SKY} />
      </g>
      <path
        d="M14 30 4 24M20 16l-6-9M106 30l10-6M100 16l6-9"
        fill="none"
        strokeWidth="5"
      />
    </>,
  ],
  "Land Swap": () => [
    SKY,
    <>
      <path d="M-6 126V88h132v38z" fill={GRASS} />
      <House at="translate(33 92) scale(.94)" roof={RED} />
      <House at="translate(87 92) scale(.94)" roof={VIOLET} />
      <Arrow d="M34 32C46 14 74 14 86 32m-14-2 15 3 3-15" tone={YELLOW} />
      <Arrow d="M86 104c-12 12-40 12-52 0m14 2-15-3-2 14" tone={YELLOW} />
    </>,
  ],
  Detour: (roll) => [
    PINK,
    <>
      <Arrow d="M104 104V40c0-22-30-22-46-8L22 58m22 4L20 60l4-24" />
      <Die value={roll} at="translate(54 86) rotate(-10)" />
    </>,
  ],
  Contractor: () => [
    YELLOW,
    <>
      <path d="M-6 126v-22h132v22z" fill={GRASS} />
      <House at="translate(46 106) scale(1.3)" roof={RED} />
      <g transform="translate(86 50) rotate(34)">
        <path d="M-5-8H5v58H-5z" fill={WOOD} />
        <path d="M-24-26h34c8 0 13 5 15 13l-9 5H-24z" fill={SHADE} />
      </g>
    </>,
  ],
  "Rescue Boat": () => [
    SKY,
    <>
      <path d="M34 20h30v24H34z" fill={WHITE} />
      <path d="M40 26h18v12H40z" fill={SKY} />
      <path d="M22 44h58l8 24H20z" fill={WHITE} />
      <path d="M4 66h110c-6 22-16 34-30 38H34C18 100 8 86 4 66z" fill={RED} />
      <circle cx="58" cy="82" r="17" fill="none" strokeWidth="14" />
      <circle
        cx="58"
        cy="82"
        r="17"
        fill="none"
        strokeWidth="8"
        stroke={WHITE}
      />
      <circle
        cx="58"
        cy="82"
        r="17"
        fill="none"
        strokeWidth="8"
        stroke={RED}
        strokeLinecap="butt"
        strokeDasharray="13.35 13.35"
      />
      <path d={`M-10 104${WAVES}`} fill={SEA} />
    </>,
  ],
  Escape: () => [
    SKY,
    <>
      <path d={`M-10 86${WAVES}`} fill={SEA} />
      <path d="M72 94c4-12 40-12 46 0z" fill={SAND} />
      <Palm at="translate(98 88) scale(.6)" />
      <g transform="translate(52 56) rotate(-38)">
        <path
          d="M-42 0a23 23 0 0 1 45-8h44v16H36v12H24V8h-9v10H4A23 23 0 0 1-42 0z"
          fill={YELLOW}
        />
        <circle cx="-20" r="9" fill={SKY} />
        <path
          d="M-34-6c3-5 6-8 11-9"
          fill="none"
          stroke={WHITE}
          strokeWidth="4"
        />
      </g>
      <path d={`M-10 104${WAVES}`} fill={SEA} />
    </>,
  ],
  Charity: () => [
    "#ff9a5c",
    <>
      <path d="M20 58h80v50H20z" fill={PINK} />
      <path d="M14 46h92v16H14z" fill={WHITE} />
      <path d="M42 54h36" fill="none" strokeWidth="6" />
      <path
        d="M60 100C46 90 41 82 45 75c4-6 12-5 15 2 3-7 11-8 15-2 4 7-1 15-15 25z"
        fill={WHITE}
      />
      <Coin at="translate(60 26) rotate(12)" size={1.2} />
      <path d="M36 20v14M84 20v14" fill="none" stroke={WHITE} strokeWidth="5" />
    </>,
  ],
  Tailwind: (roll) => [
    MINT,
    <>
      <path
        d="M4 26h38c14 0 14-20 1-20-7 0-10 5-9 10M4 44h22"
        fill="none"
        stroke={WHITE}
        strokeWidth="6"
      />
      <Arrow
        d="M14 104h50c24 0 42-14 42-44V34M88 48l18-20 11 21"
        tone={YELLOW}
      />
      <Die value={roll} at="translate(54 72) rotate(9)" />
    </>,
  ],
  "Forced Sale": () => [
    "#ff9a5c",
    <>
      <path d="M-6 126v-20h132v20z" fill={GRASS} />
      <House at="translate(44 108) scale(1.42)" roof={VIOLET} />
      <path d="M62 48c10-18 20-24 28-26" fill="none" />
      <g transform="translate(84 58) rotate(14)">
        <path d="M0-34 20-16v44h-40v-44z" fill={RED} />
        <circle cy="-18" r="5" fill={WHITE} />
        <path
          d="M0-4v20m-9-9 9 10 9-10"
          fill="none"
          stroke={WHITE}
          strokeWidth="6"
        />
      </g>
    </>,
  ],
  Shield: () => [
    SKY,
    <>
      <path
        d="M60 10c14 9 28 13 44 13v32c0 27-18 46-44 57C34 101 16 82 16 55V23c16 0 30-4 44-13z"
        fill={VIOLET}
      />
      <path
        d="M60 26c9 5 19 9 29 10v20c0 18-11 32-29 41z"
        fill="#8a70f5"
        stroke="none"
      />
      <path
        d="M60 26c9 5 19 9 29 10v20c0 18-11 32-29 41-18-9-29-23-29-41V36c10-1 20-5 29-10z"
        fill="none"
        stroke={WHITE}
        strokeWidth="4"
      />
      <Arrow d="m42 62 13 14 24-29" tone={YELLOW} />
    </>,
  ],
  Patron: () => [
    VIOLET,
    <>
      <path d="M-6 126v-20h132v20z" fill={GRASS} />
      <House at="translate(45 108) scale(1.3)" roof={PINK} />
      <path
        d="M21 40 15 13l17 10L45 5l13 18 17-10-6 27z"
        fill={YELLOW}
        transform="translate(0 4)"
      />
      <Coin at="translate(96 98)" />
      <Coin at="translate(96 87)" />
      <Coin at="translate(96 76)" />
    </>,
  ],
  "Fan Trip": () => [
    PINK,
    <>
      <path
        d="M34 24H20c-3 18 6 28 20 28M86 24h14c3 18-6 28-20 28"
        fill="none"
        strokeWidth="13"
      />
      <path
        d="M34 24H20c-3 18 6 28 20 28M86 24h14c3 18-6 28-20 28"
        fill="none"
        strokeWidth="7"
        stroke={GOLD}
      />
      <path d="M32 10h56c2 36-8 52-28 56-20-4-30-20-28-56z" fill={YELLOW} />
      <path d="M52 62h16v14H52z" fill={GOLD} />
      <g transform="translate(60 88) rotate(-9)">
        <path d="M-56-13H56v26H-56z" fill={WHITE} />
        <path
          d="M-40-13h16v26h-16zM-8-13H8v26H-8zM24-13h16v26H24z"
          fill={VIOLET}
        />
        <path
          d="M-56-8h-7M-56 0h-7M-56 8h-7M56-8h7M56 0h7M56 8h7"
          fill="none"
          strokeWidth="4"
        />
      </g>
    </>,
  ],
  Gift: () => [
    VIOLET,
    <>
      <House at="translate(60 60) scale(1.02)" roof={YELLOW} />
      <path d="M22 58h76v50H22z" fill={PINK} />
      <path d="M14 50h92v18H14z" fill="#ff7cab" />
      <path d="M52 50h16v58H52z" fill={WHITE} />
      <path d="m18 48-11-22 24 6zM102 48l11-22-24 6z" fill={WHITE} />
    </>,
  ],
  "Roll Again": () => [
    MINT,
    <>
      <Arrow
        d="M99.5 45.6A42 42 0 1 1 74.4 20.5M63 8l11.4 12.5-16.5 7"
        tone={YELLOW}
      />
      <Die value={6} at="translate(60 62) rotate(-9) scale(.9)" />
    </>,
  ],
  "Power Cut": () => [
    "#3b2a78",
    <>
      <path
        d="M60 12c24 0 38 17 38 36 0 14-7 22-14 30-4 4-5 8-5 12H41c0-4-1-8-5-12-7-8-14-16-14-30 0-19 14-36 38-36z"
        fill="#8d86a8"
      />
      <path
        d="M36 40c2-8 7-13 14-15"
        fill="none"
        stroke={SHADE}
        strokeWidth="5"
      />
      <path d="M43 90h34v18c0 4-6 8-17 8s-17-4-17-8z" fill={SHADE} />
      <path d="M43 99h34" fill="none" />
      <path d="M68 30 46 58h14l-6 24 24-32H62z" fill={YELLOW} />
      <path d="M12 104 106 14" fill="none" strokeWidth="15" />
      <path d="M12 104 106 14" fill="none" strokeWidth="8" stroke={RED} />
    </>,
  ],
};

/** The rays of the sky, spread behind each subject. */
const RAYS =
  "M60 60-30 34v-40zM60 60 14-40h40zM60 60 94-40h42zM60 60 160 22v40zM60 60l100 42v44zM60 60l42 100H58zM60 60 18 160h-44zM60 60-40 104V60z";

/** Every card is an original drawing in the outline of the toys around it. */
export default function CardArt({
  card,
  roll,
  className = "",
}: {
  card: ChanceCard;
  roll?: number;
  className?: string;
}) {
  const [background, subject] = ART[card](roll);
  return (
    <svg
      className={`card-art ${className}`}
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="120" height="120" fill={background} stroke="none" />
      <path className="card-art-rays" d={RAYS} />
      {subject}
    </svg>
  );
}
