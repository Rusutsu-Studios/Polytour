import type { CSSProperties } from "react";
import type { BuildLevel } from "../../shared/board/types.js";
import { Box, Lot, onLeft, onRight, Palm, points, spot, Tree } from "./iso.js";
import "./iso.css";

/** A gabled house: its ridge follows `a`, its gable faces the lower right. */
function House({ a, b, size = 1 }: { a: number; b: number; size?: number }) {
  const w = 38 * size;
  const d = 32 * size;
  const h = 24 * size;
  const ridge = 46 * size;
  const eave = 4 * size;
  const [a1, b1, middle] = [a + w, b + d, b + d / 2];
  return (
    <>
      <polygon
        className="iso-wall"
        points={points([a, b1, 0], [a1, b1, 0], [a1, b1, h], [a, b1, h])}
      />
      <polygon
        className="iso-wall-shade"
        points={points(
          [a1, b1, 0],
          [a1, b, 0],
          [a1, b, h],
          [a1, middle, ridge],
          [a1, b1, h],
        )}
      />
      <polygon
        className="iso-roof"
        points={points(
          [a - eave, b1 + eave, h - eave],
          [a1, b1 + eave, h - eave],
          [a1, middle, ridge],
          [a - eave, middle, ridge],
        )}
      />
      <polygon
        className="iso-roof-shade"
        points={points(
          [a1 + 1, b1 + eave, h - eave],
          [a1 + 1, middle, ridge],
          [a1 + 1, b - eave, h - eave],
          [a1 + 1, b - eave, h - eave * 3.4],
          [a1 + 1, middle, ridge - eave * 2.6],
          [a1 + 1, b1 + eave, h - eave * 3.4],
        )}
      />
      <polygon
        className="iso-glass"
        points={onLeft(b1, a + 5 * size, 7 * size, 10 * size, 10 * size)}
      />
      <polygon
        className="iso-glass"
        points={onLeft(b1, a + 22 * size, 7 * size, 10 * size, 10 * size)}
      />
      <polygon
        className="iso-door"
        points={onRight(a1, b1 - 10 * size, 0, 12 * size, 18 * size)}
      />
    </>
  );
}

/** The hotel towers over the houses, with a canopy and a star on its roof. */
function Hotel({ landmark }: { landmark: boolean }) {
  const [a, b, w, d, h] = [-24, -24, 46, 46, 88];
  const [x, y] = spot([0, 0, h + 12]);
  return (
    <>
      <Box a={a} b={b} w={w} d={d} h={h} />
      {[12, 36, 60].map((z) => (
        <g key={z}>
          {(z === 12 ? [] : [5, 18, 31]).map((offset) => (
            <polygon
              key={offset}
              className="iso-glass"
              points={onLeft(b + d, a + offset, z, 9, 15)}
            />
          ))}
          {[41, 28, 15].map((offset) => (
            <polygon
              key={offset}
              className="iso-glass"
              points={onRight(a + w, b + offset, z, 9, 15)}
            />
          ))}
        </g>
      ))}
      <Box
        a={a - 4}
        b={b - 4}
        z={h}
        w={w + 8}
        d={d + 8}
        h={10}
        tone={landmark ? "gold" : "roof"}
      />
      <polygon className="iso-door" points={onLeft(b + d, a + 14, 0, 18, 19)} />
      <polygon
        className="iso-roof"
        points={points(
          [a + 8, b + d, 27],
          [a + 38, b + d, 27],
          [a + 38, b + d + 11, 19],
          [a + 8, b + d + 11, 19],
        )}
      />
      <g transform={`translate(${x} ${y - 20})`}>
        <path className="iso-line" d="M0 20V8" />
        <path
          className="iso-gold"
          d="m0-22 6.4 13 14.4 2-10.4 10.2 2.4 14.2L0 10.7l-12.8 6.7 2.4-14.2L-20.8-7l14.4-2z"
        />
      </g>
    </>
  );
}

