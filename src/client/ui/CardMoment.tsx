import { useCallback, useEffect, useRef, useState } from "react";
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
import { tellCard } from "./card-story.js";
import { type CardDraw, cardName } from "./chance-display.js";
import MomentCard from "./MomentCard.js";
import PurchaseNotice from "./Notice.js";
import { typeset } from "./PlaceSheet.js";
import { EXIT_MS, fadeMoment } from "./sheet-motion.js";

type TaxPayment = Extract<GameEvent, { type: "MoneyTransferred" }>;
type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Moment = {
  key: number;
  event: CardDraw | TaxPayment | Unaffordable;
  context: AnimationContext;
  readingMs: number;
};

/** One bounded reading moment in the Director queue, before the card's effects. */
export default function CardMoment({
  obscured = false,
  seats,
}: {
  obscured?: boolean;
  /** Everyone who plays on this screen; nobody for a spectator. */
  seats: readonly Seat[];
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
    let fade: ReturnType<typeof setTimeout> | undefined;
    let resolve: (() => void) | undefined;
    let key = 0;
    const complete = () => {
      clearTimeout(timer);
      clearTimeout(fade);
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
        key += 1;
        const next = { key, event, context, readingMs };
        return new Promise<void>((done) => {
          resolve = done;
          setMoment(next);
          timer = setTimeout(complete, readingMs);
          // The way out belongs to the same reserved time.
          fade = setTimeout(
            () => fadeMoment(dialog.current),
            readingMs - EXIT_MS,
          );
        });
      },
      cancel: complete,
      snap: complete,
    });
  }, []);
  useEffect(() => {
    if (moment || busy || obscured || !needsFocus.current) return;
    needsFocus.current = false;
    // The player may have gone on to something else beside a note.
    if (document.activeElement && document.activeElement !== document.body)
      return;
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
  const onDone = useCallback(() => finish.current(), []);

  const card = () => {
    if (!moment) return null;
    const { event, context, readingMs, key } = moment;
    const common = {
      ref: dialog,
      state: context.next,
      obscured,
      readingMs,
      reducedMotion,
      onDone,
    };
    if (event.type === "PurchaseUnaffordable")
      return (
        <PurchaseNotice
          key={key}
          {...common}
          event={event}
          staged={seats.includes(event.seat)}
          own={seats.length === 1 && event.seat === seats[0]}
        />
      );
    if (event.type === "CardDrawn") {
      const { sentence, staged } = tellCard(
        event,
        context.next,
        seats,
        context.upcoming,
      );
      return (
        <MomentCard
          key={key}
          {...common}
          name="chance"
          kind="card"
          bad={BAD_CHANCE_CARDS.includes(event.card)}
          staged={staged}
          seat={event.seat}
          label={t("Carte Surprise", "Chance card")}
          title={cardName(event.card)}
          picture={
            <CardArt
              wide={staged}
              className="chance-art"
              card={event.card}
              roll={event.roll}
              seat={event.seat}
            />
          }
        >
          <p id="chance-description" className="chance-impact">
            {typeset(sentence)}
          </p>
        </MomentCard>
      );
    }
    const seat = event.from ?? 0;
    const staged = seats.includes(seat);
    const payer =
      context.next.players.find((player) => player.seat === seat)?.name ??
      t("Le joueur", "The player");
    return (
      <MomentCard
        key={key}
        {...common}
        name="chance"
        kind="tax"
        bad
        staged={staged}
        seat={seat}
        label={t("Impôts", "Taxes")}
        title={t("Paiement des impôts", "Tax payment")}
        picture={
          <CardArt
            wide={staged}
            className="chance-art"
            card="Audit"
            seat={seat}
          />
        }
      >
        <p id="chance-description" className="chance-impact">
          {typeset(
            staged
              ? t(
                  `${money(event.amount)} versés à la banque.`,
                  `${money(event.amount)} paid to the bank.`,
                )
              : t(
                  `${payer} verse ${money(event.amount)} à la banque.`,
                  `${payer} pays the bank ${money(event.amount)}.`,
                ),
          )}
        </p>
      </MomentCard>
    );
  };
  // The region stays, so that a note about someone else is read out when it
  // comes in. A staged card is announced by the focus it takes.
  return createPortal(
    <div className="moment-region" aria-live="polite">
      {card()}
    </div>,
    document.body,
  );
}
