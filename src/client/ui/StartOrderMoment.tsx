import { motion } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DECISION_TIMING } from "../../shared/board/index.js";
import type { PublicState, Seat } from "../../shared/engine/index.js";
import { director, useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "./board-display.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { EXIT_MS, fadeMoment, useSheetMotion } from "./sheet-motion.js";
import "./MomentCard.css";
import "./StartOrderMoment.css";

/** Players stand on both sides of the compass, clockwise from the lower left. */
function banks(seats: readonly Seat[]) {
  const half = Math.ceil(seats.length / 2);
  return {
    left: seats.slice(0, half).reverse(),
    right: seats.slice(half),
  };
}

/** Where the needle stops, in degrees from twelve o'clock. */
function bearing(seats: readonly Seat[], seat: Seat) {
  const { left, right } = banks(seats);
  const bank = left.includes(seat) ? left : right;
  const down =
    ((bank.indexOf(seat) + 0.5) / bank.length - 0.5) * STAGE.height -
    STAGE.name;
  const across = bank === left ? -STAGE.reach : STAGE.reach;
  return (Math.atan2(across, -down) * 180) / Math.PI;
}
/** The stage: its height, centre to portrait, and the lift a name gives it. */
const STAGE = { height: 300, reach: 206, name: 14 };

function Compass() {
  const point = (length: number, width: number) => `M0 ${-length}V0H${-width}Z`;
  return (
    <svg
      className="compass"
      viewBox="-120 -120 240 240"
      aria-hidden="true"
      focusable="false"
    >
      <circle cy="5" r="112" fill="rgb(21 25 30 / 12%)" />
      <circle r="112" fill="#dba535" />
      <circle r="108" fill="#f3c04f" />
      <circle r="97" fill="#fff" stroke="#dba535" strokeWidth="3" />
      {Array.from({ length: 36 }, (_, tick) => (
        <path
          // biome-ignore lint/suspicious/noArrayIndexKey: the ticks of a dial.
          key={tick}
          d={tick % 9 ? "M0-90v6" : "M0-90v11"}
          stroke={tick % 9 ? "#a9b6bd" : "#15191e"}
          strokeWidth={tick % 9 ? 1.6 : 3}
          transform={`rotate(${tick * 10})`}
        />
      ))}
      {[45, 135, 225, 315, 0, 90, 180, 270].map((turn) => (
        <g key={turn} transform={`rotate(${turn})`}>
          <path
            d={point(turn % 90 ? 46 : 72, turn % 90 ? 11 : 15)}
            fill="#c4dde5"
          />
          <path
            d={point(turn % 90 ? 46 : 72, turn % 90 ? 11 : 15)}
            fill="#93bccb"
            transform="scale(-1 1)"
          />
        </g>
      ))}
    </svg>
  );
}

/** The needle is still turning, or it has stopped on the starter. */
export type StartPhase = "drawing" | "shown" | null;

type StartMoment = {
  state: PublicState;
  reducedMotion: boolean;
  spinDuration: number;
};

/** The server's selected starter, presented once in the ordered event queue. */
export default function StartOrderMoment({
  onPhase,
}: {
  /** The match behind keeps the starter's name to itself until then. */
  onPhase: (phase: StartPhase) => void;
}) {
  const { t } = useLocale();
  const { busy } = useDirector();
  const [moment, setMoment] = useState<StartMoment | null>(null);
  const [settled, setSettled] = useState(false);
  const finish = useRef<() => void>(() => {});
  const dialog = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const needsFocus = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fade: ReturnType<typeof setTimeout> | undefined;
    let resolve: (() => void) | undefined;
    const complete = () => {
      clearTimeout(timer);
      clearTimeout(fade);
      timer = undefined;
      if (resolve) needsFocus.current = true;
      setMoment(null);
      // In the same update: the roll button must exist when it takes the focus.
      onPhase(null);
      const done = resolve;
      resolve = undefined;
      done?.();
    };
    finish.current = complete;
    return director.registerPresenter({
      animate(event, context) {
        if (
          event.type !== "GameCreated" ||
          event.state.config.turnOrderRule !== "clockwise"
        )
          return Promise.resolve();
        complete();
        previousFocus.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        needsFocus.current = false;
        setSettled(context.reducedMotion);
        onPhase(context.reducedMotion ? "shown" : "drawing");
        return new Promise<void>((done) => {
          resolve = done;
          const duration =
            DECISION_TIMING.startAnimation / context.playbackRate;
          setMoment({
            state: event.state,
            reducedMotion: context.reducedMotion,
            spinDuration:
              DECISION_TIMING.startSpinAnimation / context.playbackRate,
          });
          timer = setTimeout(complete, duration);
          fade = setTimeout(
            () => fadeMoment(dialog.current),
            duration - EXIT_MS,
          );
        });
      },
      cancel: complete,
      snap: complete,
    });
  }, [onPhase]);

  useSheetMotion(dialog, "centre", { scrim: true, shown: moment !== null });
  useLayoutEffect(() => {
    if (!moment || !dialog.current) return;
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, [moment]);

  useEffect(() => {
    if (moment || busy || !needsFocus.current) return;
    needsFocus.current = false;
    const previous = previousFocus.current;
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
  }, [moment, busy]);

  if (!moment) return null;
  const { state, reducedMotion, spinDuration } = moment;
  const starter = state.players.find(
    (player) => player.seat === state.activeSeat,
  );
  const seats = state.players.map((player) => player.seat);
  const angle = bearing(seats, state.activeSeat);
  const order = state.startingTurnOrder
    .map((seat) => state.players.find((player) => player.seat === seat))
    .filter((player) => player !== undefined);
  const bank = (side: readonly Seat[]) => (
    <div className="start-order-bank">
      {side.map((seat) => {
        const name = state.players.find((player) => player.seat === seat)?.name;
        return (
          <div
            key={seat}
            className="start-order-player"
            data-seat={seat}
            data-first={settled && seat === state.activeSeat}
            style={{ "--starter-color": PLAYER_COLORS[seat] } as CSSProperties}
          >
            <span className="start-order-portrait">
              <PlayerAvatar seat={seat} />
              <span className="start-order-number" aria-hidden="true">
                {settled ? state.startingTurnOrder.indexOf(seat) + 1 : null}
              </span>
            </span>
            <strong title={name}>{name}</strong>
          </div>
        );
      })}
    </div>
  );
  const { left, right } = banks(seats);

  return createPortal(
    <dialog
      ref={dialog}
      className="moment-dialog start-order-dialog"
      data-starter={state.activeSeat}
      data-revealed={settled}
      data-reduced-motion={reducedMotion}
      aria-labelledby="start-order-title"
      style={
        {
          "--starter-color": PLAYER_COLORS[state.activeSeat],
        } as CSSProperties
      }
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
      onCancel={(event) => {
        event.preventDefault();
        finish.current();
      }}
    >
      <motion.article
        className="moment-card start-order-moment"
        initial={reducedMotion ? false : { opacity: 0, y: 28, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{
          duration: 0.32,
          ease: [0.2, 0.75, 0.2, 1],
          opacity: { duration: 0.12 },
        }}
      >
        <div className="start-order-stage water">
          {bank(left)}
          <div className="start-order-compass">
            <Compass />
            <motion.svg
              className="compass compass-needle"
              viewBox="-120 -120 240 240"
              aria-hidden="true"
              focusable="false"
              initial={{ rotate: reducedMotion ? angle : 135 }}
              animate={{ rotate: reducedMotion ? angle : 1440 + angle }}
              transition={{
                duration: reducedMotion ? 0 : spinDuration / 1000,
                ease: [0.16, 1, 0.3, 1],
              }}
              onAnimationComplete={() => {
                setSettled(true);
                onPhase("shown");
              }}
            >
              <path d="M0 86-13 0h26Z" fill="#7f8b93" />
              <path d="M0 86V0h13Z" fill="#69757d" />
              <path className="needle-head" d="M0-86-13 0h26Z" />
              <path d="M0-86V0h13Z" fill="rgb(0 0 0 / 18%)" />
              <circle r="9" fill="#fff" stroke="#15191e" strokeWidth="4" />
            </motion.svg>
          </div>
          {bank(right)}
        </div>
        <div className="moment-copy">
          <h2 id="start-order-title">{t("Qui commence ?", "Who starts?")}</h2>
          <p className="start-order-result" role="status" aria-live="polite">
            {settled
              ? t(
                  `${starter?.name ?? "Le premier joueur"} commence\u00a0!`,
                  `${starter?.name ?? "The first player"} starts!`,
                )
              : ""}
          </p>
        </div>
        <footer>
          <ol
            className="start-order-sequence"
            aria-label={t("Ordre de jeu", "Turn order")}
            data-revealed={settled}
          >
            {order.map((player, index) => (
              <li key={player.seat} data-seat={player.seat} title={player.name}>
                <span
                  className="start-order-number"
                  style={
                    {
                      "--starter-color": PLAYER_COLORS[player.seat],
                    } as CSSProperties
                  }
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <span>{player.name}</span>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="button primary start-order-continue"
            onClick={() => finish.current()}
          >
            {t("Commencer", "Start playing")}
          </button>
        </footer>
      </motion.article>
    </dialog>,
    document.body,
  );
}
