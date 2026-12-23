import type { ChanceCard } from "../../shared/engine/index.js";
import "./CardArt.css";

/** Taxes are paid on a card like any other, but nobody draws it. */
export type Card = ChanceCard | "Taxes";

/** One cut-out subject per card (docs/CARD_ART.md), named after the card. */
const SUBJECTS = import.meta.glob<string>("./cards/*.webp", {
  eager: true,
  import: "default",
});
const GOLD = "#ffcf4d";
const CORAL = "#f6625a";
const LILAC = "#d3b8fb";
const MINT = "#93ecbb";
const AQUA = "#6fe0ea";
/**
 * Gold gives, coral costs, lilac hits a city, mint protects, aqua travels. The
 * three kept cards wear the colour they have in a hand and on the table.
 */
export const CARD_GROUND: Readonly<Record<Card, string>> = {
  Windfall: GOLD,
  "Stadium Call": GOLD,
  Birthday: GOLD,
  Patron: GOLD,
  "Roll Again": GOLD,
  Contractor: GOLD,
  Stranded: CORAL,
  "Parking Fine": CORAL,
  Audit: CORAL,
  Detour: CORAL,
  "Fan Trip": CORAL,
  Gift: CORAL,
  Charity: CORAL,
  Taxes: CORAL,
  Earthquake: LILAC,
  "Land Swap": LILAC,
  "Forced Sale": LILAC,
  "Power Cut": LILAC,
  Shield: MINT,
  "Guardian Angel": GOLD,
  Coupon: MINT,
  Escape: AQUA,
  "Grand Tour": AQUA,
  "Jet Set": AQUA,
  Tailwind: AQUA,
  "Rescue Boat": AQUA,
};
/**
 * A Surprise space, on the board and in the interface: three cards out of the
 * deck. The last one lies on top.
 */
export const SURPRISE_CARDS = [
  "Windfall",
  "Parking Fine",
  "Jet Set",
] as const satisfies readonly ChanceCard[];
/** These cards roll a die; their subjects leave the lower right corner free. */
const ROLLS: readonly Card[] = ["Detour", "Tailwind"];

const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
};

/** A die face; the catalogue, which has no roll yet, shows a question mark. */
function Die({ value }: { value: number | undefined }) {
  return (
    <g transform="translate(69 69)">
      <rect
        width="41"
        height="41"
        rx="9"
        fill="#fff3d9"
        stroke="#6b3a1e"
        strokeWidth="1.6"
      />
      {value === undefined ? (
        <text
          x="20.5"
          y="31"
          textAnchor="middle"
          fontSize="29"
          fontWeight="900"
          fill="#4a2413"
        >
          ?
        </text>
      ) : (
        PIPS[value]?.map(([column, row]) => (
          <circle
            key={`${column}-${row}`}
            cx={9.5 + column * 11}
            cy={9.5 + row * 11}
            r="4"
            fill="#4a2413"
          />
        ))
      )}
    </g>
  );
}

/** The picture alone, cut out of its card. */
export function cardSubject(card: Card): string {
  return SUBJECTS[`./cards/${card.toLowerCase().replaceAll(" ", "-")}.webp`];
}

/** Fetches every subject, so that the first card drawn shows at once. */
export function preloadCardArt() {
  for (const url of Object.values(SUBJECTS)) {
    const image = new Image();
    image.fetchPriority = "low";
    image.src = url;
  }
}

/** A card's picture: its subject over the colour of what the card does. */
export default function CardArt({
  card,
  roll,
  className = "",
}: {
  card: Card;
  roll?: number;
  className?: string;
}) {
  return (
    <svg
      className={`card-art ${className}`}
      viewBox="0 0 120 120"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="120" height="120" fill={CARD_GROUND[card]} />
      <circle cx="60" cy="60" r="48" fill="#fff" opacity=".22" />
      <image href={cardSubject(card)} width="120" height="120" />
      {ROLLS.includes(card) && <Die value={roll} />}
    </svg>
  );
}
