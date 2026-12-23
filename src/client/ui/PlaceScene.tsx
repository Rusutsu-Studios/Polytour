import type { CSSProperties, ReactNode } from "react";
import type { BuildLevel } from "../../shared/board/types.js";
import {
  at,
  Box,
  CityLot,
  Coins,
  Cup,
  Dust,
  Flag,
  type Frame,
  framed,
  GLASS,
  GLASS_SHADE,
  Ground,
  HOUSE_WALLS,
  House,
  Lounger,
  Opening,
  Palm,
  Parasol,
  Poly,
  Road,
  SAND,
  SHADE,
  Shadow,
  Slab,
  STONE,
  Town,
  Tree,
  tint,
  Waves,
} from "./iso-kit.js";

// Aerial views of the spaces: the place in full colour, the town around it a
// pale model in the tint of its country, off every edge. Whatever may run off
// an edge is marked `data-scenery`; a test checks that nothing else does.

/** The sea on the left, the resort on its sand. */
function BeachLot({ flag }: { flag: boolean | null }) {
  const shore = (out: number) =>
    `M${-86 + out}-900C${-70 + out}-300 ${-150 + out}-120 ${-128 + out}-52S${-134 + out} 14 ${-66 + out} 40 ${6 + out} 86 ${24 + out} 150 ${-30 + out} 600 ${10 + out} 900H-900V-900Z`;
  return (
    <>
      <g data-scenery="">
        <path d={shore(9)} fill="#fff" />
        <path d={shore(0)} fill="#a8dbe6" />
        <path d={shore(-34)} fill="#7cc6d8" />
        <Waves d="M-236-34c9-5 14-5 23 0s14 5 23 0M-216 40c9-5 14-5 23 0s14 5 23 0M-104 92c9-5 14-5 23 0s14 5 23 0M-206-96c9-5 14-5 23 0s14 5 23 0M-330 6c9-5 14-5 23 0s14 5 23 0M-330 96c9-5 14-5 23 0s14 5 23 0" />
      </g>
      <Palm x={-2.2} y={-1.2} s={1.15} />
      <Palm x={1.1} y={-2.5} s={1} />
      <House x={-1.35} y={-1.35} s={1.75} />
      <Dust x={0.1} y={-0.1} s={0.95} />
      <Palm x={2.7} y={-1.3} s={1.25} />
      <Parasol x={-1.1} y={1.65} s={1.2} />
      <Lounger x={-0.4} y={1.75} />
      <Parasol x={1.75} y={1.1} s={1.3} />
      <Lounger x={2.45} y={1.2} />
      {flag && <Flag x={2.05} y={-0.25} s={1.25} />}
    </>
  );
}

export function Island() {
  return (
    <>
      <Waves d="M-168-52c9-5 14-5 23 0s14 5 23 0M-182 46c9-5 14-5 23 0s14 5 23 0M112 76c9-5 14-5 23 0s14 5 23 0M112-58c9-5 14-5 23 0s14 5 23 0M-40-92c9-5 14-5 23 0s14 5 23 0" />
      <g data-scenery="">
        <ellipse cy="22" rx="138" ry="62" fill="#a8dbe6" />
        <ellipse cy="20" rx="116" ry="51" fill="#fff" opacity=".75" />
      </g>
      <ellipse cy="18" rx="110" ry="47" fill={SAND} />
      <ellipse cx="-18" cy="8" rx="62" ry="24" fill="#b4d58c" />
      <Palm x={-1.3} y={-0.1} s={1.55} />
      <Palm x={-0.7} y={-1.5} s={1.15} />
      <Palm x={0.5} y={1.5} s={1.05} />
      <Parasol x={2.3} y={0.3} s={1.2} />
      <Lounger x={2.9} y={0.9} />
    </>
  );
}

