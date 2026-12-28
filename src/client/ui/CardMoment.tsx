import { AnimatePresence } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ECONOMY, ruleEconomy } from "../../shared/board/index.js";
import {
  BAD_CHANCE_CARDS,
  economyRule,
  type PublicState,
  type Seat,
} from "../../shared/engine/index.js";
import { isRead, type ReadEvent } from "../../shared/protocol/read-events.js";
import {
  type AnimationContext,
  director,
  useDirector,
} from "../director/director.js";
import { readingTime, SEEN_MS } from "../director/moments.js";
import { en, translate, useLocale } from "../i18n.js";
import { inStep } from "../net/in-step.js";
import { money } from "./board-display.js";
import ChoiceNotice from "./ChoiceNotice.js";
import { cardReach, describeCardNews } from "./card-news.js";
import { describeCard } from "./chance-display.js";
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
import { onRemoteSkip } from "./skip-key.js";
import { LEAVE_MS } from "./useLeaving.js";
import "./PriceLabel.css";

type Moment = {
  /** Two moments in a row are two pieces, even for the same card. */
  id: number;
  event: ReadEvent;
  context: AnimationContext;
  readingMs: number;
};

/**
 * One bounded reading moment in the Director queue, before what it announces.
 * Whatever changes the match takes the stage for the whole table: a card, what
 * its player chose, a sale for a debt, three doubles, a bankruptcy. A purchase
 * out of reach and somebody else's tax are a note beside their medallion.
 *
 * A computer closes it for itself. A television is read by everybody: whoever
 * passes on, on a phone or with the remote, does so for all of them at once.
 */
export default function CardMoment({
  tv = false,
  obscured = false,
  seats,
}: {
  tv?: boolean;
  obscured?: boolean;
  /** The seats played on this screen; none for a spectator. */
  seats: readonly Seat[];
}) {
  const [moment, setMoment] = useState<Moment | null>(null);
  const finish = useRef<() => void>(() => {});
  const restoreFocus = useRef<HTMLElement | null>(null);
  const needsFocus = useRef(false);
  const { reducedMotion, busy } = useDirector();
  const television = useRef(tv);
  useEffect(() => {
    television.current = tv;
  }, [tv]);
  const shown = useRef<(moment: Moment) => void>(() => {});
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let early: ReturnType<typeof setTimeout> | undefined;
    let resolve: (() => void) | undefined;
    let played = 0;
    /** What is on screen, and since when. */
    let open: { seq: number; since: number } | null = null;
    const complete = () => {
      clearTimeout(timer);
      clearTimeout(early);
      timer = undefined;
      open = null;
      if (resolve)
        needsFocus.current =
          document.activeElement === document.body ||
          document.activeElement?.closest(".show-dialog, .event-note") != null;
      setMoment(null);
      const done = resolve;
      resolve = undefined;
      done?.();
    };
    // Skipped before it was seen here, on the slower of two televisions: it
    // still shows for a moment.
    const look = () => {
      clearTimeout(early);
      if (!television.current || !open) return;
      if (inStep.getSnapshot().skipped < open.seq) return;
      const left = open.since + SEEN_MS - performance.now();
      if (left > 0) early = setTimeout(complete, left);
      else complete();
    };
    shown.current = ({ id, context }) => {
      if (id !== played || !resolve) return;
      open = { seq: context.seq, since: performance.now() };
      context.reveal();
      look();
    };
    finish.current = () => {
      if (!television.current) return complete();
      // The second press of a hurry never passes on what just appeared.
      if (open && performance.now() - open.since >= SEEN_MS)
        inStep.tell({ type: "skip", seq: open.seq });
    };
    const unfollow = inStep.subscribe(look);
    const show = (event: ReadEvent, context: AnimationContext) => {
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
    const unregister = director.registerPresenter({
      // Read why first, then watch the pawn leave.
      announce: (event, context) =>
        event.type === "SentToIsland" && isRead(event)
          ? show(event, context)
          : null,
      animate: (event, context) =>
        event.type !== "SentToIsland" && isRead(event)
          ? show(event, context)
          : Promise.resolve(),
      cancel: complete,
      snap: complete,
    });
    return () => {
      unfollow();
      unregister();
    };
  }, []);
  const reading = moment !== null;
  useEffect(() => {
    if (tv && reading && !obscured) return onRemoteSkip(() => finish.current());
  }, [tv, reading, obscured]);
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
            onShown={shown.current}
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
        en`${ECONOMY.taxPercent}% of the money invested.`,
      );
}

function MomentPiece({
  moment,
  obscured,
  seats,
  reducedMotion,
  onShown,
  onDone,
}: {
  moment: Moment;
  obscured: boolean;
  seats: readonly Seat[];
  reducedMotion: boolean;
  onShown: (moment: Moment) => void;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const { event, context, readingMs } = moment;
  useEffect(() => onShown(moment), [onShown, moment]);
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
            en`${name} pays ${paid} to the bank.`,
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
