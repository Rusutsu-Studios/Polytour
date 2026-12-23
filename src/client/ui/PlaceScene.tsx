import type { CSSProperties, ReactNode } from "react";
import type { BuildLevel } from "../../shared/board/types.js";

// Aerial views of the spaces, drawn on one 2:1 isometric grid: x runs down to
// the right, y down to the left, z up. The place itself is in full colour, the
// town around it a pale model in the tint of its country, off every edge.
const U = 24;
const V = 12;
type Faces = readonly [top: string, left: string, right: string];
type Block = { x: number; y: number; w: number; d: number };

const at = (x: number, y: number, z = 0) =>
  `${Math.round((x - y) * U * 10) / 10},${Math.round(((x + y) * V - z) * 10) / 10}`;
const tint = (percent: number) =>
  `color-mix(in srgb, var(--region) ${percent}%, #fff)`;
const roof = (percent: number, other = "#fff") =>
  `color-mix(in srgb, var(--owner) ${percent}%, ${other})`;

const WALL = "#fff";
const WALL_SHADE = "#dbe3e9";
const GLASS = "#5fa3b5";
const GLASS_SHADE = "#3f7f92";
const TRUNK = "#8d6b4c";
const LEAF = "#74b06a";
const LEAF_SHADE = "#4f8f55";
const SAND = "#f6e6bd";
const SHADE = "rgb(21 25 30 / 9%)";
const STONE: Faces = ["#fff", "#e6ecef", "#cbd5db"];
const HOUSE_WALLS: Faces = [WALL_SHADE, WALL, WALL_SHADE];

function Poly({ points, fill }: { points: string[]; fill: string }) {
  return <polygon points={points.join(" ")} fill={fill} />;
}

/** A flat rectangle on the ground, or at a height. */
function Slab({
  x,
  y,
  w,
  d,
  z = 0,
  fill,
}: Block & { z?: number; fill: string }) {
  return (
    <Poly
      points={[
        at(x, y, z),
        at(x + w, y, z),
        at(x + w, y + d, z),
        at(x, y + d, z),
      ]}
      fill={fill}
    />
  );
}

/** An opening on the left wall (`plane` is y) or on the right one (x). */
function Opening({
  wall,
  plane,
  from,
  to,
  z,
  h,
  fill,
}: {
  wall: "left" | "right";
  plane: number;
  from: number;
  to: number;
  z: number;
  h: number;
  fill: string;
}) {
  const spot = (along: number, height: number) =>
    wall === "left" ? at(along, plane, height) : at(plane, along, height);
  return (
    <Poly
      points={[spot(from, z), spot(to, z), spot(to, z + h), spot(from, z + h)]}
      fill={fill}
    />
  );
}

/** A block lit from the left. */
function Box({
  x,
  y,
  w,
  d,
  h,
  z = 0,
  faces: [top, left, right],
}: Block & { h: number; z?: number; faces: Faces }) {
  return (
    <>
      <Opening
        wall="left"
        plane={y + d}
        from={x}
        to={x + w}
        z={z}
        h={h}
        fill={left}
      />
      <Opening
        wall="right"
        plane={x + w}
        from={y}
        to={y + d}
        z={z}
        h={h}
        fill={right}
      />
      <Slab x={x} y={y} w={w} d={d} z={z + h} fill={top} />
    </>
  );
}

function Shadow({ x, y, w, d, reach }: Block & { reach: number }) {
  return (
    <Poly
      points={[
        at(x, y + d),
        at(x + w, y + d),
        at(x + w + reach, y + d - reach * 0.35),
        at(x + w + reach, y - reach * 0.35),
        at(x + w, y),
        at(x, y),
      ]}
      fill={SHADE}
    />
  );
}

type Spot = { x: number; y: number; s?: number };

