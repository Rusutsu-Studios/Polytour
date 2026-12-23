import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState } from "react";
import {
  DECISION_TIMING,
  ECONOMY,
  ruleEconomy,
} from "../../shared/board/index.js";
import {
  BAD_CHANCE_CARDS,
  economyRule,
  type GameEvent,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import {
  type AnimationContext,
  director,
  useDirector,
} from "../director/director.js";
import { translate, useLocale } from "../i18n.js";
import { money } from "./board-display.js";
import { cardReach, describeCardNews } from "./card-news.js";
import { type CardDraw, describeCard } from "./chance-display.js";
import DrawnCard from "./DrawnCard.js";
import EventNote from "./EventNote.js";
import PurchaseNotice, { PurchaseNote } from "./Notice.js";
import Show, {
  ShowContinue,
  ShowDialog,
  ShowFact,
  ShowPlayer,
  ShowTitle,
} from "./Show.js";
import SpaceArt from "./SpaceArt.js";
import { LEAVE_MS } from "./useLeaving.js";
import "./PriceLabel.css";
import "./CardMoment.css";

type TaxPayment = Extract<GameEvent, { type: "MoneyTransferred" }>;
type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Moment = {
  /** Two moments in a row are two pieces, even for the same card. */
  id: number;
  event: CardDraw | TaxPayment | Unaffordable;
  context: AnimationContext;
  readingMs: number;
};

/**
 * One bounded reading moment in the Director queue, before the card's effects.
 * What concerns a player of this screen takes the stage; the same event for
 * somebody else is a note beside their medallion, for the same time.
 */
export default function CardMoment({
  obscured = false,
  seats,
}: {
  obscured?: boolean;
  /** The seats played on this screen; none for a spectator. */
  seats: readonly Seat[];
}) {
  const [moment, setMoment] = useState<Moment | null>(null);
  const finish = useRef<() => void>(() => {});
  const restoreFocus = useRef<HTMLElement | null>(null);
  const needsFocus = useRef(false);
  const { reducedMotion, busy } = useDirector();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resolve: (() => void) | undefined;
    let played = 0;
    const complete = () => {
      clearTimeout(timer);
      timer = undefined;
      if (resolve)
        needsFocus.current =
          document.activeElement === document.body ||
          document.activeElement?.closest(".show-dialog, .event-note") != null;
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
        played += 1;
        const id = played;
        return new Promise<void>((done) => {
          resolve = done;
          setMoment({ id, event, context, readingMs });
          // It leaves within its own time, so the queue never waits for it.
          const leaveMs = context.reducedMotion ? 0 : LEAVE_MS;
          timer = setTimeout(() => {
            setMoment(null);
            timer = setTimeout(complete, leaveMs);
          }, readingMs - leaveMs);
        });
      },
      cancel: complete,
      snap: complete,
    });
  }, []);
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
  return (
    // News for everyone, announced without taking the focus.
    <div role="status">
      <AnimatePresence>
        {moment && (
          <MomentPiece
            key={moment.id}
            moment={moment}
            obscured={obscured}
            seats={seats}
            reducedMotion={reducedMotion}
            onDone={() => finish.current()}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

/** Why it is this much: a share of the investment, or the least it can be. */
function taxReason(event: Moment["event"], state: PublicState) {
  const { minimumTax } = ruleEconomy(economyRule(state.config));
  return event.type === "MoneyTransferred" && event.amount === minimumTax
    ? translate("C’est l’impôt minimum.", "This is the minimum tax.")
    : translate(
        `${ECONOMY.taxPercent} % du montant investi.`,
        `${ECONOMY.taxPercent}% of the money invested.`,
      );
}

function MomentPiece({
  moment: { event, context, readingMs },
  obscured,
  seats,
  reducedMotion,
  onDone,
}: {
  moment: Moment;
  obscured: boolean;
  seats: readonly Seat[];
  reducedMotion: boolean;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const state = context.next;
  if (event.type === "PurchaseUnaffordable")
    return seats.includes(event.seat) ? (
      <PurchaseNotice
        event={event}
        state={state}
        // On a shared screen "you" is nobody.
        own={seats.length === 1}
        obscured={obscured}
        readingMs={readingMs}
        reducedMotion={reducedMotion}
        onDone={onDone}
      />
    ) : (
      <PurchaseNote
        event={event}
        state={state}
        readingMs={readingMs}
        reducedMotion={reducedMotion}
        onDone={onDone}
      />
    );

  const drawn = event.type === "CardDrawn" ? event : null;
  const paid = money(event.type === "CardDrawn" ? 0 : event.amount);
  const seat = event.type === "CardDrawn" ? event.seat : (event.from ?? 0);
  const mine = seats.includes(seat);
  const reach =
    drawn && !mine ? cardReach(drawn, state, context.upcoming, seats) : null;
  const name =
    state.players.find((player) => player.seat === seat)?.name ??
    t("Joueur", "Player");
  const card = drawn && describeCard(drawn, state);
  const title = card?.title ?? t("Paiement des impôts", "Tax payment");
  const bad = drawn ? BAD_CHANCE_CARDS.includes(drawn.card) : true;
  const art = drawn ? (
    <DrawnCard card={drawn.card} roll={drawn.roll} />
  ) : (
    <SpaceArt kind="tax" className="chance-art tax-art" />
  );
  if (!mine && !reach)
    return (
      <EventNote
        seat={seat}
        tone={bad ? "bad" : "good"}
        moment={drawn ? "card" : "tax"}
        title={<h2 id="chance-title">{title}</h2>}
        art={art}
        readingMs={readingMs}
        reducedMotion={reducedMotion}
        onDone={onDone}
      >
        <p id="chance-description" className="chance-impact">
          {drawn
            ? describeCardNews(drawn, state, false)
            : t(
                `${name} verse ${paid} à la banque.`,
                `${name} pays ${paid} to the bank.`,
              )}
        </p>
      </EventNote>
    );
  // Reached by somebody else's card, the band takes the colour it has for you.
  const tone = (reach ? !reach.good : bad) ? "bad" : "good";
  return (
    <ShowDialog
      className="chance-dialog"
      obscured={obscured}
      onDone={onDone}
      data-moment={drawn ? "card" : "tax"}
      data-bad={tone === "bad"}
      aria-labelledby="chance-title"
      aria-describedby={
        drawn ? "chance-description" : "tax-amount chance-description"
      }
    >
      <Show
        className="chance-card"
        tone={tone}
        reducedMotion={reducedMotion}
        art={art}
      >
        <ShowPlayer seat={seat} name={name} mood={bad ? "shock" : "joy"}>
          {drawn ? (
            t("Carte Surprise", "Chance card")
          ) : (
            <h2 id="chance-title">{title}</h2>
          )}
        </ShowPlayer>
        {card ? (
          <ShowTitle id="chance-title" reducedMotion={reducedMotion}>
            {title}
          </ShowTitle>
        ) : (
          <ShowTitle
            id="tax-amount"
            className="chance-impact"
            size="amount"
            reducedMotion={reducedMotion}
          >
            {`- ${paid}`}
          </ShowTitle>
        )}
        <ShowFact
          id="chance-description"
          className={card ? "chance-impact" : ""}
        >
          {reach && drawn
            ? describeCardNews(drawn, state, seats.length === 1)
            : (card?.short ?? taxReason(event, state))}
        </ShowFact>
        <ShowContinue readingMs={readingMs} onClick={onDone}>
          {t("Continuer", "Continue")}
        </ShowContinue>
      </Show>
    </ShowDialog>
  );
}
