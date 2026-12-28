/** A round tree and its shadow, from above and a little to the side. */
function Tree({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <ellipse cx="5" cy="17" rx="19" ry="8" fill="#0f7a58" opacity="0.4" />
      <path fill="#8a5a33" d="M-3 6h6v12h-6z" />
      <circle r="17" cy="-4" fill="#17855b" />
      <circle r="13" cx="-2" cy="-7" fill="#28a86f" />
      <circle r="6.5" cx="-6" cy="-11" fill="#57cb8b" />
    </g>
  );
}

/** Three flowers of one colour. */
function Flowers({ x, y, color }: { x: number; y: number; color: string }) {
  return (
    <g transform={`translate(${x} ${y})`} fill={color}>
      <circle r="3.4" />
      <circle r="3.4" cx="10" cy="5" />
      <circle r="3.4" cx="-3" cy="10" />
      <g fill="#fff6d8">
        <circle r="1.3" />
        <circle r="1.3" cx="10" cy="5" />
        <circle r="1.3" cx="-3" cy="10" />
      </g>
    </g>
  );
}

/** The garden in the middle of the 2D board: one still drawing. */
export default function FlatLawn() {
  return (
    <svg
      className="flat-lawn"
      viewBox="0 0 640 420"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      focusable="false"
    >
      <path fill="#35c391" d="M0 0h640v420H0z" />
      <path
        fill="#48cf9f"
        d="M-60 420 180 0h80L20 420zM100 420 340 0h80L180 420zM260 420 500 0h80L340 420zM420 420 660 0h80L500 420z"
      />
      <ellipse cx="320" cy="210" rx="214" ry="132" fill="#f3dca6" />
      <ellipse cx="320" cy="210" rx="190" ry="110" fill="#5fd8ab" />
      <path
        fill="#f3dca6"
        d="M306-60h28V84h-28zM306 336h28v144h-28zM-60 196h172v28H-60zM528 196h172v28H528z"
      />
      <Flowers x={206} y={62} color="#ff4f8b" />
      <Flowers x={436} y={66} color="#ffc928" />
      <Flowers x={196} y={350} color="#ffc928" />
      <Flowers x={440} y={346} color="#ff4f8b" />
      <Tree x={110} y={104} />
      <Tree x={146} y={82} size={0.7} />
      <Tree x={530} y={102} />
      <Tree x={494} y={80} size={0.7} />
      <Tree x={112} y={326} />
      <Tree x={150} y={346} size={0.7} />
      <Tree x={528} y={328} />
      <Tree x={490} y={348} size={0.7} />
    </svg>
  );
}