/** A gabled house under its owner's roof. */
function House({ x, y, s = 1 }: Spot) {
  const w = 1.5 * s;
  const d = 1.2 * s;
  const h = 19 * s;
  const ridge = 15.5 * s;
  const eave = 0.12 * s;
  const mid = y + d / 2;
  const front = y + d + eave;
  return (
    <>
      <Shadow x={x} y={y} w={w} d={d} reach={1.05 * s} />
      <Box x={x} y={y} w={w} d={d} h={h} faces={HOUSE_WALLS} />
      <Poly
        points={[
          at(x + w, y, h),
          at(x + w, y + d, h),
          at(x + w, mid, h + ridge),
        ]}
        fill={WALL_SHADE}
      />
      <Poly
        points={[
          at(x - eave, front, h - 2 * s),
          at(x + w + eave, front, h - 2 * s),
          at(x + w + eave, mid, h + ridge),
          at(x - eave, mid, h + ridge),
        ]}
        fill="var(--owner)"
      />
      <Opening
        wall="left"
        plane={y + d}
        from={x + 0.2 * s}
        to={x + 0.55 * s}
        z={7 * s}
        h={7 * s}
        fill={GLASS}
      />
      <Opening
        wall="left"
        plane={y + d}
        from={x + 0.92 * s}
        to={x + 1.25 * s}
        z={0}
        h={13 * s}
        fill="#6d5846"
      />
      <Opening
        wall="right"
        plane={x + w}
        from={y + 0.4 * s}
        to={y + 0.8 * s}
        z={7 * s}
        h={8 * s}
        fill={GLASS_SHADE}
      />
    </>
  );
}

/** Floors of windows between white bands, crowned in the owner's colour. */
function Tower({ floors, spire }: { floors: number; spire: boolean }) {
  const [x, y, w, d] = [-1.15, -1.25, 2.35, 2];
  const storey = 15;
  const h = floors * storey + 6;
  const windows = (wall: "left" | "right") => {
    const start = wall === "left" ? x : y;
    const length = wall === "left" ? w : d;
    const count = wall === "left" ? 4 : 3;
    const step = length / count;
    return Array.from({ length: floors * count }, (_, index) => {
      const floor = Math.floor(index / count);
      const from = start + ((index % count) + 0.2) * step;
      return (
        <Opening
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed grid of windows.
          key={`${wall}${index}`}
          wall={wall}
          plane={wall === "left" ? y + d : x + w}
          from={from}
          to={from + step * 0.6}
          z={floor * storey + (floor === 0 ? 1 : 5)}
          h={floor === 0 ? 11 : 8}
          fill={wall === "left" ? GLASS : GLASS_SHADE}
        />
      );
    });
  };
  return (
    <>
      <Shadow x={x} y={y} w={w} d={d} reach={1.5} />
      <Box x={x} y={y} w={w} d={d} h={h} faces={HOUSE_WALLS} />
      {windows("left")}
      {windows("right")}
      <Box
        x={x - 0.1}
        y={y - 0.1}
        w={w + 0.2}
        d={d + 0.2}
        z={h}
        h={7}
        faces={[roof(82), "var(--owner)", roof(78, "#15191e")]}
      />
      <Slab
        x={x + 0.12}
        y={y + 0.12}
        w={w - 0.24}
        d={d - 0.24}
        z={h + 7}
        fill={roof(62)}
      />
      {spire ? (
        <>
          <Poly
            points={[
              at(x + 0.4, y + d - 0.4, h + 7),
              at(x + w - 0.4, y + d - 0.4, h + 7),
              at(x + w / 2, y + d / 2, h + 40),
            ]}
            fill="#f3c04f"
          />
          <Poly
            points={[
              at(x + w - 0.4, y + d - 0.4, h + 7),
              at(x + w - 0.4, y + 0.4, h + 7),
              at(x + w / 2, y + d / 2, h + 40),
            ]}
            fill="#c98f28"
          />
        </>
      ) : (
        <Box
          x={x + 0.35}
          y={y + 0.35}
          w={0.9}
          d={0.8}
          z={h + 7}
          h={8}
          faces={["#fff", "#eef2f5", "#cfd9e0"]}
        />
      )}
    </>
  );
}

/** Something standing on the ground, drawn around its foot. */
function Standing({ x, y, s = 1, children }: Spot & { children: ReactNode }) {
  const [cx, cy] = at(x, y).split(",");
  return <g transform={`translate(${cx} ${cy}) scale(${s})`}>{children}</g>;
}

function Tree(spot: Spot) {
  return (
    <Standing {...spot}>
      <ellipse cx="5" cy="1" rx="10" ry="4" fill={SHADE} />
      <path d="M0 0v-9" stroke={TRUNK} strokeWidth="2.6" />
      <circle cy="-16" r="9.5" fill={LEAF_SHADE} />
      <circle cx="-2.4" cy="-18.4" r="6.6" fill={LEAF} />
    </Standing>
  );
}

