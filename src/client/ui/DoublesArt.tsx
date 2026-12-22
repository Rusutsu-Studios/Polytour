import { PIPS } from "./CardArt.js";

/** The three thrown pairs, each bigger and nearer than the last. */
const PAIRS = [
  { x: 172, y: 96, size: 54, tilt: -6 },
  { x: 152, y: 164, size: 68, tilt: 5 },
  { x: 126, y: 258, size: 86, tilt: -4 },
] as const;

function Die({ x, value, size }: { x: number; value: number; size: number }) {
  const unit = size / 44;
  return (
    <g transform={`translate(${x} 0) scale(${unit})`}>
      <rect y="4" width="44" height="44" rx="10" fill="#1d5f7d" opacity=".25" />
      <rect
        width="44"
        height="44"
        rx="10"
        fill="#fffdf6"
        stroke="#24435a"
        strokeWidth="2"
      />
      {PIPS[value]?.map(([column, row]) => (
        <circle
          key={`${column}-${row}`}
          cx={10 + column * 12}
          cy={10 + row * 12}
          r="4.4"
          fill="#24435a"
        />
      ))}
    </g>
  );
}

/**
 * Three pairs of matching dice beside the palm island, in the 800 x 470 stage.
 * It stands in for the painting `notice/doubles.webp`; the biggest pair shows
 * the double that was just rolled.
 */
export default function DoublesArt({ value }: { value: number }) {
  const values = [((value + 2) % 6) + 1, ((value + 4) % 6) + 1, value];
  return (
    <>
      <rect width="800" height="470" fill="#8fd3f4" />
      <circle cx="430" cy="118" r="34" fill="#ffd35c" />
      <g fill="#fffdf6" opacity=".9">
        <circle cx="668" cy="222" r="17" />
        <circle cx="692" cy="214" r="22" />
        <rect x="650" y="220" width="70" height="18" rx="9" />
      </g>
      <rect y="262" width="800" height="208" fill="#3f9fd0" />
      <g
        fill="none"
        stroke="#8fd3f4"
        strokeWidth="5"
        strokeLinecap="round"
        opacity=".7"
      >
        <path d="M368 304q14-9 28 0t28 0" />
        <path d="M690 356q14-9 28 0t28 0" />
        <path d="M352 378q14-9 28 0t28 0" />
      </g>
      <ellipse cx="572" cy="318" rx="156" ry="36" fill="#2f86b5" />
      <ellipse cx="572" cy="304" rx="142" ry="36" fill="#f1d58a" />
      <path
        d="M560 300c-12-62 4-116 38-160"
        fill="none"
        stroke="#8a5a3b"
        strokeWidth="20"
        strokeLinecap="round"
      />
      <g fill="#3e9a55">
        <path d="M598 138c-36-34-90-28-116 16 40-16 78-10 116-16Z" />
        <path d="M598 138c30-40 84-38 108 0-38-10-72-8-108 0Z" />
        <path d="M598 138c-28 6-62 40-62 82 22-34 44-50 62-82Z" />
      </g>
      <g fill="#4fb066">
        <path d="M598 138c8-40 40-62 78-56-30 12-54 32-78 56Z" />
        <path d="M598 138c30 4 60 34 62 74-20-32-42-46-62-74Z" />
      </g>
      <circle cx="590" cy="150" r="9" fill="#7a5233" />
      <circle cx="608" cy="152" r="9" fill="#7a5233" />
      <path
        d="M340 232c46-44 92-46 134-8m-4-28 6 30-30 2"
        fill="none"
        stroke="#fffdf6"
        strokeWidth="9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {PAIRS.map(({ x, y, size, tilt }, index) => (
        <g key={y} transform={`translate(${x} ${y}) rotate(${tilt})`}>
          <Die x={0} value={values[index] ?? value} size={size} />
          <Die x={size * 1.12} value={values[index] ?? value} size={size} />
        </g>
      ))}
    </>
  );
}
