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
import CardArt from "./CardArt.js";
import { type CardDraw, describeCard } from "./chance-display.js";
import MomentCard from "./MomentCard.js";
import PurchaseNotice from "./Notice.js";
import { typeset } from "./PlaceSheet.js";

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
  return createPortal(
    <MomentCard
      ref={dialog}
      name="chance"
      kind={tax ? "tax" : "card"}
      bad={
        tax ||
        (event.type === "CardDrawn" && BAD_CHANCE_CARDS.includes(event.card))
      }
      seat={seat}
      state={context.next}
      label={tax ? t("Impôts", "Taxes") : t("Carte Surprise", "Chance card")}
      title={card.title}
      picture={
        <CardArt
          wide
          className="chance-art"
          card={event.type === "CardDrawn" ? event.card : "Audit"}
          roll={event.type === "CardDrawn" ? event.roll : undefined}
          seat={seat}
        />
      }
      readingMs={readingMs}
      reducedMotion={reducedMotion}
      onDone={() => finish.current()}
    >
      <p id="chance-description" className="chance-impact">
        {typeset(card.short)}
      </p>
    </MomentCard>,
    document.body,
  );
}
