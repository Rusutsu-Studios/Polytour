import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DECISION_TIMING } from "../../shared/board/index.js";
import {
  BAD_CHANCE_CARDS,
  type GameEvent,
  type Seat,
} from "../../shared/engine/index.js";
import {
  type AnimationContext,
  director,
  useDirector,
} from "../director/director.js";
import { useLocale } from "../i18n.js";
import { money } from "./board-display.js";
import { type CardDraw, describeCard } from "./chance-display.js";
import DrawnCard from "./DrawnCard.js";
import PurchaseNotice from "./Notice.js";
import Show, { ShowContinue, ShowPlayer, ShowTitle } from "./Show.js";
import SpaceArt from "./SpaceArt.js";
import "./PriceLabel.css";
import "./CardMoment.css";

type TaxPayment = Extract<GameEvent, { type: "MoneyTransferred" }>;
type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Moment = {
  event: CardDraw | TaxPayment | Unaffordable;
  context: AnimationContext;
  readingMs: number;
};

/** One bounded reading moment in the Director queue, before the card's effects. */
export default function CardMoment({
  obscured = false,
  ownSeat = null,
}: {
  obscured?: boolean;
  /** The viewer's one seat; null on a shared screen or for a spectator. */
  ownSeat?: Seat | null;
}) {
  const { t } = useLocale();
  const [moment, setMoment] = useState<Moment | null>(null);
  const finish = useRef<() => void>(() => {});
  const dialog = useRef<HTMLDialogElement>(null);
  const restoreFocus = useRef<HTMLElement | null>(null);
  const needsFocus = useRef(false);
  const { reducedMotion, busy } = useDirector();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resolve: (() => void) | undefined;
    const complete = () => {
      clearTimeout(timer);
      timer = undefined;
      if (resolve) needsFocus.current = true;
      setMoment(null);
      const done = resolve;
      resolve = undefined;
      done?.();
    };
    finish.current = complete;
    return director.registerPresenter({
      animate(event, context) {
        if (
          event.type !== "CardDrawn" &&
          event.type !== "PurchaseUnaffordable" &&
          !(
            event.type === "MoneyTransferred" &&
            event.reason === "Tax" &&
            event.from !== null
          )
        )
          return Promise.resolve();
        complete();
        restoreFocus.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        needsFocus.current = false;
        // The engine reserves this reading time before the next decision.
        // Catch-up never compresses a reading moment below six seconds.
        const readingMs =
          event.type === "CardDrawn"
            ? Math.max(
                DECISION_TIMING.taxAnimation,
                DECISION_TIMING.cardAnimation / context.playbackRate,
              )
            : event.type === "PurchaseUnaffordable"
              ? DECISION_TIMING.noticeAnimation
              : DECISION_TIMING.taxAnimation;
        return new Promise<void>((done) => {
          resolve = done;
          setMoment({ event, context, readingMs });
          timer = setTimeout(complete, readingMs);
        });
      },
      cancel: complete,
      snap: complete,
    });
  }, []);
  useEffect(() => {
    if (!moment || obscured || !dialog.current) return;
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, [moment, obscured]);
  useEffect(() => {
    if (moment || busy || obscured || !needsFocus.current) return;
    needsFocus.current = false;
    const previous = restoreFocus.current;
    if (
      previous?.isConnected &&
      previous !== document.body &&
      !previous.matches(":disabled")
    )
      previous.focus();
    else
      document
        .querySelector<HTMLElement>(".decision-compact .roll-button")
        ?.focus();
  }, [moment, busy, obscured]);
  if (!moment) return null;
  const { event, context, readingMs } = moment;
  if (event.type === "PurchaseUnaffordable")
    return createPortal(
      <PurchaseNotice
        ref={dialog}
        event={event}
        state={context.next}
        own={event.seat === ownSeat}
        readingMs={readingMs}
        reducedMotion={reducedMotion}
        onDone={() => finish.current()}
      />,
      document.body,
    );
  const tax = event.type === "MoneyTransferred";
  const seat = event.type === "CardDrawn" ? event.seat : (event.from ?? 0);
  const card =
    event.type === "CardDrawn"
      ? describeCard(event, context.next)
      : {
          title: t("Paiement des impôts", "Tax payment"),
          short: t(
            `${money(event.amount)} versés à la banque.`,
            `${money(event.amount)} paid to the bank.`,
          ),
        };
  const bad =
    event.type !== "CardDrawn" || BAD_CHANCE_CARDS.includes(event.card);
  const player = context.next.players.find((entry) => entry.seat === seat);
  return createPortal(
    <dialog
      ref={dialog}
      className="show-dialog chance-dialog"
      data-moment={tax ? "tax" : "card"}
      data-bad={bad}
      aria-labelledby="chance-title"
      aria-describedby="chance-description"
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        finish.current();
      }}
    >
      <Show
        // A second card in a row deals itself again.
        key={
          event.type === "CardDrawn"
            ? `${event.seat}-${event.card}`
            : `tax-${seat}-${event.amount}`
        }
        className="chance-card"
        tone={bad ? "bad" : "good"}
        reducedMotion={reducedMotion}
        art={
          event.type === "CardDrawn" ? (
            <DrawnCard card={event.card} roll={event.roll} />
          ) : (
            <div className="tax-art" aria-hidden="true">
              <SpaceArt kind="tax" className="chance-art" />
              <b className="price-tag">- {money(event.amount)}</b>
            </div>
          )
        }
      >
        <ShowPlayer
          seat={seat}
          name={player?.name ?? t("Joueur", "Player")}
          mood={bad ? "shock" : "joy"}
        >
          {tax ? t("Impôts", "Taxes") : t("Carte Surprise", "Chance card")}
        </ShowPlayer>
        <ShowTitle id="chance-title" reducedMotion={reducedMotion}>
          {card.title}
        </ShowTitle>
        <p id="chance-description" className="show-fact chance-impact">
          {card.short}
        </p>
        <ShowContinue readingMs={readingMs} onClick={() => finish.current()}>
          {t("Continuer", "Continue")}
        </ShowContinue>
      </Show>
    </dialog>,
    document.body,
  );
}