export function StartPlace() {
  return (
    <>
      <Road half={1.9} />
      <g data-scenery="">
        <Tree x={-3.6} y={-2.7} />
        <Tree x={5.3} y={-2.9} s={0.9} />
        <Tree x={-2.6} y={3.1} s={0.9} />
        <Tree x={3.2} y={3} s={0.8} />
      </g>
      {[0, 1, 2, 3, 4, 5].flatMap((row) =>
        [0, 1].map((column) => (
          <Slab
            key={`${row}:${column}`}
            x={2.3 + column * 0.5}
            y={-1.5 + row * 0.5}
            w={0.5}
            d={0.5}
            fill={(row + column) % 2 ? "#15191e" : "#fff"}
          />
        )),
      )}
      <Poly
        points={[
          at(-3.7, 0),
          at(-2, -1.2),
          at(-2, -0.48),
          at(1.5, -0.48),
          at(1.5, 0.48),
          at(-2, 0.48),
          at(-2, 1.2),
        ]}
        fill="#fff"
      />
      <g transform="translate(6 -30)">
        <Shadow x={-1.5} y={-3} w={3} d={1.8} reach={1.3} />
        <Box x={-1.7} y={-3.2} w={3.4} d={2.2} h={5} faces={STONE} />
        <g transform="translate(0 -5)">
          <Box x={-1.5} y={-3} w={3} d={1.8} h={30} faces={HOUSE_WALLS} />
          {[0, 1, 2, 3].map((column) => (
            <Opening
              key={column}
              wall="left"
              plane={-1.2}
              from={-1.25 + column * 0.7}
              to={-0.85 + column * 0.7}
              z={0}
              h={26}
              fill="#bfd3c8"
            />
          ))}
          <Box
            x={-1.7}
            y={-3.2}
            w={3.4}
            d={2.2}
            z={30}
            h={6}
            faces={["#4f9c76", "#2f7f5a", "#226347"]}
          />
        </g>
      </g>
    </>
  );
}

export function Stadium() {
  return (
    <>
      <ellipse cx="14" cy="28" rx="142" ry="68" fill={SHADE} />
      <path d="M-132 14v-30h264v30a132 62 0 0 1-264 0Z" fill="#e9eef1" />
      <path d="M0 76a132 62 0 0 0 132-62v-30H0Z" fill="#cdd7de" />
      {[-112, -84, -52, -18, 18, 52, 84, 112].map((x) => (
        <path
          key={x}
          d={`M${x} ${Math.round(10 + 62 * Math.sqrt(1 - (x / 132) ** 2))}v-20`}
          stroke={x < 0 ? "#8b7bc8" : "#6f5fae"}
          strokeWidth="9"
        />
      ))}
      <ellipse cy="-16" rx="132" ry="62" fill="#fff" />
      <ellipse cy="-15" rx="122" ry="56" fill="#8b7bc8" />
      <ellipse cy="-11" rx="102" ry="45" fill="#b0a4de" />
      <ellipse cy="-7" rx="84" ry="35" fill="#fff" />
      <ellipse cy="-6" rx="79" ry="32" fill="#86c078" />
      <g
        transform="translate(0 -6)"
        fill="none"
        stroke="#fff"
        strokeWidth="2.2"
      >
        <path d="M-66 0 0-27M66 0 0 27M-33-14 33 14" />
        <ellipse rx="17" ry="8" />
      </g>
      <ellipse cy="-3" rx="21" ry="7" fill={SHADE} />
      <g transform="translate(0 -4)">
        <Cup />
      </g>
    </>
  );
}

