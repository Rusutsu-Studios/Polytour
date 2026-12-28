import { DECISION_TIMING, getBoard } from "../../../shared/board/index.js";
import {
  animationBudget,
  type GameEvent,
  type PublicState,
} from "../../../shared/engine/index.js";
import { afterReading, isRead } from "../../../shared/protocol/read-events.js";
import type {
  AnimationContext,
  SceneAnimator,
} from "../../director/director.js";
import { isTold, readingTime } from "../../director/moments.js";
import type { Steps } from "../../net/in-step.js";
import { OPENING_MS, TV_BOARD_WAIT_MS } from "../start-order-timing.js";

/**
 * When the dice of the board lie still and their total is written over them:
 * the end of the throw in scene/dice, and the time to read it.
 */
export const DICE_READ_MS = 1_340;

/** How long the television takes to show this event. */
export function paceOf(event: GameEvent, playbackRate: number): number {
  const ms = animationBudget([event]) / playbackRate;
  // The last of three doubles is read first, and its pawn flies afterwards.
  return isRead(event)
    ? readingTime(event, playbackRate) + afterReading(event) / playbackRate
    : ms;
}
/** From when its result may be known, without a television that says so. */
function secretFor(event: GameEvent, playbackRate: number): number {
  switch (event.type) {
    case "DiceRolled":
      return DICE_READ_MS / playbackRate;
    case "GameCreated":
      return (OPENING_MS + DECISION_TIMING.startSpinAnimation) / playbackRate;
    default:
      return 0;
  }
}

/** How much longer a phone waits for a television that says nothing. */
export const SILENCE_MS = 5_000;
/**
 * The wheel only opens over a board, which may still be loading, on a television
 * that hardly moves meanwhile.
 */
export const WHEEL_SILENCE_MS = TV_BOARD_WAIT_MS + SILENCE_MS;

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
 * the television has thrown it. This presenter holds the Director's queue
 * instead. A television in step says when it has shown a throw, the wheel or a
 * card, however slowly it draws; without one, the phone counts the time it takes.
 */
export function createPace(options: {
  /** What the Director holds, once it stands on a state. */
  standing: () => { busy: boolean; history: readonly GameEvent[] };
  revealStarter: () => void;
  /** What the television and the other phones have said. */
  step: Pick<Steps, "getSnapshot" | "subscribe">;
}) {
  let value = STILL;
  const listeners = new Set<() => void>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  /** What plays now: how to end it, and what to do when somebody has news. */
  let playing: { finish: () => void; look: () => void } | undefined;
  let played = 0;
  /**
   * One long silence is enough: a television that went dark does not cost the
   * same wait at every throw. It is trusted again as soon as it speaks.
   */
  let trusted = true;
  let heard = options.step.getSnapshot();
  options.step.subscribe(() => {
    const before = heard;
    heard = options.step.getSnapshot();
    // What this phone skips by itself counts as shown too: that is no word from
    // a dark television.
    if (
      heard.kept !== before.kept ||
      (heard.shown !== before.shown && heard.skipped === before.skipped)
    )
      trusted = true;
    playing?.look();
  });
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
  const clear = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  };
  const stop = () => {
    clear();
    const done = playing;
    playing = undefined;
    done?.finish();
  };
  /**
   * Holds the queue on this event for this long. A `secret` one starts to count
   * once the television has shown it.
   */
  const hold = (
    event: GameEvent,
    context: AnimationContext,
    ms: number,
    secret: boolean,
    over: () => void,
  ): Promise<void> => {
    const { seq, playbackRate } = context;
    const created = event.type === "GameCreated";
    const end = () => {
      over();
      stop();
    };
    // What was read stays on the phone while its pawn leaves.
    if (value.beat?.context !== context) played += 1;
    const beat = { id: played, event, context };
    const startedAt = performance.now();
    return new Promise((resolve) => {
      const secretMs = secretFor(event, playbackRate);
      let revealed = false;
      let due = false;
      const reveal = () => {
        revealed = true;
        update({ beat: { ...beat, revealed: true } });
        if (created) options.revealStarter();
        clear();
        // Dice that do not roll tell their total at once, and still take the
        // time of a throw.
        later(end, Math.max(ms - secretMs, startedAt + ms - performance.now()));
      };
      const look = () => {
        if (seq < heard.shown) {
          if (created) options.revealStarter();
          return end();
        }
        if (!secret) return;
        if (
          !revealed &&
          (heard.shown >= seq || (due && !(heard.kept && trusted)))
        )
          reveal();
        // Whoever read it has read it for the whole table.
        if (isRead(event) && heard.skipped >= seq) end();
      };
      playing = { finish: resolve, look };
      if (!secret) {
        update({ beat: { ...beat, revealed: true } });
        later(end, ms);
        if (context.salary)
          later(
            () => context.salary?.settle(),
            ms * salaryShare(event, context.previous),
          );
        return;
      }
      // A card that is not on the television yet is not announced either.
      if (secretMs) update({ beat: { ...beat, revealed: false } });
      later(
        () => {
          trusted = false;
          look();
        },
        secretMs + (created ? WHEEL_SILENCE_MS : SILENCE_MS),
      );
      const dueNow = () => {
        due = true;
        look();
      };
      if (secretMs) {
        later(dueNow, secretMs);
        look();
      } else dueNow();
    });
  };
  const presenter: SceneAnimator = {
    // As on the board: read why first, then see the pawn leave, and hear it.
    announce(event, context) {
      if (!isRead(event) || !afterReading(event) || context.seq < heard.shown)
        return null;
      stop();
      const ms = readingTime(event, context.playbackRate);
      return hold(event, context, ms, true, () => {});
    },
    animate(event, context) {
      stop();
      const { seq, playbackRate } = context;
      const events = context.salary ? [event, context.salary.event] : [event];
      const tell = () =>
        update({ told: [...value.told, ...events].slice(-TOLD) });
      const flightMs = afterReading(event) / playbackRate;
      const read = isRead(event) && flightMs > 0;
      const ms = read ? flightMs : paceOf(event, playbackRate);
      // The television is already past it: so is this phone.
      if (ms === 0 || seq < heard.shown) {
        if (event.type === "GameCreated") options.revealStarter();
        tell();
        return Promise.resolve();
      }
      return hold(event, context, ms, isTold(event) && !read, tell);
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
