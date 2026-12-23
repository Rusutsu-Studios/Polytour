import { AnimatePresence, motion } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import { DECISION_TIMING } from "../../shared/board/index.js";
import type { PublicState } from "../../shared/engine/index.js";
import { director, useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import { PLAYER_COLORS } from "./board-display.js";
import { whenBoardReady } from "./board-ready.js";
import PawnPortrait from "./PawnPortrait.js";
import PlayerAvatar from "./PlayerAvatar.js";
import Show, { Confetti, ShowDialog, ShowTitle } from "./Show.js";
import { onSkipKey, somethingOpen } from "./skip-key.js";
import { LEAVE_MS } from "./useLeaving.js";
import "./StartOrderMoment.css";

const CORNERS = [3, 0, 1, 2] as const;
// CSS rotation starts at twelve o'clock; each arrow lands in a HUD quadrant.
const POINTER_ANGLES = [225, 315, 45, 135] as const;

/** The longest the opening waits for the board to load. */
const BOARD_WAIT_MS = 2500;
/** The band opens first, then the pointer starts. */
const OPENING_MS = 240;
/** What stays, at least, to read who starts. */
const RESULT_MS = 1800;
/** A shorter spin would only be a flicker: the answer is simply there. */
const SHORTEST_SPIN_MS = 900;

type StartMoment = {
  state: PublicState;
  reducedMotion: boolean;
  /** 0 shows the answer at once. */
  spinMs: number;
};

/** The server's selected starter, presented once in the ordered event queue. */
export default function StartOrderMoment() {
  const { busy } = useDirector();
  const [moment, setMoment] = useState<StartMoment | null>(null);
  const finish = useRef<() => void>(() => {});
  const previousFocus = useRef<HTMLElement | null>(null);
  const needsFocus = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let resolve: (() => void) | undefined;
    let stopWaiting: (() => void) | undefined;
    const complete = () => {
      clearTimeout(timer);
      timer = undefined;
      stopWaiting?.();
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
        const { reducedMotion, playbackRate } = context;
        const totalMs = DECISION_TIMING.startAnimation / playbackRate;
        const startedAt = performance.now();
        return new Promise<void>((done) => {
          resolve = done;
          // The reserved time runs from here, whatever the board needs of it.
          const leaveMs = reducedMotion ? 0 : LEAVE_MS;
          timer = setTimeout(() => {
            stopWaiting?.();
            setMoment(null);
            timer = setTimeout(complete, leaveMs);
          }, totalMs - leaveMs);
          const stopLooking = whenBoardReady(
            BOARD_WAIT_MS / playbackRate,
            () => {
              stopWaiting?.();
              // It never opens over what the player opened meanwhile: the bubble
              // on a medallion already tells who starts.
              if (somethingOpen()) return complete();
              const leftMs = totalMs - (performance.now() - startedAt);
              const spinMs = Math.min(
                DECISION_TIMING.startSpinAnimation / playbackRate,
                leftMs - OPENING_MS - RESULT_MS,
              );
              setMoment({
                state: event.state,
                reducedMotion,
                spinMs: reducedMotion || spinMs < SHORTEST_SPIN_MS ? 0 : spinMs,
              });
            },
          );
          // Skipped before it opened, it does not open under the next key.
          const stopListening = onSkipKey(complete);
          stopWaiting = () => {
            stopLooking();
            stopListening();
          };
        });
      },
      cancel: complete,
      snap: complete,
    });
  }, []);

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

  return (
    <AnimatePresence>
      {moment && (
        <StartOrder
          key="start-order"
          moment={moment}
          onDone={() => finish.current()}
        />
      )}
    </AnimatePresence>
  );
}

