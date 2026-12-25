import { DECISION_TIMING, getBoard } from "../../../shared/board/index.js";
import {
  animationBudget,
  type GameEvent,
  type PublicState,
} from "../../../shared/engine/index.js";
import type {
  AnimationContext,
  SceneAnimator,
} from "../../director/director.js";
import { OPENING_MS } from "../start-order-timing.js";

/**
 * When the dice of the board lie still and their total is written over them:
 * the end of the throw in scene/dice, and the time to read it.
 */
export const DICE_READ_MS = 1_340;

/** How long the television takes to show this event. */
export function paceOf(event: GameEvent, playbackRate: number): number {
  return animationBudget([event]) / playbackRate;
}

/** Where a walking pawn passes Start and is paid, as a share of its walk. */
export function salaryShare(
  event: GameEvent,
  previous: PublicState | null,
): number {
  if (event.type !== "PlayerMoved" || !event.steps || event.steps < 0) return 1;
  const from = previous?.players.find(
    (player) => player.seat === event.seat,
  )?.position;
  return previous && from !== undefined
    ? Math.min(1, (getBoard(previous.config).length - from) / event.steps)
    : 1;
}

/** What the television shows now, as far as the phone may tell it. */
export type Beat = {
  readonly id: number;
  readonly event: GameEvent;
  readonly context: AnimationContext;
  /** The dice have stopped, or the wheel: the result is no secret any more. */
  readonly revealed: boolean;
};
export type Pace = {
  /** Stays until the next one: the Director says when the view stands still. */
  readonly beat: Beat | null;
  /** What has been shown from its beginning to its end, latest last. */
  readonly told: readonly GameEvent[];
};

/** As many as a phone lists: the whole log stays on the board. */
const TOLD = 60;
const STILL: Pace = { beat: null, told: [] };

/**
 * A phone has no board to animate, and would answer to the end of a throw before
 * its dice leave the hand on the television. This takes the time of each event
 * instead, and says when its result may be known.
 */
export function createPace(options: {
  /** What the Director holds, once it stands on a state. */
  standing: () => { busy: boolean; history: readonly GameEvent[] };
  revealStarter: () => void;
}) {
  let value = STILL;
  const listeners = new Set<() => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let finish: (() => void) | undefined;
  let played = 0;
  const update = (patch: Partial<Pace>) => {
    value = { ...value, ...patch };
    for (const listener of listeners) listener();
  };
  const later = (run: () => void, ms: number) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };
  const stop = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    const done = finish;
    finish = undefined;
    done?.();
  };
  const presenter: SceneAnimator = {
    animate(event, context) {
      stop();
      const events = context.salary ? [event, context.salary.event] : [event];
      const tell = () =>
        update({ told: [...value.told, ...events].slice(-TOLD) });
      const ms = paceOf(event, context.playbackRate);
      if (ms === 0) {
        tell();
        return Promise.resolve();
      }
      const secret =
        event.type === "DiceRolled" || event.type === "GameCreated";
      played += 1;
      update({ beat: { id: played, event, context, revealed: !secret } });
      if (secret)
        later(
          () => {
            if (value.beat) update({ beat: { ...value.beat, revealed: true } });
            if (event.type === "GameCreated") options.revealStarter();
          },
          (event.type === "GameCreated"
            ? OPENING_MS + DECISION_TIMING.startSpinAnimation
            : DICE_READ_MS) / context.playbackRate,
        );
      if (context.salary)
        later(
          () => context.salary?.settle(),
          ms * salaryShare(event, context.previous),
        );
      return new Promise((resolve) => {
        finish = resolve;
        later(() => {
          tell();
          stop();
        }, ms);
      });
    },
    cancel: stop,
    snap() {
      // A pause puts what was playing back in the queue: it is still a secret.
      const { busy, history } = options.standing();
      update(
        busy ? { beat: null } : { beat: null, told: history.slice(-TOLD) },
      );
    },
  };
  return {
    presenter,
    getSnapshot: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
