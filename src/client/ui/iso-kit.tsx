import type { ReactNode } from "react";
import type { BuildLevel } from "../../shared/board/types.js";

// Everything the interface draws stands on one 2:1 isometric grid: x runs down
// to the right, y down to the left, z up, lit from the left. A picture is a
// subject in full colour, and around it a pale model town in one tint.
const U = 24;
const V = 12;
/** What a picture must always show: its centre, then its width and height. */
export type Frame = readonly [cx: number, cy: number, w: number, h: number];
/**
 * A picture is never cut: the subject fits the box whatever its shape, and the
 * scenery, drawn far past the frame, fills the rest of it.
 */
export const framed = ([cx, cy, w, h]: Frame) =>
  ({
    viewBox: `${cx - w / 2} ${cy - h / 2} ${w} ${h}`,
    preserveAspectRatio: "xMidYMid meet",
  }) as const;

export type Faces = readonly [top: string, left: string, right: string];
export type Block = { x: number; y: number; w: number; d: number };

export const at = (x: number, y: number, z = 0) =>
  `${Math.round((x - y) * U * 10) / 10},${Math.round(((x + y) * V - z) * 10) / 10}`;
export const tint = (percent: number) =>
  `color-mix(in srgb, var(--region) ${percent}%, var(--paper, #fff))`;
const roof = (percent: number, other = "#fff") =>
  `color-mix(in srgb, var(--owner) ${percent}%, ${other})`;

export const WALL = "#fff";
export const WALL_SHADE = "#dbe3e9";
export const GLASS = "#5fa3b5";
export const GLASS_SHADE = "#3f7f92";
const TRUNK = "#8d6b4c";
const LEAF = "#74b06a";
const LEAF_SHADE = "#4f8f55";
export const SAND = "#f6e6bd";
export const SHADE = "rgb(21 25 30 / 9%)";
export const STONE: Faces = ["#fff", "#e6ecef", "#cbd5db"];
export const HOUSE_WALLS: Faces = [WALL_SHADE, WALL, WALL_SHADE];

export function Poly({
  points,
  fill,
  className,
}: {
  points: string[];
  fill: string;
  className?: string;
}) {
  return (
    <polygon points={points.join(" ")} fill={fill} className={className} />
  );
}

