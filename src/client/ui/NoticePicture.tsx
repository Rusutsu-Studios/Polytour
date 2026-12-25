import { useId } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import { tintMatrix } from "./tint.js";
import "./NoticePicture.css";

/** Generated scenes, and grey layers of their clothes (docs/CARD_ART.md). */
const FILES = import.meta.glob<string>("./notice/*.webp", {
  eager: true,
  import: "default",
});
/** The one seat whose colour the royal blue scenes already wear. */
const BLUE_SEAT: Seat = 1;
/**
 * The size of each scene and the layer of its clothes. The beach shows the same
 * woman at the same place as the village.
 */
const SCENES = {
  buy: { width: 1024, height: 1024, layer: "tint-buy" },
  "buy-beach": { width: 1024, height: 1024, layer: "tint-buy" },
  bankrupt: { width: 1536, height: 936, layer: "tint-bankrupt" },
  doubles: { width: 1536, height: 904, layer: "tint-doubles" },
} as const;

/** A painted scene, printed like the cards, its clothes in the player's colour. */
function Picture({ scene, seat }: { scene: keyof typeof SCENES; seat: Seat }) {
  const id = useId();
  const { width, height, layer } = SCENES[scene];
  return (
    <div className="notice-picture print" data-scene={scene} aria-hidden="true">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        focusable="false"
      >
        <image
          href={FILES[`./notice/${scene}.webp`]}
          width={width}
          height={height}
        />
        {seat !== BLUE_SEAT && (
          <>
            <filter
              id={id}
              x="0"
              y="0"
              width="1"
              height="1"
              colorInterpolationFilters="sRGB"
            >
              <feColorMatrix values={tintMatrix(PLAYER_COLORS[seat])} />
            </filter>
            <image
              href={FILES[`./notice/${layer}.webp`]}
              width={width}
              height={height}
              filter={`url(#${id})`}
            />
          </>
        )}
      </svg>
    </div>
  );
}

/** A purchase out of reach: the player, their hands empty. */
export function PurchasePicture({
  buyer,
  beach,
}: {
  buyer: Seat;
  /** A free beach stands by the sea, not in a village. */
  beach: boolean;
}) {
  return <Picture scene={beach ? "buy-beach" : "buy"} seat={buyer} />;
}

/** A scene of the stage, the same for every player but for the clothes. */
export function SoloPicture({
  scene,
  seat,
}: {
  scene: "bankrupt" | "doubles";
  seat: Seat;
}) {
  return <Picture scene={scene} seat={seat} />;
}