function Palm(spot: Spot) {
  return (
    <Standing {...spot}>
      <ellipse cx="10" cy="1" rx="15" ry="4.6" fill={SHADE} />
      <path
        d="M0 0c-2.6-14-.6-27 5.4-38"
        fill="none"
        stroke={TRUNK}
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M5-38c-9-7-20-5-25 4 9-3 17-2 25-4Zm0 0c1-10-6-17-16-17 7 4 10 11 16 17Zm0 0c2-10 11-15 20-12-8 2-13 7-20 12Zm0 0c10-5 20 0 23 10-7-5-15-7-23-10Z"
        fill={LEAF_SHADE}
      />
      <path
        d="M5-38c-9-2-17 4-18 14 6-7 12-10 18-14Zm0 0c7 1 14 7 13 17-4-7-8-12-13-17Z"
        fill={LEAF}
      />
    </Standing>
  );
}

function Parasol(spot: Spot) {
  return (
    <Standing {...spot}>
      <ellipse cx="9" cy="2" rx="15" ry="5.5" fill={SHADE} />
      <path d="M0 0v-24" stroke="#b9a27f" strokeWidth="2.2" />
      <path
        d="M-18-19c2-12 10-17 18-17s16 5 18 17c-10 5-26 5-36 0Z"
        fill="#fff"
      />
      <path
        d="M-18-19c2-12 10-17 18-17-6 4-9 10-10 19.6-3-.5-6-1.3-8-2.6ZM0-36c6 4 9 10 10 19.6 3-.5 6-1.3 8-2.6C16-31 8-36 0-36Z"
        fill="var(--owner)"
      />
    </Standing>
  );
}

function Lounger({ x, y }: Spot) {
  return <Slab x={x} y={y} w={0.5} d={1.2} z={2} fill="#fff" />;
}

function Flag(spot: Spot) {
  return (
    <Standing {...spot}>
      <ellipse cx="4" rx="7" ry="2.6" fill={SHADE} />
      <path d="M0 0v-31" stroke="#6d7881" strokeWidth="2.2" />
      <path d="M1-31c7-3 12 3 20 0v13c-8 3-13-3-20 0Z" fill="var(--owner)" />
    </Standing>
  );
}

/** Blocks of the town, seeded: a city always looks the same. */
function Town({ seed }: { seed: number }) {
  const blocks: ReactNode[] = [];
  for (let row = -6; row <= 6; row++)
    for (let i = -3; i <= 3; i++) {
      const j = row - i;
      if (j < -3 || j > 3 || (i === 0 && j === 0)) continue;
      const x = i * 5.5 - 2;
      const y = j * 5.5 - 2;
      const roll = (n: number) =>
        ((Math.imul(seed * 31 + i * 7 + j * 13 + n * 17, 2654435761) >>> 0) %
          1000) /
        1000;
      blocks.push(
        <g key={`${i}:${j}`}>
          <Slab x={x} y={y} w={4} d={4} fill={tint(17)} />
          {[0, 1, 2, 3].map((part) => (
            <Box
              key={part}
              x={x + 0.3 + (part % 2) * 1.8}
              y={y + 0.3 + Math.floor(part / 2) * 1.8}
              w={1.6}
              d={1.6}
              // Low in front, or the town would hide the place itself.
              h={row > 0 ? 5 + roll(part) * 6 : 9 + roll(part) ** 2 * 46}
              faces={[tint(9), tint(23), tint(35)]}
            />
          ))}
        </g>,
      );
    }
  return <>{blocks}</>;
}

