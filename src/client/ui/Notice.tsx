import { getTile } from "../../shared/board/index.js";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { money, PLAYER_COLORS, tileColor, tileName } from "./board-display.js";
import CityIllustration from "./CityIllustration.js";
import EventNote from "./EventNote.js";
import PlayerAvatar from "./PlayerAvatar.js";
import Show, { ShowContinue, ShowDialog, ShowTitle } from "./Show.js";
import "./Notice.css";
import "./PriceLabel.css";

type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;

type NoticeProps = {
  event: Unaffordable;
  state: PublicState;
  readingMs: number;
  reducedMotion: boolean;
  onDone: () => void;
};

/** What the notice says and shows, on the stage as on a note. */
function readNotice(event: Unaffordable, state: PublicState) {
  const property = state.properties.find((entry) => entry.tile === event.tile);
  return {
    buyer: state.players.find((player) => player.seat === event.seat),
    city: tileName(event.tile, state.config),
    buyout: event.purchase === "buyout",
    owner: property?.owner ?? null,
    drawing: (
      <CityIllustration
        level={property?.level ?? 0}
        color={PLAYER_COLORS[property?.owner ?? event.seat]}
        accent={tileColor(event.tile, state.config)}
        resort={getTile(event.tile, state.config)?.kind === "resort"}
        flag={typeof property?.owner === "number"}
      />
    ),
  };
}

/** You cannot pay for the city you landed on. */
export default function PurchaseNotice({
  event,
  state,
  own,
  obscured,
  readingMs,
  reducedMotion,
  onDone,
}: NoticeProps & {
  /** The only player of this screen, so the notice says "you". */
  own: boolean;
  obscured: boolean;
}) {
  const { t } = useLocale();
  const { buyer, city, buyout, owner, drawing } = readNotice(event, state);
  const name = buyer?.name ?? t("Joueur", "Player");
  const verbFr = buyout ? "racheter" : "acheter";
  const verbEn = buyout ? "buy out" : "buy";
  return (
    <ShowDialog
      className="notice-dialog"
      obscured={obscured}
      onDone={onDone}
      data-moment="notice"
      aria-labelledby="notice-title"
      aria-describedby="notice-description"
    >
      <Show
        tone="plain"
        reducedMotion={reducedMotion}
        art={
          <div className="notice-art" aria-hidden="true">
            {drawing}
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
          {own
            ? t(
                `Vous n’avez pas assez d’argent pour ${verbFr} ${city}`,
                `You don’t have enough money to ${verbEn} ${city}`,
              )
            : t(
                `${name} n’a pas assez d’argent pour ${verbFr} ${city}`,
                `${name} doesn’t have enough money to ${verbEn} ${city}`,
              )}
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
    </ShowDialog>
  );
}

/** The same refusal for somebody else: one sentence under the city. */
export function PurchaseNote({ event, state, ...note }: NoticeProps) {
  const { t } = useLocale();
  const { buyer, city, buyout, drawing } = readNotice(event, state);
  const name = buyer?.name ?? t("Joueur", "Player");
  return (
    <EventNote
      {...note}
      seat={event.seat}
      tone="plain"
      moment="notice"
      title={
        <h2 id="notice-title">
          {buyout
            ? t(
                `${name} n’a pas assez d’argent pour racheter ${city}`,
                `${name} doesn’t have enough money to buy out ${city}`,
              )
            : t(
                `${name} n’a pas assez d’argent pour acheter ${city}`,
                `${name} doesn’t have enough money to buy ${city}`,
              )}
        </h2>
      }
      art={
        <>
          {drawing}
          <b className="price-tag">{money(event.price)}</b>
        </>
      }
    />
  );
}
