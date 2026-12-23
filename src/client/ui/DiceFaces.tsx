import "./DiceFaces.css";

const PIPS: Record<number, string> = {
  1: "M50 50h0",
  2: "M28 28h0M72 72h0",
  3: "M26 26h0M50 50h0M74 74h0",
  4: "M28 28h0M72 28h0M28 72h0M72 72h0",
  5: "M27 27h0M73 27h0M50 50h0M27 73h0M73 73h0",
  6: "M29 25h0M71 25h0M29 50h0M71 50h0M29 75h0M71 75h0",
};

/** Two dice at rest, showing a roll that happened. */
export default function DiceFaces({
  dice,
}: {
  dice: readonly [number, number];
}) {
  return (
    <span className="dice-faces" aria-hidden="true">
      {dice.map((value, index) => (
        <svg
          // biome-ignore lint/suspicious/noArrayIndexKey: a die is its place.
          key={index}
          viewBox="0 0 100 100"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            className="die-side"
            x="4"
            y="9"
            width="92"
            height="92"
            rx="24"
          />
          <rect x="4" y="0" width="92" height="92" rx="24" />
          <path transform="translate(0 -4)" d={PIPS[value]} />
        </svg>
      ))}
    </span>
  );
}
