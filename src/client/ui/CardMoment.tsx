import { motion } from "motion/react";
import type { CSSProperties } from "react";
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
import { money, PLAYER_COLORS } from "./board-display.js";
import CardArt, { preloadCardArt } from "./CardArt.js";
import { preloadBuildings } from "./CityIllustration.js";
import { type CardDraw, describeCard } from "./chance-display.js";
import Icon from "./Icon.js";
import PurchaseNotice, { BankruptcyNotice, DoublesNotice } from "./Notice.js";
import "./CardMoment.css";

type TaxPayment = Extract<GameEvent, { type: "MoneyTransferred" }>;
type Unaffordable = Extract<GameEvent, { type: "PurchaseUnaffordable" }>;
type Bankruptcy = Extract<GameEvent, { type: "PlayerBankrupt" }>;
type IslandTrip = Extract<GameEvent, { type: "SentToIsland" }>;
type MomentEvent =
  | CardDraw
  | TaxPayment
  | Unaffordable
  | Bankruptcy
  | IslandTrip;
type Moment = {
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
    case "PlayerBankrupt":
      return DECISION_TIMING.bankruptcyAnimation;
    case "SentToIsland":
      return DECISION_TIMING.tripleDoubleAnimation;
    case "MoneyTransferred":
      return DECISION_TIMING.taxAnimation;
  }
}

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
  // Once the board has had the network for itself.
  useEffect(() => {
    const timer = setTimeout(() => {
      preloadCardArt();
      preloadBuildings();
    }, 3000);
    return () => clearTimeout(timer);
  }, []);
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
    const show = (event: MomentEvent, context: AnimationContext) => {
      complete();
      restoreFocus.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      needsFocus.current = false;
      const readingMs = readingTime(event, context.playbackRate);
      return new Promise<void>((done) => {
        resolve = done;
        setMoment({ event, context, readingMs });
        timer = setTimeout(complete, readingMs);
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
  if (event.type === "PlayerBankrupt")
    return createPortal(
      <BankruptcyNotice
        ref={dialog}
        event={event}
        previous={context.previous ?? context.next}
        own={event.seat === ownSeat}
        readingMs={readingMs}
        reducedMotion={reducedMotion}
        onDone={() => finish.current()}
      />,
      document.body,
    );
  if (event.type === "SentToIsland")
    return createPortal(
      <DoublesNotice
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
  const player = context.next.players.find((entry) => entry.seat === seat);
  return createPortal(
    <dialog
      ref={dialog}
      className="chance-dialog"
      data-moment={tax ? "tax" : "card"}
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
      <motion.article
        className="chance-card"
        data-bad={
          tax ||
          (event.type === "CardDrawn" && BAD_CHANCE_CARDS.includes(event.card))
        }
        style={{ "--chance-player": PLAYER_COLORS[seat] } as CSSProperties}
        initial={
          reducedMotion ? false : { opacity: 0, scale: 0.9, rotate: -3, y: 24 }
        }
        animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }}
      >
        <header>
          <span className="chance-seal" aria-hidden="true">
            {tax ? <Icon name="bank" size={24} /> : "?"}
          </span>
          <span>
            {tax ? t("Impôts", "Taxes") : t("Carte Surprise", "Chance card")} ·{" "}
            <strong>{player?.name ?? t("Joueur", "Player")}</strong>
          </span>
        </header>
        <div className="chance-copy">
          <h2 id="chance-title">{card.title}</h2>
          <CardArt
            className="chance-art"
            {...(event.type === "CardDrawn"
              ? { card: event.card, roll: event.roll }
              : { card: "Taxes" })}
          />
          <p id="chance-description" className="chance-impact">
            {card.short}
          </p>
          <button
            type="button"
            className="button blue chance-continue"
            onClick={() => finish.current()}
          >
            {t("Continuer", "Continue")} <span aria-hidden="true">↗</span>
          </button>
        </div>
        <div className="chance-reading" aria-hidden="true">
          <motion.i
            key={
              event.type === "CardDrawn"
                ? `${event.seat}-${event.card}`
                : `tax-${seat}-${event.amount}`
            }
            initial={{ scaleX: 1 }}
            animate={{ scaleX: 0 }}
            transition={{ duration: readingMs / 1000, ease: "linear" }}
          />
        </div>
      </motion.article>
    </dialog>,
    document.body,
  );
}
