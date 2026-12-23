import type { Ref } from "react";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileName } from "./board-display.js";
import MomentCard from "./MomentCard.js";
import { PawnFigure } from "./PawnPortrait.js";
import { PlacePicture } from "./PlaceSheet.js";
import "./Notice.css";

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;

/** The price, painted on a board on the pavement in front of the lot. */
function PriceSign({ price }: { price: string }) {
  const width = 30 + price.length * 13;
  return (
    <g transform="translate(-64 64)">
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
  readingMs,
  reducedMotion,
  onDone,
}: {
  ref: Ref<HTMLDialogElement>;
  event: Unaffordable;
  state: PublicState;
  /** The viewer is this player, so the notice says "you". */
  own: boolean;
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const player = state.players.find((entry) => entry.seat === event.seat);
  const name = player?.name ?? t("Joueur", "Player");
  const cash = player?.cash ?? 0;
  const city = tileName(event.tile, state.config);
  const buyout = event.purchase === "buyout";
  const owner =
    state.properties.find((property) => property.tile === event.tile)?.owner ??
    null;
  const verbFr = buyout ? "racheter" : "acheter";
  const verbEn = buyout ? "buy out" : "buy";
  return (
    <MomentCard
      ref={ref}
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
        >
          {owner !== null && buyout && (
            <PawnFigure seat={owner} x={-148} y={56} scale={0.52} />
          )}
          <PriceSign price={money(event.price)} />
          <PawnFigure
            seat={event.seat}
            x={56}
            y={74}
            scale={0.6}
            arms="shrug"
            mood="sorry"
          />
        </PlacePicture>
      }
      readingMs={readingMs}
      reducedMotion={reducedMotion}
      onDone={onDone}
    >
      <p id="notice-description" className="notice-sums">
        {buyout ? t("Rachat", "Buyout") : t("Prix", "Price")}{" "}
        <strong>{money(event.price)}</strong> <span>·</span>{" "}
        {t("Argent", "Cash")}{" "}
        <strong className="notice-short">{money(cash)}</strong>
      </p>
    </MomentCard>
  );
}
