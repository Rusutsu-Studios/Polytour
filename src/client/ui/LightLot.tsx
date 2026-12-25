import { type CSSProperties, createContext } from "react";
import type { BuildLevel } from "../../shared/board/types.js";
import "./LightLot.css";

/**
 * Set for a phone used as a controller: its lots are drawn flat, so that it
 * never fetches the 3D models and what draws them.
 */
export const LightPictures = createContext(false);

/** Where the houses of each level stand on the block, the furthest first. */
const HOUSES: Readonly<Record<number, readonly (readonly [number, number])[]>> =
  {
    1: [[120, 160]],
    2: [
      [82, 150],
      [158, 150],
    ],
    3: [
      [120, 128],
      [74, 156],
      [166, 156],
    ],
  };

/** A box seen from its corner, with a pointed roof in the owner's colour. */
function House({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="lit-wall" d="M-30-15 0 0v-30l-30-15z" />
      <path className="lit-wall-shade" d="M30-15 0 0v-30l30-15z" />
      <path className="lit-door" d="M-19-9.5-10-5v-17l-9-4.5z" />
      <path className="lit-roof" d="M-35-44 0-26.500V-58L-14-72z" />
      <path className="lit-roof-shade" d="M35-44 0-26.500V-58L14-72z" />
      <path className="lit-roof-top" d="M-14-72 0-58l14-14L0-79z" />
    </g>
  );
}

function Hotel() {
  return (
    <g transform="translate(120 172)">
      <path className="lit-wall" d="M-46-23 0 0v-96l-46-23z" />
      <path className="lit-wall-shade" d="M46-23 0 0v-96l46-23z" />
      {[0, 1, 2].map((floor) => (
        <g key={floor} transform={`translate(0 ${-26 * floor})`}>
          <path className="lit-window" d="M-38-34-26-28v-15l-12-6z" />
          <path className="lit-window" d="M-19-24.500-7-18.500v-15l-12-6z" />
          <path className="lit-window" d="M38-34 26-28v-15l12-6z" />
          <path className="lit-window" d="M19-24.500 7-18.500v-15l12-6z" />
        </g>
      ))}
      <path className="lit-roof" d="M-52-116 0-90v-14l-52-26z" />
      <path className="lit-roof-shade" d="M52-116 0-90v-14l52-26z" />
      <path className="lit-roof-top" d="M-52-130 0-104l52-26L0-156z" />
    </g>
  );
}

function Flag() {
  return (
    <g transform="translate(120 146)">
      <ellipse className="lit-shadow" cx="0" cy="0" rx="13" ry="6" />
      <path className="lit-pole" d="M0 0v-84" />
      <path className="lit-roof" d="M3-84c18-9 30 8 48-1v33c-18 9-30-8-48 1z" />
    </g>
  );
}

function Parasol() {
  return (
    <g transform="translate(120 146)">
      <ellipse className="lit-shadow" cx="0" cy="2" rx="40" ry="17" />
      <path className="lit-pole" d="M0 0v-70" />
      <path className="lit-roof" d="M-54-50C-48-82-26-94 0-94v44z" />
      <path className="lit-roof-shade" d="M54-50C48-82 26-94 0-94v44z" />
      <path
        className="lit-wall"
        d="M-20-50c0-24 8-40 20-44 12 4 20 20 20 44z"
      />
    </g>
  );
}

/** What stands on a lot, drawn flat over its block. See CityIllustration. */
export default function LightLot({
  beach,
  level,
  color,
  free,
}: {
  beach: boolean;
  level: BuildLevel;
  /** The owner's colour. */
  color: string;
  /** Nobody owns it. */
  free: boolean;
}) {
  return (
    <g style={{ "--lit": free ? "#ffffff" : color } as CSSProperties}>
      {beach ? (
        <Parasol />
      ) : level === 4 ? (
        <Hotel />
      ) : level === 0 ? (
        !free && <Flag />
      ) : (
        HOUSES[level].map(([x, y]) => <House key={x} x={x} y={y} />)
      )}
    </g>
  );
}
