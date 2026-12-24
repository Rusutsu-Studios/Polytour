import type {
  GameEvent,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { useLocale } from "../i18n.js";
import { cardName } from "./chance-display.js";
import {
  type CardAim,
  describeAim,
  describeSale,
  type SaleNews,
} from "./choice-news.js";
import DrawnCard from "./DrawnCard.js";
import { NoticeShow, type StageProps } from "./Notice.js";
import { ShowFact, ShowPlayer } from "./Show.js";

/**
 * What a player decided, on the stage for the whole table: where their card
 * falls, or what they sell for a debt. It is read before it happens.
 */
export default function ChoiceNotice({
  event,
  state,
  upcoming,
  seats,
  ...frame
}: StageProps & {
  event: CardAim | SaleNews;
  state: PublicState;
  upcoming: readonly GameEvent[];
  seats: readonly Seat[];
}) {
  const { t } = useLocale();
  const news =
    event.type === "CardAimed"
      ? describeAim(event, state, upcoming, seats)
      : describeSale(event, state, seats);
  const player = state.players.find(({ seat }) => seat === event.seat);
  return (
    <NoticeShow
      {...frame}
      kind="choice"
      tone={news.tone}
      art={
        <DrawnCard card={event.type === "CardAimed" ? event.card : "Sale"} />
      }
      player={
        <ShowPlayer
          seat={event.seat}
          name={player?.name ?? ""}
          mood={
            event.type === "SaleConfirmed"
              ? "sad"
              : event.card === "Gift"
                ? "calm"
                : "joy"
          }
        >
          {event.type === "CardAimed"
            ? cardName(event.card)
            : (player?.cash ?? 0) < 0
              ? t("Dette à régler", "Debt to settle")
              : t("Vente", "Sale")}
        </ShowPlayer>
      }
      title={news.title}
    >
      <ShowFact id="notice-description">{news.fact}</ShowFact>
    </NoticeShow>
  );
}
