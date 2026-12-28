import { AnimatePresence, MotionConfig, motion } from "motion/react";
import type { CSSProperties } from "react";
import { useEffect, useRef, useState } from "react";
import {
  DECISION_TIMING,
  ECONOMY,
  SEAT_PLACES,
  TABLE_ORDER,
} from "../../shared/board/index.js";
import type { PublicState, Seat } from "../../shared/engine/index.js";
import { director, useDirector } from "../director/director.js";
import { en, useLocale } from "../i18n.js";
import { PLAYER_COLORS, playerStyle } from "./board-display.js";
import { MATCH_BOARD, whenBoardReady } from "./board-ready.js";
import PawnPortrait from "./PawnPortrait.js";
import PlayerAvatar from "./PlayerAvatar.js";
import Show, { Confetti, ShowDialog, ShowTitle } from "./Show.js";
import { useSeatPawns } from "./seat-pawns.js";
import { somethingOpen } from "./skip-key.js";
import { OPENING_MS, TV_BOARD_WAIT_MS } from "./start-order-timing.js";
import { cardPlace } from "./table.js";
import { LEAVE_MS } from "./useLeaving.js";
import "./StartOrderMoment.css";

/** Where each corner of the screen lies on the wheel, from twelve o'clock. */
const CORNER_ANGLES = {
  left: { bottom: 225, top: 315 },
  right: { top: 45, bottom: 135 },
};

/**
 * Everybody at the table gets the same share of the wheel, clockwise like the
 * screen, turned so that each part comes as close as it can to its player's name.
 */
function wheelSectors(seats: readonly Seat[]) {
  const order = TABLE_ORDER.filter((seat) => seats.includes(seat));
  const size = 360 / order.length;
  let x = 0;
  let y = 0;
  order.forEach((seat, index) => {
    const { side, edge } = SEAT_PLACES[seat];
    const turn = ((CORNER_ANGLES[side][edge] - index * size) * Math.PI) / 180;
    x += Math.cos(turn);
    y += Math.sin(turn);
  });
  const start = (Math.atan2(y, x) * 180) / Math.PI - size / 2;
  return order.map((seat, index) => ({
    seat,
    from: start + index * size,
    to: start + (index + 1) * size,
  }));
}

/** The longest the opening waits for the board to load. */
const BOARD_WAIT_MS = 2500;
/** What stays, at least, to read who starts. */
const RESULT_MS = 2000;
/** A shorter spin would only be a flicker: the answer is simply there. */
const SHORTEST_SPIN_MS = 900;
/** A television may never draw smoothly: its board is enough after this. */
const TV_CALM_MS = 1000;
/** A television whose wheel does not even turn gives the match back after this. */
const TV_STUCK_MS = 6000;

type StartMoment = {
  state: PublicState;
  reducedMotion: boolean;
  /** 0 shows the answer at once. */
  spinMs: number;
  /** The pointer has stopped, and everybody may know. */
  onSettled: () => void;
};

/**
 * The server's selected starter, presented once in the ordered event queue. On
 * a computer it keeps to the time the room reserved for it. A television takes
 * the whole wheel from when it can be seen, however long its board took: the
 * phones in front of it wait until it says who starts.
 */
