import "./Brand.css";

// Advance widths of Lilita One at 100 units, opened up a little, with the
// bounce each letter carries. Fixed positions keep the logo still while the
// font loads.
const LETTERS = [
  { char: "P", x: 0, y: 2, turn: -7 },
  { char: "o", x: 58, y: 5, turn: 4 },
  { char: "l", x: 110, y: -3, turn: -4 },
  { char: "y", x: 137, y: 3, turn: 5 },
  { char: "t", x: 192, y: -4, turn: -5 },
  { char: "o", x: 228, y: 4, turn: 5 },
  { char: "u", x: 281, y: -1, turn: -4 },
  { char: "r", x: 336, y: 2, turn: 6 },
] as const;

function Letters({ layer }: { layer: "outline" | "lip" | "face" }) {
  return (
    <g className={`brand-${layer}`}>
      {LETTERS.map(({ char, x, y, turn }, index) => (
        <text
          key={x}
          transform={`translate(${x} ${84 + y}) rotate(${turn} 26 -26)`}
          data-word={index < 4 ? "poly" : "tour"}
        >
          {char}
        </text>
      ))}
    </g>
  );
}

/** The wordmark: eight toy letters with a thick outline and a solid lip. */
export default function Brand() {
  return (
    <span className="brand">
      <svg viewBox="-14 0 406 122" role="img" aria-label="Polytour">
        <Letters layer="outline" />
        <Letters layer="lip" />
        <Letters layer="face" />
      </svg>
    </span>
  );
}
