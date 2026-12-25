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
import ChoiceNotice from "./ChoiceNotice.js";
import { cardReach, describeCardNews } from "./card-news.js";
import { type CardDraw, describeCard } from "./chance-display.js";
import type { CardAim, SaleNews } from "./choice-news.js";
import DrawnCard from "./DrawnCard.js";
import EventNote from "./EventNote.js";
import { BankruptcyNotice, DoublesNotice, PurchaseNote } from "./Notice.js";
import Show, {
  ShowContinue,
  ShowDialog,
  ShowFact,
  ShowPlayer,
  ShowTitle,
} from "./Show.js";
import { LEAVE_MS } from "./useLeaving.js";
import "./PriceLabel.css";

type TaxPayment = Extract<GameEvent, { type: "MoneyTransferred" }>;
type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Bankruptcy = Extract<GameEvent, { type: "PlayerBankrupt" }>;
type IslandTrip = Extract<GameEvent, { type: "SentToIsland" }>;
type MomentEvent =
  | CardDraw
  | TaxPayment
  | Unaffordable
  | Bankruptcy
  | IslandTrip
  | CardAim
  | SaleNews;
type Moment = {
  /** Two moments in a row are two pieces, even for the same card. */
  id: number;
  event: MomentEvent;
  context: AnimationContext;
  readingMs: number;
};

/**
 * The engine reserves this reading time before the next decision. Catch-up
 * never compresses a card below six seconds, nor the shorter notices at all.
 */
function readingTime(event: MomentEvent, playbackRate: number) {
  switch (event.type) {
    case "CardDrawn":
      return Math.max(
        DECISION_TIMING.taxAnimation,
        DECISION_TIMING.cardAnimation / playbackRate,
      );
    case "PurchaseUnaffordable":
      return DECISION_TIMING.noticeAnimation;
    case "CardAimed":
    case "SaleConfirmed":
      return DECISION_TIMING.choiceAnimation;
    case "PlayerBankrupt":
      return DECISION_TIMING.bankruptcyAnimation;
    case "SentToIsland":
      return DECISION_TIMING.tripleDoubleAnimation;
    case "MoneyTransferred":
      return DECISION_TIMING.taxAnimation;
  }
}

/**
 * One bounded reading moment in the Director queue, before what it announces.
 * Whatever changes the match takes the stage for the whole table: a card, what
 * its player chose, a sale for a debt, three doubles, a bankruptcy. A purchase
 * out of reach and somebody else's tax are a note beside their medallion.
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
    const show = (event: MomentEvent, context: AnimationContext) => {
      complete();
      restoreFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      needsFocus.current = false;
      const readingMs = readingTime(event, context.playbackRate);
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
    };
    return director.registerPresenter({
      // Read why first, then watch the pawn leave.
      announce: (event, context) =>
        event.type === "SentToIsland" && event.reason === "triple-double"
          ? show(event, context)
          : null,
      animate: (event, context) =>
        event.type === "CardDrawn" ||
        event.type === "PurchaseUnaffordable" ||
        event.type === "PlayerBankrupt" ||
        event.type === "CardAimed" ||
        event.type === "SaleConfirmed" ||
        (event.type === "MoneyTransferred" &&
          event.reason === "Tax" &&
          event.from !== null)
          ? show(event, context)
          : Promise.resolve(),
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
  const note = { readingMs, reducedMotion, onDone };
  // On a shared screen "you" is nobody.
  const alone = (seat: Seat) => seats.length === 1 && seats[0] === seat;
  const stage = (seat: Seat) => ({ ...note, obscured, own: alone(seat) });
  if (event.type === "PurchaseUnaffordable")
    return (
      <PurchaseNote
        event={event}
        state={state}
        own={alone(event.seat)}
        {...note}
      />
    );
  if (event.type === "SentToIsland")
    return <DoublesNotice event={event} state={state} {...stage(event.seat)} />;
  if (event.type === "CardAimed" || event.type === "SaleConfirmed")
    return (
      <ChoiceNotice
        event={event}
        state={state}
        upcoming={context.upcoming}
        seats={seats}
        {...stage(event.seat)}
      />
    );
  if (event.type === "PlayerBankrupt")
    return (
      <BankruptcyNotice
        event={event}
        previous={context.previous ?? state}
        {...stage(event.seat)}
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
  const card = drawn && describeCard(drawn, state, context.upcoming);
  const title = card?.title ?? t("Paiement des impôts", "Tax payment");
  const bad = drawn ? BAD_CHANCE_CARDS.includes(drawn.card) : true;
  const art = <DrawnCard card={drawn?.card ?? "Taxes"} roll={drawn?.roll} />;
  if (!mine && !drawn)
    return (
      <EventNote
        seat={seat}
        tone="bad"
        moment="tax"
        title={<h2 id="chance-title">{title}</h2>}
        art={art}
        readingMs={readingMs}
        reducedMotion={reducedMotion}
        onDone={onDone}
      >
        <p id="chance-description" className="chance-impact">
          {t(
            `${name} verse ${paid} à la banque.`,
            `${name} pays ${paid} to the bank.`,
          )}
        </p>
      </EventNote>
    );
  // The band takes the colour the news has for this screen: a card that does
  // nothing to its players is neither good nor bad.
  const tone =
    !mine && !reach ? "plain" : (reach ? !reach.good : bad) ? "bad" : "good";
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
          {drawn && !mine
            ? describeCardNews(
                drawn,
                state,
                reach !== null && seats.length === 1,
                context.upcoming,
              )
            : (card?.short ?? taxReason(event, state))}
        </ShowFact>
        <ShowContinue readingMs={readingMs} onClick={onDone}>
          {t("Continuer", "Continue")}
        </ShowContinue>
      </Show>
    </ShowDialog>
  );
}