/** A free plot waits for its first stone. */
function Sign() {
  const [x, y] = spot([4, 4, 0]);
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="iso-wood" d="M-3-30h6V0h-6z" />
      <path className="iso-door" d="M-24-56h48v28h-48z" />
      <path className="iso-line" d="M-11-36v-7l11-8 11 8v7z" />
    </g>
  );
}

/** Planted at the right corner, or where a beach meets the sea. */
function Flag({ beach }: { beach: boolean }) {
  const [x, y] = spot(beach ? [50, 2, 0] : [44, -46, 0]);
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="iso-line" d="M0 0v-46" />
      <path className="iso-roof" d="M0-46c10-5 16 5 28 0v18c-12 5-18-5-28 0z" />
    </g>
  );
}

function Beach() {
  const [x, y] = spot([-26, 34, 0]);
  return (
    <>
      <path
        className="iso-sea"
        d={`M${spot([-55, -55, 0])}L${spot([55, -55, 0])}L${spot([55, -8, 0])}Q${spot([20, -26, 0])} ${spot([4, -12, 0])}T${spot([-55, -8, 0])}z`}
      />
      <path
        className="iso-path"
        d={`M${spot([44, -34, 0])}q-12-6-20-2t-18-2M${spot([10, -42, 0])}q-10-5-17-1t-15-2`}
      />
      <Palm a={-46} b={-20} size={1.2} />
      <polygon
        className="iso-roof"
        points={points([0, 14, 0], [32, 14, 0], [32, 33, 0], [0, 33, 0])}
      />
      <polygon
        className="iso-white"
        points={points([11, 14, 0], [21, 14, 0], [21, 33, 0], [11, 33, 0])}
      />
      <g transform={`translate(${x} ${y})`}>
        <path className="iso-line" d="M0 0-5-58" />
        <path
          className="iso-roof"
          d="M-48-40C-42-72-14-82 4-76c18 4 34 22 34 44-10-8-20-9-28-4-9-8-22-9-31-3-8-5-18-6-27-1z"
        />
        <path
          className="iso-white"
          d="M-21-39c0-18 8-32 19-38 8 8 13 23 12 41-9-8-22-9-31-3z"
        />
      </g>
    </>
  );
}

/** A lot of the board as a toy to hold: its ground, its buildings, its flag. */
export default function CityIllustration({
  level,
  color,
  accent = "#5fb56c",
  resort = false,
  flag = false,
}: {
  level: BuildLevel;
  /** The owner's colour, on roofs and flag. */
  color: string;
  /** The country's colour, around the ground. */
  accent?: string;
  resort?: boolean;
  /** An owned or chosen lot flies a flag in the player's color. */
  flag?: boolean;
}) {
  return (
    <svg
      className="city-art"
      viewBox={level >= 4 && !resort ? "6 -26 228 244" : "6 30 228 188"}
      style={{ "--roof": color, "--accent": accent } as CSSProperties}
      aria-hidden="true"
      focusable="false"
    >
      <Lot ground={resort ? "sand" : "grass"}>
        {resort ? (
          <Beach />
        ) : level === 0 ? (
          <>
            <Tree a={-42} b={-30} size={1.15} />
            <polygon
              className="iso-plot"
              points={points(
                [-26, -26, 0],
                [30, -26, 0],
                [30, 30, 0],
                [-26, 30, 0],
              )}
            />
            <Sign />
          </>
        ) : level === 1 ? (
          <>
            <Tree a={-42} b={2} size={1.15} />
            <House a={-22} b={-22} size={1.4} />
          </>
        ) : level === 2 ? (
          <>
            <Tree a={-40} b={-40} />
            <House a={0} b={-44} size={1.12} />
            <House a={-42} b={6} size={1.12} />
          </>
        ) : level === 3 ? (
          <>
            <House a={-34} b={-46} size={1.04} />
            <House a={8} b={-22} size={1.04} />
            <House a={-44} b={12} size={1.04} />
          </>
        ) : (
          <>
            <Tree a={-42} b={18} size={1.05} />
            <Hotel landmark={level === 5} />
          </>
        )}
        {flag && <Flag beach={resort} />}
      </Lot>
    </svg>
  );
}