function CityLot({ level, flag }: { level: BuildLevel; flag: boolean }) {
  return (
    <>
      <Box
        x={-2.15}
        y={-2.15}
        w={4.3}
        d={4.3}
        h={3}
        faces={["#fff", "#dfe6ea", "#c5d0d7"]}
      />
      <g transform="translate(0 -3)">
        <Slab x={-2} y={-2} w={4} d={4} fill="#b4d58c" />
        <Tree x={-1.65} y={-1.5} s={0.95} />
        <Tree x={-1.55} y={0.2} s={0.72} />
        {level === 0 ? (
          <polygon
            points={[at(-1, -1.1), at(1.1, -1.1), at(1.1, 1), at(-1, 1)].join(
              " ",
            )}
            fill="#c8e2a6"
            stroke="#fff"
            strokeWidth="2.5"
            strokeDasharray="7 6"
          />
        ) : level === 1 ? (
          <House x={-0.95} y={-0.85} s={1.3} />
        ) : level === 2 ? (
          <>
            <House x={-0.65} y={-1.55} s={1.08} />
            <House x={-1.15} y={0.15} s={1.08} />
          </>
        ) : level === 3 ? (
          <>
            <House x={-1.62} y={-1.62} s={0.94} />
            <House x={0.32} y={-1.4} s={0.94} />
            <House x={-0.72} y={0.42} s={0.94} />
          </>
        ) : (
          <Tower floors={4} spire={level === 5} />
        )}
        <Tree x={1.65} y={-1.5} s={0.72} />
        <Tree x={1.6} y={1.55} s={0.62} />
        {flag ? <Flag x={-1.7} y={1.72} /> : <Tree x={-1.45} y={1.6} s={0.8} />}
      </g>
    </>
  );
}

function Waves({ d }: { d: string }) {
  return (
    <path
      d={d}
      fill="none"
      stroke="#fff"
      strokeWidth="2.6"
      strokeLinecap="round"
      opacity=".65"
    />
  );
}

/** The sea on the left, the resort on its sand. */
function BeachLot({ flag }: { flag: boolean }) {
  const shore = (inland: number) =>
    `M-400-300H${inland}C${inland - 80}-190 ${inland + 20}-150 ${inland - 60}-80S${inland - 100} 30 ${inland + 20} 74s60 90 40 226H-400Z`;
  return (
    <g transform="translate(-44 0)">
      <path d={shore(40)} fill="#fff" />
      <path d={shore(33)} fill="#a8dbe6" />
      <path d={shore(-8)} fill="#7cc6d8" />
      <Waves d="M-168-34c9-5 14-5 23 0s14 5 23 0M-190 30c9-5 14-5 23 0s14 5 23 0M-96 62c9-5 14-5 23 0s14 5 23 0M-128-88c9-5 14-5 23 0s14 5 23 0" />
      <Palm x={1.6} y={-4.7} s={0.95} />
      <Palm x={3.7} y={-4.9} s={0.8} />
      <House x={1.6} y={-2.9} s={1.35} />
      <Palm x={4.6} y={-2.2} s={1.05} />
      <Parasol x={0.25} y={-1.25} s={1.05} />
      <Lounger x={0.85} y={-0.7} />
      <Parasol x={2.3} y={0.15} s={1.15} />
      <Lounger x={3.05} y={0.55} />
      <Palm x={5.9} y={0.1} s={0.9} />
      {flag && <Flag x={4.2} y={0.7} />}
    </g>
  );
}

