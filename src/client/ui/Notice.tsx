import type { RefObject } from "react";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import MomentCard from "./MomentCard.js";
import { PawnFigure } from "./PawnPortrait.js";
import { PlacePicture } from "./PlaceSheet.js";
import "./Notice.css";

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;

const signWidth = (price: string) => 30 + price.length * 13;

/** The price, painted on a board on the pavement in front of the lot. */
function PriceSign({
  price,
  x,
  y,
  scale = 1,
}: {
  price: string;
  x: number;
  y: number;
  scale?: number;
}) {
  const width = signWidth(price);
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cx="9" rx="34" ry="7" fill="rgb(21 25 30 / 12%)" />
      <path
        d={`M${-width * 0.28} 0v-34M${width * 0.28} 0v-34`}
        stroke="#8d6b4c"
        strokeWidth="6"
      />
      <rect
        x={-width / 2}
        y="-62"
        width={width}
        height="38"
        rx="7"
        fill="#fff"
        stroke="#8d6b4c"
        strokeWidth="4"
      />
      <text
        y="-35.5"
        textAnchor="middle"
        fontSize="22"
        fontWeight="800"
        fill="#15191e"
      >
        {price}
      </text>
    </g>
  );
}

/** Everyone sees when a player cannot pay for the city they landed on. */
export default function PurchaseNotice({
  ref,
  event,
  state,
  own,
  staged,
  ...moment
}: {
  ref: RefObject<HTMLDialogElement | null>;
  event: Unaffordable;
  state: PublicState;
  /** The viewer is this player, so the notice says "you". */
  own: boolean;
  /** It is about someone on this screen. */
  staged: boolean;
  obscured: boolean;
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const player = state.players.find((entry) => entry.seat === event.seat);
  const name = player?.name ?? t("Joueur", "Player");
  const cash = player?.cash ?? 0;
  const city = tileName(event.tile, state.config);
  const price = money(event.price);
  const buyout = event.purchase === "buyout";
  const owner =
    state.properties.find((property) => property.tile === event.tile)?.owner ??
    null;
  const verbFr = buyout ? "racheter" : "acheter";
  const verbEn = buyout ? "buy out" : "buy";
  return (
    <MomentCard
      ref={ref}
      {...moment}
      staged={staged}
      name="notice"
      kind="notice"
      bad
      seat={event.seat}
      state={state}
      label={buyout ? t("Rachat", "Buyout") : t("Achat", "Purchase")}
      title={
        own
          ? t(
              `Vous n’avez pas assez d’argent pour ${verbFr} ${city}`,
              `You don’t have enough money to ${verbEn} ${city}`,
            )
          : t(
              `${name} n’a pas assez d’argent pour ${verbFr} ${city}`,
              `${name} doesn’t have enough money to ${verbEn} ${city}`,
            )
      }
      picture={
        <PlacePicture
          state={state}
          tile={event.tile}
          color={owner === null ? undefined : PLAYER_COLORS[owner]}
          // The sign and the payer stand on the pavement in front of the
          // place: beside each other in a moment, under it in a narrow note.
          frame={staged ? [-2, 0, 306, 206] : [0, 14, 226, 244]}
        >
          <PriceSign
            price={price}
            // In a note, a long price still starts inside the picture.
            x={staged ? -88 : Math.max(-44, signWidth(price) * 0.6 - 105)}
            y={staged ? 92 : 124}
            scale={staged ? 1 : 1.2}
          />
          <PawnFigure
            seat={event.seat}
            x={staged ? 96 : 68}
            y={staged ? 92 : 122}
            scale={staged ? 0.56 : 0.66}
            arms="shrug"
            mood="sorry"
          />
        </PlacePicture>
      }
    >
      <p id="notice-description" className="notice-sums">
        <span>
          {buyout ? t("Rachat", "Buyout") : t("Prix", "Price")}{" "}
          <strong>{price}</strong>
        </span>{" "}
        ·{" "}
        <span>
          {t("Argent", "Cash")}{" "}
          <strong className="notice-short">{money(cash)}</strong>
        </span>
      </p>
    </MomentCard>
  );
}
