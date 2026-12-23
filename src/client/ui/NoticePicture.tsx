import { type ReactNode, useId } from "react";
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
 * Where each kind of scene holds its blank price sign: centre and width in the
 * 800 x 470 picture.
 */
const SIGNS = {
  buy: { x: 532, y: 257, width: 236 },
  buyout: { x: 530, y: 265, width: 231 },
} as const;

/**
 * The part of the 800 x 470 stage to show; `bankrupt` is a little taller, with
 * sky above its cloud. The edges of `doubles` are stretched sky and hedges; a
 * note only has room for the player.
 */
const VIEWS = {
  purchase: { full: "0 0 800 470", close: "100 74 312 312" },
  bankrupt: { full: "0 0 800 488", close: "168 63 366 366" },
  doubles: { full: "60 76 671 394", close: "92 76 394 394" },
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
  close,
  tints,
  children,
}: {
  scene: string;
  view: keyof typeof VIEWS;
  /** Cropped to the player, for a note. */
  close: boolean;
  tints: readonly Tint[];
  children?: ReactNode;
}) {
  const id = useId();
  return (
    <div
      className="notice-picture print"
      data-close={close || undefined}
      aria-hidden="true"
    >
      <svg
        viewBox={VIEWS[view][close ? "close" : "full"]}
        aria-hidden="true"
        focusable="false"
      >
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
        {children}
      </svg>
    </div>
  );
}

/** A purchase out of reach, with the real price written on its blank sign. */
export function PurchasePicture({
  buyer,
  owner,
  beach,
  price,
  close = false,
}: {
  buyer: Seat;
  /** Whose city it is, in a buyout. */
  owner: Seat | null;
  /** A free beach stands by the sea, not in a village. */
  beach: boolean;
  price: string;
  close?: boolean;
}) {
  const { scene, tints } = castScene(buyer, owner, beach);
  const sign = SIGNS[scene.startsWith("buyout") ? "buyout" : "buy"];
  return (
    <Picture scene={scene} view="purchase" close={close} tints={tints}>
      <text
        className="notice-price"
        x={sign.x}
        y={sign.y}
        textAnchor="middle"
        dominantBaseline="central"
        // About 0.6 em per character keeps "1,16 M" inside the sign too.
        fontSize={Math.min(sign.width / 3.6, (sign.width * 1.4) / price.length)}
      >
        {price}
      </text>
    </Picture>
  );
}

/** A scene painted once, in royal blue, and tinted for every other player. */
export function SoloPicture({
  scene,
  seat,
  close = false,
}: {
  scene: "bankrupt" | "doubles";
  seat: Seat;
  close?: boolean;
}) {
  return (
    <Picture
      scene={scene}
      view={scene}
      close={close}
      tints={seat === BLUE_SEAT ? [] : [{ layer: `tint-${scene}`, seat }]}
    />
  );
}