function Island() {
  return (
    <>
      <Waves d="M-168-52c9-5 14-5 23 0s14 5 23 0M-182 46c9-5 14-5 23 0s14 5 23 0M112 76c9-5 14-5 23 0s14 5 23 0M112-58c9-5 14-5 23 0s14 5 23 0M-40-92c9-5 14-5 23 0s14 5 23 0" />
      <ellipse cy="22" rx="138" ry="62" fill="#a8dbe6" />
      <ellipse cy="20" rx="116" ry="51" fill="#fff" opacity=".75" />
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

/** Asphalt across the picture, between two white lines. */
function Road({ half }: { half: number }) {
  return (
    <>
      <Slab x={-20} y={-half} w={40} d={2 * half} fill="#7c8890" />
      <Slab x={-20} y={0.24 - half} w={40} d={0.11} fill="#fff" />
      <Slab x={-20} y={half - 0.35} w={40} d={0.11} fill="#fff" />
    </>
  );
}

function StartPlace() {
  return (
    <>
      <Road half={1.9} />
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
      <Tree x={-5.4} y={-2.7} />
      <Tree x={4.7} y={-2.9} s={0.9} />
      <Tree x={-2.6} y={3.3} s={0.9} />
      <Tree x={3.2} y={3} s={0.8} />
    </>
  );
}

function Stadium() {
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
      <g transform="translate(0 -22)">
        <ellipse cy="19" rx="21" ry="7" fill={SHADE} />
        <path d="M-15 8h30v10h-30Z" fill="#7d5b41" />
        <path d="M-4-10h8V9h-8Z" fill="#d39a2c" />
        <path
          d="M-20-44h-9a11 11 0 0 0 13 18m36-18h9a11 11 0 0 1-13 18"
          fill="none"
          stroke="#e8b440"
          strokeWidth="5"
        />
        <path d="M-21-52h42v18a21 21 0 0 1-42 0Z" fill="#f3c04f" />
        <path d="M0-52h21v18A21 21 0 0 1 0-13Z" fill="#dba535" />
      </g>
    </>
  );
}

function Airport() {
  return (
    <>
      <Road half={2.3} />
      {[-7, -5, 4.6, 6.6].map((x) => (
        <Slab key={x} x={x} y={-0.08} w={1.2} d={0.16} fill="#fff" />
      ))}
      <g transform="translate(6 -40)">
        <Shadow x={1.7} y={-4.2} w={4.2} d={1.6} reach={1} />
        <Box x={1.7} y={-4.2} w={4.2} d={1.6} h={20} faces={HOUSE_WALLS} />
        {[0, 1, 2, 3, 4].map((bay) => (
          <Opening
            key={bay}
            wall="left"
            plane={-2.6}
            from={1.9 + bay * 0.8}
            to={2.5 + bay * 0.8}
            z={4}
            h={11}
            fill={GLASS}
          />
        ))}
      </g>
      <g transform="translate(-6 -54)">
        <Shadow x={-3} y={-3.4} w={0.8} d={0.8} reach={1.4} />
        <Box x={-3} y={-3.4} w={0.8} d={0.8} h={44} faces={HOUSE_WALLS} />
        <Box
          x={-3.35}
          y={-3.75}
          w={1.5}
          d={1.5}
          z={44}
          h={12}
          faces={["#fff", GLASS, GLASS_SHADE]}
        />
      </g>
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

function Coins({ pile, ...spot }: Spot & { pile: number }) {
  return (
    <Standing {...spot}>
      <ellipse cx="5" cy="3" rx="19" ry="9" fill={SHADE} />
      {Array.from({ length: pile }, (_, coin) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed pile of coins.
        <g key={coin} transform={`translate(0 ${-coin * 6})`}>
          <path d="M-16 0v5a16 8 0 0 0 32 0V0Z" fill="#c98f28" />
          <ellipse rx="16" ry="8" fill="#f3c04f" />
          <ellipse rx="10" ry="5" fill="#e3ad3b" />
        </g>
      ))}
    </Standing>
  );
}

function TaxOffice() {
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
      <Coins x={4.3} y={0.5} pile={3} />
      <Coins x={3.6} y={1.7} pile={4} />
      <Coins x={4.8} y={1.7} pile={2} />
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

/** The ground each place stands on, off every edge of the picture. */
const GROUND: Record<Exclude<Place["kind"], "city">, string> = {
  resort: SAND,
  island: "#7cc6d8",
  start: "#d5e6c3",
  championship: "#d5e6c3",
  "world-tour": "#d5e6c3",
  chance: "#f8ecd0",
  tax: "#e1e8ec",
};

function scenery(place: Place, flag: boolean): ReactNode {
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

/** Edge to edge at any size: the frame crops the surroundings, not the place. */
export default function PlaceScene({
  place,
  region,
  owner = "#97a5ae",
  flag = false,
  close = false,
  className = "",
}: {
  place: Place;
  /** The country's colour tints the town around a city. */
  region: string;
  owner?: string;
  /** An owned or chosen place flies a flag in the player's colour. */
  flag?: boolean;
  /** Framed on the place alone, for a picture the size of a stamp. */
  close?: boolean;
  className?: string;
}) {
  return (
    <svg
      className={`place-scene ${className}`}
      viewBox={close ? "-128 -104 256 190" : "-196 -104 392 208"}
      preserveAspectRatio="xMidYMid slice"
      style={{ "--region": region, "--owner": owner } as CSSProperties}
      aria-hidden="true"
      focusable="false"
    >
      <rect
        x="-400"
        y="-400"
        width="800"
        height="800"
        fill={place.kind === "city" ? tint(5) : GROUND[place.kind]}
      />
      {scenery(place, flag)}
    </svg>
  );
}
