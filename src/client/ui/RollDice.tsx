/** Two tumbling dice, drawn for the roll button. */
export default function RollDice() {
  return (
    <svg
      className="roll-dice"
      viewBox="0 0 96 76"
      aria-hidden="true"
      focusable="false"
    >
      <g className="roll-die">
        <rect
          className="roll-die-side"
          x="6"
          y="28"
          width="42"
          height="42"
          rx="12"
        />
        <rect x="6" y="24" width="42" height="42" rx="12" />
        <path d="M18 36h0M36 36h0M18 54h0M36 54h0M27 45h0" />
      </g>
      <g className="roll-die">
        <rect
          className="roll-die-side"
          x="50"
          y="14"
          width="38"
          height="38"
          rx="11"
        />
        <rect x="50" y="10" width="38" height="38" rx="11" />
        <path d="M61 21h0M77 37h0M69 29h0" />
      </g>
    </svg>
  );
}