export function Airport() {
  return (
    <>
      <Road half={1.8} />
      <g data-scenery="">
        {[-9, -7, -5, 4.6, 6.6, 8.6].map((x) => (
          <Slab key={x} x={x} y={-0.08} w={1.2} d={0.16} fill="#fff" />
        ))}
        <Tree x={2.5} y={-2.9} s={0.9} />
        <Tree x={3.9} y={-2.7} s={0.75} />
        <Tree x={-1.6} y={2.9} s={0.9} />
        <Tree x={3.4} y={3} s={0.8} />
      </g>
      <Shadow x={-4.3} y={-3.2} w={0.8} d={0.8} reach={1.2} />
      <Box x={-4.3} y={-3.2} w={0.8} d={0.8} h={34} faces={HOUSE_WALLS} />
      <Box
        x={-4.6}
        y={-3.5}
        w={1.4}
        d={1.4}
        z={34}
        h={11}
        faces={["#fff", GLASS, GLASS_SHADE]}
      />
      <Shadow x={-2.7} y={-3.7} w={4} d={1.5} reach={0.9} />
      <Box x={-2.7} y={-3.7} w={4} d={1.5} h={20} faces={HOUSE_WALLS} />
      {[0, 1, 2, 3, 4].map((bay) => (
        <Opening
          key={bay}
          wall="left"
          plane={-2.2}
          from={-2.5 + bay * 0.75}
          to={-1.95 + bay * 0.75}
          z={4}
          h={11}
          fill={GLASS}
        />
      ))}
      <g transform="translate(2 8)">
        <path d="M-74 38 60-28l20 16-130 62Z" fill={SHADE} />
        <path d="M-6-24-60-58h17L34-34Z" fill="#cfd9e0" />
        <path
          d="M-82 10C-70 0 44-56 62-58c12-1 18 7 9 14-14 11-116 62-132 62-8 0-20-4-21-8Z"
          fill="#fff"
        />
        <path
          d="M-82 10c1 4 13 8 21 8 16 0 118-51 132-62 2-2 3-4 3-6-22 18-134 66-156 60Z"
          fill="#cfd9e0"
        />
        <path d="M-6-14 22 44h17L34-34Z" fill="#e6ecef" />
        <path d="m-6-14 28 58h6L4-19Z" fill="#cfd9e0" />
        <path d="M-80 6-96-26h13l27 22Z" fill="#d5543c" />
        <path d="m48-52 12-5c6 0 9 1 11 4l-14 6Z" fill={GLASS_SHADE} />
        <path
          d="M-46 0-40-3M-32-7l6-3M-18-14l6-3M12-28l6-3M26-35l6-3"
          stroke={GLASS}
          strokeWidth="4.5"
          strokeLinecap="round"
        />
      </g>
    </>
  );
}

const WHEEL = [
  "#dd5a43",
  "#f0a13a",
  "#f3cf4f",
  "#74b06a",
  "#4a9fc4",
  "#5a78c9",
  "#9468c4",
  "#e07ab2",
] as const;

/** The wheel printed on the Chance spaces. */
function Wheel() {
  const spoke = (index: number) => {
    const angle = ((index + 0.5) * Math.PI) / 4;
    return `${Math.round(Math.cos(angle) * 118)} ${Math.round(Math.sin(angle) * 58)}`;
  };
  return (
    <>
      <ellipse cx="12" cy="40" rx="142" ry="70" fill={SHADE} />
      <path d="M-132 8v16a132 65 0 0 0 264 0V8Z" fill="#b9862f" />
      <ellipse cy="8" rx="132" ry="65" fill="#f3c04f" />
      <ellipse cy="8" rx="124" ry="61" fill="#fff" />
      <g transform="translate(0 8)">
        {WHEEL.map((fill, index) => (
          <path
            key={fill}
            d={`M0 0 ${spoke(index)}A118 58 0 0 1 ${spoke(index + 1)}Z`}
            fill={fill}
            stroke="#fff"
            strokeWidth="2.5"
          />
        ))}
        <path d="M-32 0v9a32 16 0 0 0 64 0V0Z" fill="#d9e0e5" />
        <ellipse rx="32" ry="16" fill="#fff" />
      </g>
      <g transform="translate(0 -10)">
        <path
          d="M-13-29c0-9 6-15 14-15s14 5 14 13c0 11-13 11-13 21"
          fill="none"
          stroke="#15191e"
          strokeWidth="8"
          strokeLinecap="round"
        />
        <circle cx="2" cy="4" r="5.2" fill="#15191e" />
      </g>
    </>
  );
}

