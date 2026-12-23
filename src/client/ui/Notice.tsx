import type { Ref } from "react";
import { getTile } from "../../shared/board/index.js";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileColor, tileName } from "./board-display.js";
import CityIllustration from "./CityIllustration.js";
import PlayerAvatar from "./PlayerAvatar.js";
import Show, { ShowContinue, ShowTitle } from "./Show.js";
import "./Notice.css";
import "./PriceLabel.css";

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;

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
  const buyer = state.players.find((player) => player.seat === event.seat);
  const name = buyer?.name ?? t("Joueur", "Player");
  const city = tileName(event.tile, state.config);
  const buyout = event.purchase === "buyout";
  const property = state.properties.find((entry) => entry.tile === event.tile);
  const owner = property?.owner ?? null;
  const verbFr = buyout ? "racheter" : "acheter";
  const verbEn = buyout ? "buy out" : "buy";
  const headline = own
    ? t(
        `Vous n’avez pas assez d’argent pour ${verbFr} ${city}`,
        `You don’t have enough money to ${verbEn} ${city}`,
      )
    : t(
        `${name} n’a pas assez d’argent pour ${verbFr} ${city}`,
        `${name} doesn’t have enough money to ${verbEn} ${city}`,
      );
  return (
    <dialog
      ref={ref}
      className="show-dialog notice-dialog"
      data-moment="notice"
      aria-labelledby="notice-title"
      aria-describedby="notice-description"
      onKeyDown={(keyboard) => {
        if (keyboard.key === "Escape") keyboard.stopPropagation();
      }}
      onCancel={(cancel) => {
        cancel.preventDefault();
        onDone();
      }}
    >
      <Show
        tone="plain"
        reducedMotion={reducedMotion}
        art={
          <div className="notice-art" aria-hidden="true">
            <CityIllustration
              level={property?.level ?? 0}
              color={PLAYER_COLORS[owner ?? event.seat]}
              accent={tileColor(event.tile, state.config)}
              resort={getTile(event.tile, state.config)?.kind === "resort"}
              flag={owner !== null}
            />
            {/* The owner names their price; the buyer cannot meet it. */}
            {buyout && owner !== null && (
              <div className="notice-owner" data-seat={owner}>
                <PlayerAvatar seat={owner} mood="joy" />
              </div>
            )}
            <b className="price-tag">{money(event.price)}</b>
            <div className="notice-buyer" data-seat={event.seat}>
              <PlayerAvatar seat={event.seat} mood="sad" />
            </div>
          </div>
        }
      >
        <ShowTitle
          id="notice-title"
          size="sentence"
          reducedMotion={reducedMotion}
        >
          {headline}
        </ShowTitle>
        <p id="notice-description" className="show-fact notice-sums">
          <span>
            {buyout ? t("Rachat", "Buyout") : t("Prix", "Price")}{" "}
            <strong>{money(event.price)}</strong>
          </span>
          <span className="sr-only"> · </span>
          <span data-short="true">
            {t("Argent", "Cash")} <strong>{money(buyer?.cash ?? 0)}</strong>
          </span>
        </p>
        <ShowContinue readingMs={readingMs} onClick={onDone}>
          {t("Continuer", "Continue")}
        </ShowContinue>
      </Show>
    </dialog>
  );
}
