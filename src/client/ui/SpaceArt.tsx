import type { ChanceCard } from "../../shared/engine/index.js";
import CardArt, { cardSubject } from "./CardArt.js";
import "./SpaceArt.css";

/** Every space without an owner, and the three ways off the island. */
export type SpaceArtKind =
  | "start"
  | "island"
  | "championship"
  | "world-tour"
  | "chance"
  | "tax"
  | "roll"
  | "ferry"
  | "escape";

// The board's own models, photographed as cut-out blocks; see docs/CARD_ART.md.
const BLOCKS = import.meta.glob<string>("./space/*.webp", {
  eager: true,
  import: "default",
});

const ACCENTS: Record<SpaceArtKind, string> = {
  start: "#2fae5c",
  island: "#2f97cf",
  championship: "#ff4f8b",
  "world-tour": "#ff9a3c",
  chance: "#ff4f8b",
  tax: "#e8352e",
  roll: "#ffffff",
  ferry: "#2f97cf",
  escape: "#ffc928",
};

/** What a player does, painted like the card that does the same. */
const SUBJECTS = {
  roll: "Roll Again",
  ferry: "Rescue Boat",
  escape: "Escape",
} as const satisfies Partial<Record<SpaceArtKind, ChanceCard>>;

/** Three cards out of the deck; the last one lies on top. */
const FAN: readonly ChanceCard[] = ["Windfall", "Parking Fine", "Jet Set"];

/** The colour of a space's own base, for what frames its picture. */
export function spaceAccent(kind: SpaceArtKind): string {
  return ACCENTS[kind];
}

export default function SpaceArt({
  kind,
  className = "",
}: {
  kind: SpaceArtKind;
  className?: string;
}) {
  if (kind === "chance")
    return (
      <span
        className={`space-art space-fan ${className}`}
        aria-hidden="true"
        data-space-art={kind}
      >
        {FAN.map((card) => (
          <CardArt key={card} card={card} />
        ))}
        <i>?</i>
      </span>
    );
  return (
    <img
      className={`space-art ${className}`}
      src={
        kind === "roll" || kind === "ferry" || kind === "escape"
          ? cardSubject(SUBJECTS[kind])
          : BLOCKS[`./space/${kind}.webp`]
      }
      alt=""
      draggable={false}
      data-space-art={kind}
    />
  );
}