export function TaxOffice() {
  return (
    <>
      <g transform="translate(-14 -2)">
        <Shadow x={-2.4} y={-2.2} w={4.8} d={3.2} reach={1.6} />
        {[0, 1, 2].map((step) => (
          <Box
            key={step}
            x={-2.9 + step * 0.25}
            y={-2.6 + step * 0.25}
            w={5.8 - step * 0.5}
            d={4.2 - step * 0.5}
            z={step * 4}
            h={4}
            faces={STONE}
          />
        ))}
        <g transform="translate(0 -12)">
          <Box
            x={-1.9}
            y={-1.7}
            w={3.8}
            d={2.1}
            h={40}
            faces={["#fff", "#cbd5db", "#bcc8d0"]}
          />
          {[0, 1, 2, 3, 4].map((column) => (
            <Box
              key={column}
              x={-2.05 + column * 0.9}
              y={0.52}
              w={0.42}
              d={0.42}
              h={40}
              faces={["#fff", "#fff", "#d5dee4"]}
            />
          ))}
          <Box x={-2.25} y={-1.9} w={4.5} d={2.95} z={40} h={7} faces={STONE} />
          <Poly
            points={[at(-2.25, 1.05, 47), at(2.25, 1.05, 47), at(0, 1.05, 74)]}
            fill="#eef2f5"
          />
          <Poly
            points={[
              at(0, 1.05, 74),
              at(2.25, 1.05, 47),
              at(2.25, -1.9, 47),
              at(0, -1.9, 74),
            ]}
            fill="#7c8890"
          />
        </g>
      </g>
      <Coins x={3.4} y={0.1} pile={3} />
      <Coins x={2.9} y={1.5} pile={4} />
      <Coins x={3.9} y={1.1} pile={2} />
    </>
  );
}

export type Place =
  | { kind: "city"; level: BuildLevel; tile: number }
  | {
      kind:
        | "resort"
        | "start"
        | "island"
        | "championship"
        | "world-tour"
        | "chance"
        | "tax";
    };

/** The ground each place stands on, and what its picture always shows. */
const LOOK: Record<Place["kind"], { ground: string; frame: Frame }> = {
  city: { ground: "", frame: [0, -8, 232, 186] },
  resort: { ground: SAND, frame: [16, -18, 242, 192] },
  island: { ground: "#7cc6d8", frame: [0, -19, 244, 190] },
  start: { ground: "#d5e6c3", frame: [17, -36, 238, 210] },
  championship: { ground: "#d5e6c3", frame: [0, -1, 292, 178] },
  "world-tour": { ground: "#d5e6c3", frame: [13, -45, 244, 218] },
  chance: { ground: "#f8ecd0", frame: [0, 16, 292, 170] },
  tax: { ground: "#e1e8ec", frame: [-2, -19, 266, 208] },
};

function scenery(place: Place, flag: boolean | null): ReactNode {
  switch (place.kind) {
    case "city":
      return (
        <g transform="translate(0 22)">
          <Town seed={place.tile} />
          <CityLot level={place.level} flag={flag} />
        </g>
      );
    case "resort":
      return <BeachLot flag={flag} />;
    case "island":
      return <Island />;
    case "start":
      return <StartPlace />;
    case "championship":
      return <Stadium />;
    case "world-tour":
      return <Airport />;
    case "chance":
      return <Wheel />;
    case "tax":
      return <TaxOffice />;
  }
}

/** Edge to edge at any size, and never cut: see `framed`. */
export default function PlaceScene({
  place,
  region,
  owner = "#97a5ae",
  flag = false,
  frame,
  className = "",
  children,
}: {
  place: Place;
  /** The country's colour tints the town around a city. */
  region: string;
  owner?: string;
  /** An owned place flies a flag; `null` keeps room for one still to plant. */
  flag?: boolean | null;
  /** For a picture with more than the place in it. */
  frame?: Frame;
  className?: string;
  /** What stands in front of the place. */
  children?: ReactNode;
}) {
  const look = LOOK[place.kind];
  return (
    <svg
      className={`place-scene ${className}`}
      {...framed(frame ?? look.frame)}
      style={{ "--region": region, "--owner": owner } as CSSProperties}
      aria-hidden="true"
      focusable="false"
    >
      <Ground fill={look.ground || tint(5)} />
      {scenery(place, flag)}
      {children}
    </svg>
  );
}
