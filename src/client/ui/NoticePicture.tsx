import { useId } from "react";
import type { Seat } from "../../shared/engine/index.js";
import { PLAYER_COLORS } from "./board-display.js";
import { tintMatrix } from "./tint.js";
import "./NoticePicture.css";

type Tint = { readonly layer: string; readonly seat: Seat };

/**
 * Generated scenes (docs/CARD_ART.md): `buy-<seat>` and
 * `buyout-<buyer seat>-<owner seat>` for a purchase, `buy-beach`, `bankrupt` and
 * `doubles` for everyone.
 */
const SCENES = import.meta.glob<string>("./notice/*.webp", {
  eager: true,
  import: "default",
});
/**
 * The seats whose own colour is painted; the clothes of the others are tinted.
 * The coral scenes were painted for an older red, so red is tinted too.
 */
const PAINTED_SEATS: readonly Seat[] = [1, 3];
/** The one seat whose colour the royal blue scenes already wear. */
const BLUE_SEAT: Seat = 1;
/** The picture for these players, and the clothes to tint over it. */
function castScene(buyer: Seat, owner: Seat | null, beach: boolean) {
  const own = PAINTED_SEATS.includes(buyer);
  // The same woman at the same place, painted in blue only.
  if (owner === null && beach)
    return {
      scene: "buy-beach",
      tints: buyer === BLUE_SEAT ? [] : [{ layer: "tint-buy", seat: buyer }],
    };
  if (owner === null)
    return own
      ? { scene: `buy-${buyer}`, tints: [] }
      : { scene: "buy-1", tints: [{ layer: "tint-buy", seat: buyer }] };
  const tints: Tint[] = [];
  if (!own) tints.push({ layer: "tint-buyer", seat: buyer });
  if (!PAINTED_SEATS.includes(owner))
    tints.push({ layer: "tint-owner", seat: owner });
  // A tinted player wears any painted colour but the other player's.
  const buyerScene = own ? buyer : owner === 1 ? 0 : 1;
  const ownerScene = PAINTED_SEATS.includes(owner)
    ? owner
    : buyerScene === 0
      ? 1
      : 0;
  return { scene: `buyout-${buyerScene}-${ownerScene}`, tints };
}
/**
 * The part of the 800 x 470 stage to show. `bankrupt` is a little taller, with
 * sky above its cloud, and the edges of `doubles` are stretched sky and hedges.
 * A purchase only goes on a note: it has room for the player alone.
 */
const VIEWS = {
  purchase: "100 74 312 312",
  bankrupt: "0 0 800 488",
  doubles: "60 76 671 394",
} as const;
/**
 * Where a scene lies on the stage: the purchases are a little wider than it.
 * The view cuts them, never `slice`: browsers scale down a sliced picture
 * without smoothing it, and its contours come out as steps.
 */
const PLACES = {
  purchase: { x: -11.25, width: 822.5, height: 470 },
  bankrupt: { x: 0, width: 800, height: 488 },
  doubles: { x: 0, width: 800, height: 470 },
} as const;

/** A painted scene, printed like the cards. */
function Picture({
  scene,
  view,
  tints,
}: {
  scene: string;
  view: keyof typeof VIEWS;
  tints: readonly Tint[];
}) {
  const id = useId();
  return (
    <div className="notice-picture print" data-view={view} aria-hidden="true">
      <svg viewBox={VIEWS[view]} aria-hidden="true" focusable="false">
        <defs>
          {tints.map(({ layer, seat }) => (
            <filter
              key={layer}
              id={`${id}${layer}`}
              x="0"
              y="0"
              width="1"
              height="1"
              colorInterpolationFilters="sRGB"
            >
              <feColorMatrix values={tintMatrix(PLAYER_COLORS[seat])} />
            </filter>
          ))}
        </defs>
        <image href={SCENES[`./notice/${scene}.webp`]} {...PLACES[view]} />
        {tints.map(({ layer }) => (
          <image
            key={layer}
            href={SCENES[`./notice/${layer}.webp`]}
            {...PLACES[view]}
            filter={`url(#${id}${layer})`}
          />
        ))}
      </svg>
    </div>
  );
}

/** A purchase out of reach: the player, their purse empty. */
export function PurchasePicture({
  buyer,
  owner,
  beach,
}: {
  buyer: Seat;
  /** Whose city it is, in a buyout. */
  owner: Seat | null;
  /** A free beach stands by the sea, not in a village. */
  beach: boolean;
}) {
  const { scene, tints } = castScene(buyer, owner, beach);
  return <Picture scene={scene} view="purchase" tints={tints} />;
}

/** A scene painted once, in royal blue, and tinted for every other player. */
export function SoloPicture({
  scene,
  seat,
}: {
  scene: "bankrupt" | "doubles";
  seat: Seat;
}) {
  return (
    <Picture
      scene={scene}
      view={scene}
      tints={seat === BLUE_SEAT ? [] : [{ layer: `tint-${scene}`, seat }]}
    />
  );
}