/** A flat rectangle on the ground, or at a height. */
export function Slab({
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
export function Opening({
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
export function Box({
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

export function Shadow({ x, y, w, d, reach }: Block & { reach: number }) {
  return (
    <Poly
      className="lot-shadow"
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

export type Spot = { x: number; y: number; s?: number };

/** A gabled house under its owner's roof. */
export function House({ x, y, s = 1 }: Spot) {
  const w = 1.5 * s;
  const d = 1.2 * s;
  const h = 19 * s;
  const ridge = 15.5 * s;
  const eave = 0.12 * s;
  const mid = y + d / 2;
  const front = y + d + eave;
  return (
    <g className="lot-building">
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
    </g>
  );
}

/** Floors of windows between white bands, crowned in the owner's colour. */
export function Tower({ floors, spire }: { floors: number; spire: boolean }) {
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
    <g className="lot-building">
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
    </g>
  );
}

/** Something standing on the ground, drawn around its foot. */
export function Standing({
  x,
  y,
  s = 1,
  children,
}: Spot & { children: ReactNode }) {
  const [cx, cy] = at(x, y).split(",");
  return <g transform={`translate(${cx} ${cy}) scale(${s})`}>{children}</g>;
}

export function Tree(spot: Spot) {
  return (
    <Standing {...spot}>
      <ellipse cx="5" cy="1" rx="10" ry="4" fill={SHADE} />
      <path d="M0 0v-9" stroke={TRUNK} strokeWidth="2.6" />
      <circle cy="-16" r="9.5" fill={LEAF_SHADE} />
      <circle cx="-2.4" cy="-18.4" r="6.6" fill={LEAF} />
    </Standing>
  );
}

export function Palm(spot: Spot) {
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

export function Parasol(spot: Spot) {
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

export function Lounger({ x, y }: Spot) {
  return <Slab x={x} y={y} w={0.5} d={1.2} z={2} fill="#fff" />;
}

export function Flag(spot: Spot) {
  return (
    <Standing {...spot}>
      <ellipse cx="4" rx="7" ry="2.6" fill={SHADE} />
      <g className="lot-flag">
        <path d="M0 0v-31" stroke="#6d7881" strokeWidth="2.2" />
        <path d="M1-31c7-3 12 3 20 0v13c-8 3-13-3-20 0Z" fill="var(--owner)" />
      </g>
    </Standing>
  );
}

/** Ground that runs past every edge, at any size. */
export function Ground({ fill }: { fill: string }) {
  return (
    <rect
      x="-900"
      y="-900"
      width="1800"
      height="1800"
      fill={fill}
      data-scenery=""
    />
  );
}

/** Blocks of the town, seeded: a city always looks the same. */
export function Town({ seed }: { seed: number }) {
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
  return <g data-scenery="">{blocks}</g>;
}

/** Kicked up when a building or a flag lands; only seen in PlaceSheet.css. */
export function Dust({ x, y, s = 1 }: Spot) {
  return (
    <Standing x={x} y={y} s={s}>
      <g className="lot-dust" opacity="0" fill="#fff">
        <circle cx="-47" cy="0" r="6" />
        <circle cx="-37" cy="8" r="9.5" />
        <circle cx="-24" cy="15" r="6.5" />
        <circle cx="-9" cy="20" r="9" />
        <circle cx="4" cy="22" r="6" />
        <circle cx="19" cy="18" r="9.5" />
        <circle cx="33" cy="11" r="6.5" />
        <circle cx="44" cy="3" r="8.5" />
      </g>
    </Standing>
  );
}

export function CityLot({
  level,
  flag,
  plain = false,
}: {
  level: BuildLevel;
  /** `null` keeps the place of a flag that is not planted yet. */
  flag: boolean | null;
  /** Bare ground, for a scene that puts its own subject on it. */
  plain?: boolean;
}) {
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
        {plain ? null : level === 0 ? (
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
        {!plain && (
          <Dust
            x={level === 0 ? -1.7 : 0.1}
            y={level === 0 ? 1.72 : 0.1}
            s={level === 0 ? 0.45 : 1}
          />
        )}
        <Tree x={1.65} y={-1.5} s={0.72} />
        <Tree x={1.6} y={1.55} s={0.62} />
        {flag ? (
          <Flag x={-1.7} y={1.72} />
        ) : (
          flag === false && <Tree x={-1.45} y={1.6} s={0.8} />
        )}
      </g>
    </>
  );
}

export function Waves({ d }: { d: string }) {
  return (
    <path
      d={d}
      fill="none"
      stroke="#fff"
      strokeWidth="2.6"
      strokeLinecap="round"
      opacity=".65"
      data-scenery=""
    />
  );
}

/** Asphalt across the picture, between two white lines. */
export function Road({ half }: { half: number }) {
  return (
    <g data-scenery="">
      <Slab x={-40} y={-half} w={80} d={2 * half} fill="#7c8890" />
      <Slab x={-40} y={0.24 - half} w={80} d={0.11} fill="#fff" />
      <Slab x={-40} y={half - 0.35} w={80} d={0.11} fill="#fff" />
    </g>
  );
}

export function Coins({ pile, ...spot }: Spot & { pile: number }) {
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

/** Shapes drawn flat on the ground, in grid units. */
export function OnGround({
  z = 0,
  children,
}: {
  z?: number;
  children: ReactNode;
}) {
  return <g transform={`matrix(${U} ${V} ${-U} ${V} 0 ${-z})`}>{children}</g>;
}

/** Shapes drawn on a wall whose top corner is the given point, in pixels. */
export function OnWall({
  wall,
  x,
  y,
  z = 0,
  children,
}: Spot & { wall: "left" | "right"; z?: number; children: ReactNode }) {
  const [left, top] = at(x, y, z).split(",");
  const slope = wall === "left" ? 0.5 : -0.5;
  return <g transform={`matrix(1 ${slope} 0 1 ${left} ${top})`}>{children}</g>;
}

/** A round block: a podium, a cake, a coin. */
export function Drum({
  cx = 0,
  cy = 0,
  r,
  h,
  top,
  side,
}: {
  cx?: number;
  cy?: number;
  r: number;
  h: number;
  top: string;
  side: string;
}) {
  const ry = r / 2;
  return (
    <>
      <path
        d={`M${cx - r} ${cy - h}v${h}a${r} ${ry} 0 0 0 ${2 * r} 0v${-h}Z`}
        fill={side}
      />
      <path
        d={`M${cx + r * 0.28} ${cy + ry * 0.96}A${r} ${ry} 0 0 0 ${cx + r} ${cy}v${-h}h${-r * 0.72}Z`}
        fill={SHADE}
      />
      <ellipse cx={cx} cy={cy - h} rx={r} ry={ry} fill={top} />
    </>
  );
}

const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [-1, 0],
    [-1, 1],
    [1, -1],
    [1, 0],
    [1, 1],
  ],
};

/** A die in the owner's colour; a question mark until it has been rolled. */
export function Die({ x, y, value }: Spot & { value?: number }) {
  const edge = 1.7;
  const h = 42;
  const [left, top] = at(x, y).split(",");
  const faces: Faces = [roof(82), "var(--owner)", roof(76, "#15191e")];
  const sides = value === undefined || value % 3 === 0 ? [5, 4] : [3, 6];
  const face = (pips: number) =>
    PIPS[pips].map(([column, row]) => (
      <circle
        key={`${column}${row}`}
        cx={column * 11}
        cy={row * 11}
        r="4.3"
        fill="#fff"
      />
    ));
  return (
    <g transform={`translate(${left} ${top})`} strokeLinejoin="round">
      <Shadow x={-0.85} y={-0.85} w={edge} d={edge} reach={1.1} />
      <g strokeWidth="5">
        {faces.map((fill, index) => {
          const points = [
            [
              at(-0.85, -0.85, h),
              at(0.85, -0.85, h),
              at(0.85, 0.85, h),
              at(-0.85, 0.85, h),
            ],
            [
              at(-0.85, 0.85),
              at(0.85, 0.85),
              at(0.85, 0.85, h),
              at(-0.85, 0.85, h),
            ],
            [
              at(0.85, 0.85),
              at(0.85, -0.85),
              at(0.85, -0.85, h),
              at(0.85, 0.85, h),
            ],
          ][index];
          return (
            <polygon
              key={fill}
              points={points.join(" ")}
              fill={fill}
              stroke={fill}
            />
          );
        })}
      </g>
      <g transform={`matrix(.9 .45 -.9 .45 0 ${-h})`}>
        {value === undefined ? (
          <g transform="rotate(-45) scale(.98 .98)">
            <path
              d="M-8-7c0-6 4-9 8.5-9S9-13 9-7.5C9-1 .5-1.5.5 4.5"
              fill="none"
              stroke="#fff"
              strokeWidth="5.5"
              strokeLinecap="round"
            />
            <circle cx=".5" cy="13" r="3.4" fill="#fff" />
          </g>
        ) : (
          face(value)
        )}
      </g>
      <g transform="matrix(.88 .44 0 .96 -20.4 -.6)">{face(sides[0])}</g>
      <g transform="matrix(.88 -.44 0 .96 20.4 -.6)">{face(sides[1])}</g>
    </g>
  );
}

/** Banknotes under a paper band, one bundle over another. */
export function Bills({ x, y, pile }: Spot & { pile: number }) {
  const w = 1.9;
  const d = 1.05;
  return (
    <>
      <Shadow x={x} y={y} w={w} d={d} reach={0.14 * pile + 0.2} />
      {Array.from({ length: pile }, (_, level) => {
        const z = level * 12;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed pile of bundles.
          <g key={level}>
            <Box
              x={x}
              y={y}
              w={w}
              d={d}
              z={z}
              h={11}
              faces={["#b9dfa6", "#8fc583", "#6aa866"]}
            />
            <Slab
              x={x + 0.12}
              y={y + 0.12}
              w={w - 0.24}
              d={d - 0.24}
              z={z + 11}
              fill="#cdeabb"
            />
            <Box
              x={x + 0.68}
              y={y - 0.01}
              w={0.52}
              d={d + 0.02}
              z={z}
              h={11.4}
              faces={["#fff", "#eef2f5", "#cfd9e0"]}
            />
          </g>
        );
      })}
      <OnGround z={pile * 12 - 0.6}>
        <circle cx={x + 0.94} cy={y + d / 2} r="0.2" fill="#74b06a" />
      </OnGround>
    </>
  );
}

/** A small car on the ground, nose down to the right. */
export function Car({
  x,
  y,
  s = 1,
  color = "#d5543c",
}: Spot & { color?: string }) {
  const paint = (percent: number, other: string) =>
    `color-mix(in srgb, ${color} ${percent}%, ${other})`;
  const body: Faces = [paint(84, "#fff"), color, paint(78, "#15191e")];
  const wheel = (along: number) => (
    <OnWall wall="left" x={along} y={0.62} z={6}>
      <circle r="6.6" fill="#2b333a" />
      <circle r="2.8" fill="#dbe3e9" />
    </OnWall>
  );
  return (
    <Standing x={x} y={y} s={s}>
      <Shadow x={-1.5} y={-0.6} w={3} d={1.2} reach={0.7} />
      <OnWall wall="right" x={1.5} y={-0.3} z={5}>
        <circle r="6" fill="#2b333a" />
      </OnWall>
      <Box x={-1.5} y={-0.6} w={3} d={1.2} z={5} h={13} faces={body} />
      <Poly
        points={[
          at(-1.15, 0.56, 18),
          at(0.8, 0.56, 18),
          at(0.4, 0.46, 32),
          at(-0.95, 0.46, 32),
        ]}
        fill={GLASS}
      />
      <Poly
        points={[
          at(0.8, 0.56, 18),
          at(0.8, -0.56, 18),
          at(0.4, -0.46, 32),
          at(0.4, 0.46, 32),
        ]}
        fill="#b8dde6"
      />
      <Slab x={-0.95} y={-0.46} w={1.35} d={0.92} z={32} fill={body[0]} />
      <Poly
        points={[
          at(-0.32, 0.56, 18),
          at(-0.18, 0.56, 18),
          at(-0.22, 0.46, 32),
          at(-0.34, 0.46, 32),
        ]}
        fill={color}
      />
      <Opening
        wall="right"
        plane={1.5}
        from={-0.5}
        to={-0.22}
        z={9}
        h={5}
        fill="#fbe7b2"
      />
      <Opening
        wall="right"
        plane={1.5}
        from={0.22}
        to={0.5}
        z={9}
        h={5}
        fill="#fbe7b2"
      />
      {wheel(-0.95)}
      {wheel(0.9)}
    </Standing>
  );
}

/** The cup of the championship, standing on its foot at the origin. */
export function Cup() {
  return (
    <>
      <path d="M-15 0h30v-10h-30Z" fill="#7d5b41" />
      <path d="M-4-10h8v-18h-8Z" fill="#d39a2c" />
      <path
        d="M-20-62h-9a11 11 0 0 0 13 18m36-18h9a11 11 0 0 1-13 18"
        fill="none"
        stroke="#e8b440"
        strokeWidth="5"
      />
      <path d="M-21-70h42v18a21 21 0 0 1-42 0Z" fill="#f3c04f" />
      <path d="M0-70h21v18A21 21 0 0 1 0-31Z" fill="#dba535" />
    </>
  );
}