export default function StartOrderMoment({ tv }: { tv: boolean }) {
  const { busy } = useDirector();
  const [moment, setMoment] = useState<StartMoment | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const needsFocus = useRef(false);
  const television = useRef(tv);
  useEffect(() => {
    television.current = tv;
  }, [tv]);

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
        const slow = television.current;
        const { reducedMotion } = context;
        const playbackRate = slow ? 1 : context.playbackRate;
        const totalMs = DECISION_TIMING.startAnimation / playbackRate;
        const startedAt = performance.now();
        return new Promise<void>((done) => {
          resolve = done;
          // Played over a loading scene, it would never be seen.
          const wait = {
            board: MATCH_BOARD,
            limitMs: slow ? TV_BOARD_WAIT_MS : BOARD_WAIT_MS / playbackRate,
            ...(slow && { calmMs: TV_CALM_MS }),
          };
          stopWaiting = whenBoardReady(wait, () => {
            stopWaiting?.();
            // It never opens over what the player opened meanwhile: the bubble
            // on a medallion already tells who starts.
            if (somethingOpen()) return complete();
            // The reserved time ran while the board loaded. A slow computer may have
            // used it all: the answer still stays long enough to be read.
            const leftMs = slow
              ? totalMs
              : totalMs - (performance.now() - startedAt);
            const leaveMs = reducedMotion ? 0 : LEAVE_MS;
            const closeIn = (ms: number) => {
              clearTimeout(timer);
              timer = setTimeout(() => {
                setMoment(null);
                timer = setTimeout(complete, leaveMs);
              }, ms);
            };
            const readMs = RESULT_MS / playbackRate;
            closeIn(
              slow ? totalMs + TV_STUCK_MS : Math.max(leftMs - leaveMs, readMs),
            );
            const spinMs = Math.min(
              DECISION_TIMING.startSpinAnimation / playbackRate,
              leftMs - OPENING_MS - RESULT_MS,
            );
            setMoment({
              state: event.state,
              reducedMotion,
              // The draw is the point: the wheel turns on the slowest computer too.
              spinMs: spinMs < SHORTEST_SPIN_MS ? 0 : spinMs,
              onSettled() {
                director.revealStarter();
                context.reveal();
                // Read from when it is there: a slow television is late.
                if (slow && resolve === done) closeIn(readMs);
              },
            });
          });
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
      {moment && <StartOrder key="start-order" moment={moment} />}
    </AnimatePresence>
  );
}

function StartOrder({
  moment: { state, reducedMotion, spinMs, onSettled },
}: {
  moment: StartMoment;
}) {
  const { t } = useLocale();
  const pawns = useSeatPawns();
  const [settled, setSettled] = useState(spinMs === 0);
  useEffect(() => {
    if (settled) onSettled();
  }, [settled, onSettled]);
  const starterName =
    state.players.find((player) => player.seat === state.activeSeat)?.name ??
    t("Le premier joueur", "The first player");
  const seats = state.players.map((player) => player.seat);
  const crowded = seats.length > ECONOMY.standardPlayers;
  const sectors = wheelSectors(seats);
  const first = sectors.find((sector) => sector.seat === state.activeSeat);
  const angle = first ? (first.from + first.to) / 2 : 0;
  const order = state.startingTurnOrder
    .map((seat) => state.players.find((player) => player.seat === seat))
    .filter((player) => player !== undefined);
  const colors = sectors.map(
    ({ seat, from, to }) =>
      `${PLAYER_COLORS[seat]} ${from - sectors[0].from}deg ${to - sectors[0].from}deg`,
  );

  return (
    <ShowDialog
      className="start-order-dialog"
      // The server waits for the whole wheel, so closing it early on one screen
      // would leave that player waiting.
      onDone={null}
      data-starter={state.activeSeat}
      data-revealed={settled}
      data-reduced-motion={reducedMotion}
      aria-labelledby="start-order-title"
    >
      <Show
        tone="plain"
        reducedMotion={reducedMotion}
        art={
          <div className="start-order-stage" data-crowded={crowded}>
            <div className="start-order-wheel" aria-hidden="true">
              <i
                className="start-order-sectors"
                style={{
                  background: `conic-gradient(from ${sectors[0].from}deg, ${colors.join(", ")})`,
                }}
              >
                {sectors.map(({ seat, from }) => (
                  <i key={seat} style={{ rotate: `${from}deg` }} />
                ))}
              </i>
              {sectors.map(({ seat, from, to }) => {
                const middle = (((from + to) / 2) * Math.PI) / 180;
                return (
                  <span
                    key={seat}
                    className="start-order-face"
                    data-seat={seat}
                    data-out={settled && seat !== state.activeSeat}
                    style={
                      {
                        ...playerStyle(seat),
                        "--x": Math.sin(middle).toFixed(3),
                        "--y": (-Math.cos(middle)).toFixed(3),
                      } as CSSProperties
                    }
                  >
                    <PawnPortrait
                      pawn={pawns[seat]}
                      seat={seat}
                      mood={
                        settled && seat === state.activeSeat ? "joy" : "calm"
                      }
                    />
                  </span>
                );
              })}
              <MotionConfig reducedMotion="never">
                <motion.div
                  className="start-order-pointer"
                  initial={{ rotate: settled ? angle : 135 }}
                  animate={{ rotate: spinMs ? 1440 + angle : angle }}
                  transition={{
                    delay: spinMs ? OPENING_MS / 1000 : 0,
                    duration: spinMs / 1000,
                    // Moves visibly until the end, so the name appears as it stops.
                    ease: [0.33, 1, 0.68, 1],
                  }}
                  onAnimationComplete={() => setSettled(true)}
                >
                  <svg
                    viewBox="0 0 60 130"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M30 4 56 44H41v82H19V44H4z" />
                  </svg>
                </motion.div>
              </MotionConfig>
              <span className="start-order-hub" />
              {settled && !reducedMotion && <Confetti />}
            </div>
            {sectors.map(({ seat }) => {
              const player = state.players.find((entry) => entry.seat === seat);
              if (!player) return null;
              const place = cardPlace(seat, seats);
              return (
                <div
                  key={seat}
                  className="start-order-player"
                  data-seat={seat}
                  data-side={place.side}
                  data-edge={place.edge}
                  data-first={settled && seat === state.activeSeat}
                  style={
                    {
                      ...playerStyle(seat),
                      "--corner-rank": place.rank,
                    } as CSSProperties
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
                {t(`${starterName} commence !`, en`${starterName} starts!`)}
              </ShowTitle>
            )}
          </div>
        </div>
        <ol
          className="start-order-sequence"
          aria-label={t("Ordre de jeu", "Turn order")}
          data-revealed={settled}
          data-crowded={crowded}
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
      </Show>
    </ShowDialog>
  );
}