function StartOrder({
  moment: { state, reducedMotion, spinMs },
  onDone,
}: {
  moment: StartMoment;
  onDone: () => void;
}) {
  const { t } = useLocale();
  const [settled, setSettled] = useState(spinMs === 0);
  const starterName =
    state.players.find((player) => player.seat === state.activeSeat)?.name ??
    t("Le premier joueur", "The first player");
  const angle = POINTER_ANGLES[state.activeSeat];
  const order = state.startingTurnOrder
    .map((seat) => state.players.find((player) => player.seat === seat))
    .filter((player) => player !== undefined);
  // Clockwise from twelve o'clock, like the corners of the board.
  const sectors = [2, 3, 0, 1].map(
    (seat, index) =>
      `${state.players.some((player) => player.seat === seat) ? PLAYER_COLORS[seat] : "#b9b0d6"} ${index * 90}deg ${(index + 1) * 90}deg`,
  );

  return (
    <ShowDialog
      className="start-order-dialog"
      onDone={onDone}
      data-starter={state.activeSeat}
      data-revealed={settled}
      data-reduced-motion={reducedMotion}
      aria-labelledby="start-order-title"
    >
      <Show
        tone="plain"
        reducedMotion={reducedMotion}
        art={
          <div className="start-order-stage">
            <div className="start-order-wheel" aria-hidden="true">
              <i
                className="start-order-sectors"
                style={{ background: `conic-gradient(${sectors.join(", ")})` }}
              />
              {state.players.map((player) => (
                <span
                  key={player.seat}
                  className="start-order-face"
                  data-seat={player.seat}
                  data-out={settled && player.seat !== state.activeSeat}
                  style={
                    {
                      "--player-color": PLAYER_COLORS[player.seat],
                    } as CSSProperties
                  }
                >
                  <PawnPortrait
                    seat={player.seat}
                    mood={
                      settled && player.seat === state.activeSeat
                        ? "joy"
                        : "calm"
                    }
                  />
                </span>
              ))}
              <motion.div
                className="start-order-pointer"
                initial={{ rotate: settled ? angle : 135 }}
                animate={{ rotate: spinMs ? 1440 + angle : angle }}
                transition={{
                  delay: spinMs ? OPENING_MS / 1000 : 0,
                  duration: spinMs / 1000,
                  ease: [0.16, 1, 0.3, 1],
                }}
                onAnimationComplete={() => setSettled(true)}
              >
                <svg viewBox="0 0 60 130" aria-hidden="true" focusable="false">
                  <path d="M30 4 56 44H41v82H19V44H4z" />
                </svg>
              </motion.div>
              <span className="start-order-hub" />
              {settled && !reducedMotion && <Confetti />}
            </div>
            {CORNERS.map((seat) => {
              const player = state.players.find((entry) => entry.seat === seat);
              if (!player) return null;
              return (
                <div
                  key={seat}
                  className="start-order-player"
                  data-seat={seat}
                  data-first={settled && seat === state.activeSeat}
                  style={
                    { "--starter-color": PLAYER_COLORS[seat] } as CSSProperties
                  }
                >
                  <span className="start-order-number" aria-hidden="true">
                    {settled ? state.startingTurnOrder.indexOf(seat) + 1 : null}
                  </span>
                  <strong
                    title={player.name}
                    style={{ "--letters": player.name.length } as CSSProperties}
                  >
                    {player.name}
                  </strong>
                </div>
              );
            })}
          </div>
        }
      >
        {/* The answer is stamped over the question. */}
        <div className="start-order-headline">
          {!settled && (
            <ShowTitle id="start-order-title" reducedMotion={reducedMotion}>
              {t("Qui commence ?", "Who starts?")}
            </ShowTitle>
          )}
          <div className="start-order-result" role="status" aria-live="polite">
            {settled && (
              <ShowTitle
                id="start-order-title"
                size={starterName.length > 12 ? "sentence" : "large"}
                delay={spinMs ? 0 : undefined}
                reducedMotion={reducedMotion}
              >
                {t(`${starterName} commence !`, `${starterName} starts!`)}
              </ShowTitle>
            )}
          </div>
        </div>
        <ol
          className="start-order-sequence"
          aria-label={t("Ordre de jeu", "Turn order")}
          data-revealed={settled}
        >
          {order.map((player, index) => (
            <li key={player.seat} data-seat={player.seat} title={player.name}>
              <PlayerAvatar
                seat={player.seat}
                mood={index === 0 ? "joy" : "calm"}
              />
              <span>{player.name}</span>
            </li>
          ))}
        </ol>
        <button
          type="button"
          className="button primary show-continue"
          onClick={onDone}
        >
          {t("Commencer", "Start playing")}
        </button>
      </Show>
    </ShowDialog>
  );
}
