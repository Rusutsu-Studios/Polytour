import type { CSSProperties, ReactNode } from "react";
import type { ChanceCard, Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import {
  at,
  Bills,
  Box,
  Car,
  CityLot,
  Coins,
  Cup,
  Die,
  Drum,
  type Frame,
  framed,
  Ground,
  House,
  OnGround,
  OnWall,
  Opening,
  Palm,
  Road,
  SAND,
  SHADE,
  Slab,
  Town,
  Tree,
  tint,
  WALL,
  WALL_SHADE,
  Waves,
} from "./iso-kit.js";
import { PawnFigure } from "./PawnPortrait.js";
import {
  Airport,
  Island,
  Stadium,
  StartPlace,
  TaxOffice,
} from "./PlaceScene.js";

// One picture per surprise card, in the same small world as the place sheets.
// The tint of the town says what kind of card it is before it is read.
const GOOD = "#4fa56a";
const BAD = "#d4604c";
const TRAVEL = "#4a8fc4";
const KEPT = "#8875cc";
const SEA = "#7cc6d8";
const LAWN = "#d5e6c3";

type Figure = Omit<Parameters<typeof PawnFigure>[0], "seat">;
type Picture = {
  tint: string;
  /** The ground, off every edge; a pale town stands on it by default. */
  ground?: string;
  /** What the picture always shows, with its pawn and without. */
  frame: Frame;
  stamp?: Frame;
  subject: ReactNode;
  /** The player who drew the card, in the picture. */
  pawn?: Figure;
  pawnBehind?: boolean;
};

/** A paved square in the town, for what has no lot of its own. In a stamp its
    corners may leave the picture; what stands on it does not. */
function Square({ children }: { children: ReactNode }) {
  return (
    <>
      <g data-scenery="">
        <Box
          x={-2.3}
          y={-2.3}
          w={4.6}
          d={4.6}
          h={3}
          faces={[tint(20), tint(38), tint(52)]}
        />
        <Slab x={-2.1} y={-2.1} w={4.2} d={4.2} z={3} fill="#fff" />
      </g>
      <g transform="translate(0 -3)">{children}</g>
    </>
  );
}

/** A small lot with one house, for scenes that need two of them. */
function SmallLot({ owner }: { owner?: string }) {
  return (
    <g style={owner ? ({ "--owner": owner } as CSSProperties) : undefined}>
      <Box
        x={-1.35}
        y={-1.35}
        w={2.7}
        d={2.7}
        h={3}
        faces={["#fff", "#dfe6ea", "#c5d0d7"]}
      />
      <g transform="translate(0 -3)">
        <Slab x={-1.22} y={-1.22} w={2.44} d={2.44} fill="#b4d58c" />
        <House x={-0.85} y={-0.75} s={1.12} />
      </g>
    </g>
  );
}

const ICING = "#fdf0dd";

/** Icing that runs over the front edge of a round cake. */
function Icing({ cy, r, drops }: { cy: number; r: number; drops: number }) {
  return (
    <g stroke={ICING} strokeWidth={r > 40 ? 9 : 7} strokeLinecap="round">
      {Array.from({ length: drops }, (_, drop) => {
        const angle = (Math.PI * (drop + 0.5)) / drops;
        const x = Math.round(Math.cos(angle) * r * 0.97);
        const y = Math.round(cy + Math.sin(angle) * r * 0.48);
        return <path key={x} d={`M${x} ${y}v${3 + ((drop * 5) % 7)}`} />;
      })}
    </g>
  );
}

function Ticket() {
  return (
    <g transform="translate(-6 6)">
      <OnGround>
        <rect x="-2.3" y="-.9" width="5.2" height="2.5" rx=".2" fill={SHADE} />
      </OnGround>
      <g transform="matrix(1 .42 0 1 0 -38) rotate(-4)">
        <path
          d="M-84-34H84v72H-84V13a11 11 0 0 0 0-22Z"
          fill={tint(70)}
          transform="translate(-4 5)"
        />
        <path
          d="M-84-34H84V-9a11 11 0 0 0 0 22v25H-84V13a11 11 0 0 0 0-22Z"
          fill="var(--region)"
        />
        <path
          d="M-60-16l5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1Z"
          fill="#f3c04f"
          transform="translate(-2 0)"
        />
        <path
          d="M-38-28v60"
          stroke="#fff"
          strokeOpacity=".7"
          strokeWidth="2.5"
          strokeDasharray="5 5"
        />
        <text
          x="16"
          y="15"
          textAnchor="middle"
          fontSize="37"
          fontWeight="800"
          fill="#fff"
        >
          -50%
        </text>
      </g>
    </g>
  );
}

function Roadside() {
  return (
    <g data-scenery="">
      <Tree x={-3.6} y={-3.2} />
      <Tree x={3.4} y={-2.8} s={0.9} />
      <Tree x={-0.8} y={3.4} s={0.9} />
      <Tree x={-7.6} y={-2.9} s={0.9} />
      <Tree x={7.2} y={3.1} />
    </g>
  );
}

/** A painted arrow along the road; `back` turns it around. */
function RoadArrow({ back = false }: { back?: boolean }) {
  return (
    <OnGround>
      <path
        d="M-4.6-.35h2.3v-.65L-.6 0l-1.7 1v-.65h-2.3Z"
        fill="#fff"
        transform={back ? "translate(-5.2 0) scale(-1 1)" : undefined}
      />
    </OnGround>
  );
}

function Boat({ children }: { children: ReactNode }) {
  return (
    <>
      <ellipse
        cx="6"
        cy="19"
        rx="92"
        ry="24"
        fill="#fff"
        opacity=".45"
        data-scenery=""
      />
      <path
        d="M-86-22h150c14 0 24-3 30-9-2 26-18 50-34 50H-58C-74 19-84 0-86-22Z"
        fill="#fff"
      />
      <path
        d="M-84-6C-80 8-70 19-58 19H60c11 0 21-10 28-25Z"
        fill="var(--owner)"
      />
      <path
        d="M94-31c-2 26-18 50-34 50h-8c14-8 24-26 26-42 7-1 12-4 16-8Z"
        fill={SHADE}
      />
      {children}
    </>
  );
}

const crack = "M-150 6-96-8l16 12 34-14 22 16 30-12 20 14 40-16 30 14 54-10";

const ART: Record<ChanceCard, (roll?: number) => Picture> = {
  "Grand Tour": () => ({
    tint: TRAVEL,
    frame: [2, -33, 270, 216],
    ground: LAWN,
    subject: (
      <>
        <StartPlace />
        <Bills x={-1.3} y={2.6} pile={2} />
        <Coins x={1} y={3.2} pile={2} />
      </>
    ),
    pawn: { x: 92, y: 26, arms: "cheer", scale: 0.47 },
  }),
  Stranded: () => ({
    tint: BAD,
    frame: [0, -19, 244, 190],
    ground: SEA,
    subject: <Island />,
    pawn: { x: 6, y: 42, arms: "shrug", mood: "sorry" },
  }),
  "Jet Set": () => ({
    tint: TRAVEL,
    frame: [13, -45, 244, 218],
    ground: LAWN,
    subject: <Airport />,
  }),
  "Stadium Call": () => ({
    tint: TRAVEL,
    frame: [0, -1, 292, 178],
    ground: LAWN,
    subject: <Stadium />,
  }),
  Windfall: () => ({
    tint: GOOD,
    frame: [0, -20, 250, 178],
    stamp: [13, -24, 164, 156],
    subject: (
      <Square>
        <Bills x={-1.75} y={-1.7} pile={4} />
        <Bills x={0.1} y={-1.35} pile={2} />
        <Bills x={-1.4} y={-0.2} pile={3} />
        <Coins x={0.95} y={0.55} pile={5} />
        <Coins x={0.35} y={1.45} pile={3} />
        <Coins x={1.5} y={1.3} pile={2} />
      </Square>
    ),
    pawn: { x: 76, y: 2, arms: "cheer" },
    pawnBehind: true,
  }),
  "Parking Fine": () => ({
    tint: BAD,
    frame: [12, -36, 262, 170],
    stamp: [-8, -36, 222, 166],
    ground: "#efe1dc",
    subject: (
      <>
        <Road half={1.7} />
        <Roadside />
        <Car x={0.3} y={-0.2} s={1.55} color="#3f7fbf" />
        {/* The slip on the windscreen */}
        <g transform="translate(20 -26) rotate(-24)">
          <rect x="-9" y="-6" width="19" height="13" rx="1.5" fill="#fff" />
          <path d="M-5-2H6M-5 2h7" stroke="var(--owner)" strokeWidth="2.2" />
        </g>
        <g transform="translate(-86 -20)">
          <ellipse cx="6" cy="2" rx="12" ry="4" fill={SHADE} />
          <path d="M0 0v-52" stroke="#8794a0" strokeWidth="4" />
          <rect x="-20" y="-88" width="40" height="40" rx="8" fill="#2f6fd0" />
          <path
            d="M-6-56v-24h7a7.5 7.5 0 0 1 0 15h-7"
            fill="none"
            stroke="#fff"
            strokeWidth="5.5"
            strokeLinejoin="round"
          />
        </g>
      </>
    ),
    pawn: { x: 104, y: 6, arms: "shrug", mood: "sorry" },
    pawnBehind: true,
  }),
  Birthday: () => ({
    tint: GOOD,
    frame: [5, -19, 256, 176],
    stamp: [0, -26, 178, 158],
    subject: (
      <Square>
        <g transform="translate(0 6)">
          <ellipse cx="10" cy="2" rx="86" ry="41" fill={SHADE} />
          <Drum r={76} h={5} top="#fff" side="#cfd9e0" />
          <Drum cy={-6} r={60} h={26} top={ICING} side="#e9a2ab" />
          <Icing cy={-32} r={60} drops={9} />
          <Drum cy={-34} r={34} h={22} top={ICING} side="#c97fae" />
          <Icing cy={-56} r={34} drops={6} />
          {[
            [-11, -65, "#8875cc"],
            [12, -65, "#4a8fc4"],
            [-23, -56, "#74b06a"],
            [24, -56, "#f0a13a"],
            [0, -50, "#e2574a"],
          ].map(([x, y, fill]) => (
            <g key={fill} transform={`translate(${x} ${y})`}>
              <path d="M0 0v-17" stroke={String(fill)} strokeWidth="4.5" />
              <path d="M0-19c-5-4-2-9 0-13 2 4 5 9 0 13Z" fill="#f3a93c" />
            </g>
          ))}
        </g>
      </Square>
    ),
    pawn: { x: 96, y: 24, arms: "cheer" },
  }),
  Audit: () => ({
    tint: BAD,
    frame: [-3, -19, 268, 208],
    ground: "#efe1dc",
    subject: <TaxOffice />,
    pawn: { x: -104, y: 44, mood: "sorry" },
  }),
  "Guardian Angel": () => ({
    tint: KEPT,
    frame: [0, -22, 232, 172],
    subject: (
      <>
        <CityLot level={0} flag={false} plain />
        <g transform="translate(-2 -14)">
          <path
            stroke={tint(55)}
            strokeWidth="2"
            d="M-30-26c-14-26-46-38-66-22 14-1 18 5 17 10-10-2-18 2-21 9 10-1 14 4 14 8-7 0-12 3-14 8 14 6 42 8 70-13Z"
            fill="#fff"
          />
          <path
            stroke={tint(55)}
            strokeWidth="2"
            d="M34-26c14-26 46-38 66-22-14-1-18 5-17 10 10-2 18 2 21 9-10-1-14 4-14 8 7 0 12 3 14 8-14 6-42 8-70-13Z"
            fill="#e4e9f3"
          />
          <House x={-0.85} y={-0.75} s={1.45} />
          <ellipse
            cx="6"
            cy="-72"
            rx="26"
            ry="9"
            fill="none"
            stroke="#f3c04f"
            strokeWidth="6"
          />
        </g>
      </>
    ),
  }),
  Coupon: () => ({
    tint: KEPT,
    frame: [0, -20, 246, 180],
    stamp: [-8, -31, 204, 160],
    subject: (
      <Square>
        <Ticket />
      </Square>
    ),
  }),
  Earthquake: () => ({
    tint: BAD,
    frame: [9, -9, 284, 172],
    subject: (
      <>
        <CityLot level={0} flag={false} plain />
        <g transform="translate(0 4)">
          <path
            d={`${crack}v14l-54 8-30-12-40 14-20-10-30 12-22-14-34 12-16-10-54 10Z`}
            fill="#4d3b35"
            transform="scale(.62 .9)"
          />
          <g transform="translate(-34 -8) rotate(-13)">
            <House x={-0.85} y={-0.75} s={1.2} />
          </g>
          <g transform="translate(44 6) rotate(12)">
            <House x={-0.75} y={-0.65} s={1} />
          </g>
          <path
            d="m-98-52-15-7m9 26-15 2M112-46l14-9m-4 27 16 1"
            stroke="var(--region)"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </g>
      </>
    ),
  }),
  "Land Swap": () => ({
    tint: TRAVEL,
    frame: [0, -7, 280, 176],
    ground: "#e4eef5",
    subject: (
      <>
        <g transform="translate(-62 0)">
          <SmallLot />
        </g>
        <g transform="translate(62 0)">
          <SmallLot owner="#e8a63a" />
        </g>
        <g
          fill="none"
          stroke="var(--region)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-34-62C-14-84 20-84 40-66m1-17v18H22" />
          <path d="M34 48C14 68-20 68-40 52m-1 17V51h19" />
        </g>
      </>
    ),
  }),
  Detour: (roll) => ({
    tint: BAD,
    frame: [-24, -12, 246, 168],
    ground: "#efe1dc",
    subject: (
      <>
        <Road half={1.9} />
        <RoadArrow back />
        <Roadside />
        <Die x={1.9} y={0} value={roll} />
      </>
    ),
  }),
  Contractor: () => ({
    tint: GOOD,
    frame: [0, -38, 232, 208],
    subject: (
      <>
        <CityLot level={1} flag={false} />
        <g transform="translate(58 -12)">
          <Box
            x={-0.55}
            y={-0.55}
            w={1.1}
            d={1.1}
            h={6}
            faces={["#fff", "#dfe6ea", "#c5d0d7"]}
          />
          <g
            fill="none"
            stroke="#e8a63a"
            strokeWidth="4"
            strokeLinejoin="round"
          >
            <path d="M-6-4v-94M6-4v-94M-6-4l12-12-12-12 12-12-12-12 12-12-12-12 12-12-12-10" />
            <path d="M-98-98H38M-98-98 0-116 38-98" />
          </g>
          <path d="M22-98h16v14H22Z" fill="#7c8890" />
          <path d="M-78-98v18" stroke="#5b6872" strokeWidth="2.4" />
          <path d="M-90-70h24v16h-24Z" fill={WALL} />
          <path d="M-78-70h12v16h-12Z" fill={WALL_SHADE} />
          <path d="m-95-68 17-14 17 14Z" fill="var(--owner)" />
        </g>
      </>
    ),
  }),
  "Rescue Boat": () => ({
    tint: GOOD,
    frame: [32, -30, 314, 176],
    ground: SEA,
    subject: (
      <>
        <Waves d="M-168-52c9-5 14-5 23 0s14 5 23 0M-182 26c9-5 14-5 23 0s14 5 23 0M112 46c9-5 14-5 23 0s14 5 23 0M-40 58c9-5 14-5 23 0s14 5 23 0" />
        <g transform="translate(112 -42)">
          <ellipse cy="6" rx="74" ry="28" fill="#a8dbe6" data-scenery="" />
          <ellipse cy="4" rx="58" ry="21" fill={SAND} />
          <Palm x={0.4} y={0} s={1} />
          <Palm x={1.2} y={-0.6} s={0.75} />
        </g>
        <g transform="translate(-26 10)">
          <Boat>
            <path d="M-52-22h62v-32h-54c-5 0-8 3-8 8Z" fill="#fff" />
            <path d="M10-54h20l12 32H10Z" fill="#dbe3e9" />
            <path d="M-44-46h20v13h-20Zm26 0H2v13h-20Z" fill="#5fa3b5" />
            <path d="M14-46h11l5 13H14Z" fill="#3f7f92" />
            <path d="M-36-54v-14h14v14Z" fill="var(--owner)" />
            <circle
              cx="-18"
              cy="1"
              r="13"
              fill="none"
              stroke="#fff"
              strokeWidth="8"
            />
            <circle
              cx="-18"
              cy="1"
              r="13"
              fill="none"
              stroke="#f0a13a"
              strokeWidth="8"
              strokeDasharray="10.2 10.2"
            />
          </Boat>
        </g>
      </>
    ),
  }),
  Escape: () => ({
    tint: KEPT,
    frame: [-37, -26, 300, 190],
    ground: SEA,
    subject: (
      <>
        <Waves d="M-168 6c9-5 14-5 23 0s14 5 23 0M96 56c9-5 14-5 23 0s14 5 23 0M112-58c9-5 14-5 23 0s14 5 23 0M-60 66c9-5 14-5 23 0s14 5 23 0" />
        <g transform="translate(-112 -46)">
          <ellipse cy="6" rx="78" ry="30" fill="#a8dbe6" data-scenery="" />
          <ellipse cy="4" rx="62" ry="23" fill={SAND} />
          <Palm x={-0.2} y={0.2} s={1.15} />
          <Palm x={0.8} y={-0.7} s={0.85} />
        </g>
        <g transform="translate(18 16)">
          <ellipse
            cx="4"
            cy="12"
            rx="86"
            ry="38"
            fill="#fff"
            opacity=".4"
            data-scenery=""
          />
          {[-1.5, -0.9, -0.3, 0.3, 0.9].map((y) => (
            <Box
              key={y}
              x={-1.9}
              y={y}
              w={3.8}
              d={0.56}
              h={8}
              faces={["#c89c6a", "#a87c50", "#8d6b4c"]}
            />
          ))}
          <path d="M8-12v-88" stroke="#8d6b4c" strokeWidth="5" />
          <path d="M12-98C44-82 62-58 66-30L12-20Z" fill="#fff" />
          <path
            d="M12-52c20 0 38 2 50 8 2 5 3 9 4 14l-54 10Z"
            fill="var(--owner)"
          />
        </g>
      </>
    ),
    pawn: { x: -16, y: 22, arms: "cheer", scale: 0.44 },
  }),
  Charity: () => ({
    tint: BAD,
    frame: [0, -23, 246, 184],
    stamp: [0, -30, 164, 164],
    subject: (
      <Square>
        <Shadow />
        <Box
          x={-1.25}
          y={-1.25}
          w={2.5}
          d={2.5}
          h={52}
          faces={["#fff", "#f3f6f7", "#d5dee4"]}
        />
        <Slab x={-0.75} y={-0.12} w={1.5} d={0.24} z={52} fill="#5b6872" />
        <OnWall wall="left" x={0} y={1.25} z={26}>
          <path
            d="M0 17C-24 2-22-19-9-19-3-19 0-14 0-11c0-3 3-8 9-8C22-19 24 2 0 17Z"
            fill="var(--region)"
          />
        </OnWall>
        <g transform="translate(0 -84)">
          <ellipse rx="15" ry="15" fill="#f3c04f" />
          <ellipse rx="9.5" ry="9.5" fill="#e3ad3b" />
        </g>
        <Coins x={1.9} y={0.6} pile={3} />
        <Coins x={0.7} y={1.9} pile={2} />
      </Square>
    ),
    pawn: { x: -86, y: 26 },
  }),
  Tailwind: (roll) => ({
    tint: TRAVEL,
    frame: [-20, -19, 246, 170],
    ground: LAWN,
    subject: (
      <>
        <Road half={1.9} />
        <g transform="translate(74 37)">
          <RoadArrow />
        </g>
        <Roadside />
        <Die x={-1.5} y={0} value={roll} />
        <path
          d="M-126-44c20-8 34 6 54-2M-134-16c16-6 28 4 44-2M14-58c22-8 38 6 60-2"
          fill="none"
          stroke="#fff"
          strokeWidth="6"
          strokeLinecap="round"
        />
      </>
    ),
  }),
  "Forced Sale": () => ({
    tint: BAD,
    frame: [0, -9, 232, 170],
    subject: (
      <>
        <CityLot level={1} flag={false} />
        <g transform="translate(-44 32)">
          <ellipse cx="8" rx="18" ry="6" fill={SHADE} />
          <path d="M0 0v-70" stroke="#8d6b4c" strokeWidth="6" />
          <path
            d="M-34-74h68v38h-68Z"
            fill="#fff"
            stroke="var(--region)"
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <path d="M-14-63h20l13 8-13 8h-20Z" fill="var(--region)" />
          <circle cx="-7" cy="-55" r="2.8" fill="#fff" />
        </g>
      </>
    ),
  }),
  Shield: () => ({
    tint: KEPT,
    frame: [0, -21, 232, 172],
    subject: (
      <>
        <CityLot level={3} flag={false} />
        <g transform="translate(0 -32)">
          <path
            d="M0-62 44-46v34C44 20 24 42 0 54-24 42-44 20-44-12v-34Z"
            fill="#fff"
          />
          <path
            d="M0-52 35-39v27C35 13 19 31 0 42-19 31-35 13-35-12v-27Z"
            fill="#3d7fd1"
          />
          <path d="M0-52 35-39v27C35 13 19 31 0 42Z" fill="#2f69b4" />
          <path
            d="m-15-4 11 12L17-16"
            fill="none"
            stroke="#fff"
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </>
    ),
  }),
  Patron: () => ({
    tint: GOOD,
    frame: [0, -27, 232, 184],
    subject: (
      <>
        <CityLot level={2} flag={false} />
        <Coins x={1.5} y={0.8} pile={6} />
        <Coins x={0.9} y={1.5} pile={4} />
        <g transform="translate(-6 -80)">
          <path d="m-26 12-6-28 17 12 15-21 15 21 17-12-6 28Z" fill="#f3c04f" />
          <path d="M-26 12h52v7h-52Z" fill="#d39a2c" />
        </g>
      </>
    ),
  }),
  "Fan Trip": () => ({
    tint: BAD,
    frame: [0, -28, 232, 186],
    subject: (
      <>
        <CityLot level={4} flag={false} />
        <g transform="translate(-62 24) scale(.8)">
          <ellipse cx="8" rx="28" ry="8" fill={SHADE} />
          <Cup />
        </g>
        <path
          d="M-84-46C-60-30-34-26-6-34M30-34c20 6 40 2 58-12"
          fill="none"
          stroke="#8794a0"
          strokeWidth="2"
        />
        {[
          [-72, -39, "#e2574a"],
          [-54, -32, "#f3c04f"],
          [-34, -29, "#4a8fc4"],
          [44, -31, "#74b06a"],
          [60, -33, "#e2574a"],
          [76, -40, "#8875cc"],
        ].map(([x, y, fill]) => (
          <path key={x} d={`M${x} ${y}h12l-6 13Z`} fill={String(fill)} />
        ))}
      </>
    ),
    pawn: { x: 70, y: 36, arms: "cheer", scale: 0.42 },
  }),
  Gift: () => ({
    tint: BAD,
    frame: [0, -22, 232, 174],
    subject: (
      <>
        <CityLot level={0} flag={false} plain />
        <g transform="translate(0 -3)">
          <Shadow />
          <Box
            x={-1.25}
            y={-1.25}
            w={2.5}
            d={2.5}
            h={46}
            faces={["#e58a78", "#d4604c", "#b04a39"]}
          />
          <Box
            x={-1.4}
            y={-1.4}
            w={2.8}
            d={2.8}
            z={46}
            h={13}
            faces={["#eda493", "#dd705c", "#bb5443"]}
          />
          <Slab x={-1.4} y={-0.28} w={2.8} d={0.56} z={59} fill="#f8d77d" />
          <Slab x={-0.28} y={-1.4} w={0.56} d={2.8} z={59} fill="#f8d77d" />
          <Opening
            wall="left"
            plane={1.41}
            from={-0.28}
            to={0.28}
            z={0}
            h={59}
            fill="#f3c04f"
          />
          <Opening
            wall="right"
            plane={1.41}
            from={-0.28}
            to={0.28}
            z={0}
            h={59}
            fill="#dba535"
          />
          <g transform="translate(0 -60)">
            <path d="M0 0C-12-26-44-26-40-8c3 11 26 12 40 8Z" fill="#f3c04f" />
            <path d="M0 0c12-26 44-26 40-8C37 3 14 4 0 0Z" fill="#dba535" />
            <ellipse rx="8" ry="6" fill="#f8d77d" />
          </g>
        </g>
      </>
    ),
  }),
  "Roll Again": () => ({
    tint: GOOD,
    frame: [0, -16, 246, 172],
    stamp: [-3, -21, 192, 154],
    subject: (
      <Square>
        <Die x={-0.85} y={0.75} value={5} />
        <Die x={0.85} y={-0.75} value={5} />
        <OnGround>
          <path d="M1.7 1.05A2 2 0 0 1-1.5 1.4M1.9 .4v1h-1" fill="none" />
        </OnGround>
        <g
          fill="none"
          stroke="var(--region)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M-52-62C-26-88 26-88 50-64m3-20v21H31" />
        </g>
      </Square>
    ),
  }),
  "Power Cut": () => ({
    tint: BAD,
    frame: [0, -25, 232, 190],
    subject: (
      <>
        <CityLot level={4} flag={false} />
        <g transform="translate(4 -14)">
          <path
            d="M20-86-34 8H-6l-16 58L40-30H10Z"
            fill="#15191e"
            opacity=".18"
            transform="translate(5 5)"
          />
          <path
            d="M20-86-34 8H-6l-16 58L40-30H10Z"
            fill="#f3c04f"
            stroke="#fff"
            strokeWidth="5"
            strokeLinejoin="round"
          />
        </g>
      </>
    ),
  }),
};

function Shadow() {
  return (
    <polygon
      points={[
        at(-1.25, 1.25),
        at(1.25, 1.25),
        at(2.4, 0.8),
        at(2.4, -1.6),
        at(1.25, -1.25),
      ].join(" ")}
      fill={SHADE}
    />
  );
}

/** The picture of a card; a player's own pawn joins it when a card is drawn. */
export default function CardArt({
  card,
  roll,
  seat,
  wide = false,
  className,
}: {
  card: ChanceCard;
  roll?: number;
  seat?: Seat;
  /** Edge to edge with its surroundings, instead of a stamp of the subject. */
  wide?: boolean;
  className?: string;
}) {
  const {
    tint: region,
    ground,
    frame,
    stamp = frame,
    subject,
    pawn,
    pawnBehind,
  } = ART[card](roll);
  const figure = wide && pawn && seat !== undefined && (
    <PawnFigure seat={seat} {...pawn} />
  );
  const night = card === "Power Cut";
  return (
    <svg
      className={className}
      {...framed(wide ? frame : stamp)}
      style={
        {
          "--region": region,
          "--owner": seat === undefined ? region : PLAYER_COLORS[seat],
          ...(night && { "--region": "#7d93c9", "--paper": "#26314f" }),
        } as CSSProperties
      }
      aria-hidden="true"
      focusable="false"
    >
      <Ground fill={ground ?? tint(wide ? 5 : 14)} />
      {wide && !ground && <Town seed={card.length} />}
      {pawnBehind && figure}
      {subject}
      {!pawnBehind && figure}
    </svg>
  );
}
