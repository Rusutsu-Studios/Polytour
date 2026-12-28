import { useSyncExternalStore } from "react";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import { applyEvent } from "../../shared/engine/index.js";
import { getReducedMotion, subscribeReducedMotion } from "../settings/store.js";

type SalaryPaid = Extract<GameEvent, { type: "SalaryPaid" }>;
export type AnimationContext = {
  /** The number of this event in its match. */
  seq: number;
  /**
   * Whoever shows the event says when its result is on screen: the dice lie
   * still, the wheel has stopped, the card is there. The end of the event says
   * so otherwise.
   */
  reveal: () => void;
  previous: PublicState | null;
  next: PublicState;
  /** Events already received that will play after this one. */
  upcoming: readonly GameEvent[];
  /**
   * The salary a move earns by crossing Start. The scene credits it with
   * `settle` when the pawn passes Start instead of after the walk.
   */
  salary?: { event: SalaryPaid; settle: () => boolean };
  playbackRate: number;
  /**
   * Nothing moves: the pieces go from picture to picture, in the time others see
   * them move.
   */
  reducedMotion: boolean;
};
export type SceneAnimator = {
  /** A moment everyone reads before the event itself plays; null for most. */
  announce?: (
    event: GameEvent,
    context: AnimationContext,
  ) => Promise<void> | null;
  animate: (event: GameEvent, context: AnimationContext) => Promise<void>;
  snap: (state: PublicState | null) => void;
  cancel: () => void;
};
type DirectorState = {
  serverState: PublicState | null;
  viewState: PublicState | null;
  busy: boolean;
  /** The opening wheel still turns: nothing else may tell who plays first. */
  starterHidden: boolean;
  reducedMotion: boolean;
  history: readonly GameEvent[];
};

/** Server batches the view may trail before it plays faster to catch up. */
const CATCH_UP_BATCHES = 2;
const CATCH_UP_PLAYBACK_RATE = 2.5;
/** Beyond this backlog, snap to the server state instead of replaying it. */
const RECOVERY_BACKLOG = 40;
/**
 * Nothing plays for these. Waiting for them gave the page a chance to draw the
 * whole match for a view that the next event replaced before anybody saw it, so
 * what they change shows with what follows. An event that gains an animation
 * leaves this list, or nobody waits for it.
 */
export const SILENT_EVENTS: ReadonlySet<GameEvent["type"]> = new Set([
  "DecisionClosed",
  "DecisionOpened",
  "TurnPhaseChanged",
  "TurnAdvanced",
]);
type Queued = { event: GameEvent; batch: number; seq: number };
/** No event when the view went straight to the last state: all of it is shown. */
type RevealListener = (event: GameEvent | null, seq: number) => void;
class Director {
  private value: DirectorState = {
    serverState: null,
    viewState: null,
    busy: false,
    starterHidden: false,
    reducedMotion: getReducedMotion(),
    history: [],
  };
  private listeners = new Set<() => void>();
  private revealListeners = new Set<RevealListener>();
  private queue: Queued[] = [];
  /** What plays now, with the view it started from. */
  private playing: { entries: Queued[]; from: PublicState } | null = null;
  /** A paused match keeps what was playing, and all that follows, for later. */
  private held = false;
  private batch = 0;
  /** The number of the last event received. */
  private seq = 0;
  private generation = 0;
  private animator: SceneAnimator | null = null;
  private presenters = new Set<SceneAnimator>();

  getSnapshot = () => this.value;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private update(patch: Partial<DirectorState>) {
    this.value = { ...this.value, ...patch };
    for (const listener of this.listeners) listener();
  }
  register(animator: SceneAnimator) {
    this.animator = animator;
    animator.snap(this.value.viewState);
    return () => {
      if (this.animator === animator) this.animator = null;
      animator.cancel();
    };
  }
  /** DOM moments join the same event queue without replacing the 3D scene. */
  registerPresenter(presenter: SceneAnimator) {
    this.presenters.add(presenter);
    presenter.snap(this.value.viewState);
    return () => {
      this.presenters.delete(presenter);
      presenter.cancel();
    };
  }
  /** Hears each event once its result is on screen. */
  onReveal(listener: RevealListener) {
    this.revealListeners.add(listener);
    return () => {
      this.revealListeners.delete(listener);
    };
  }
  /** Stop everything that moves and stand on one state. */
  private show(
    viewState: PublicState | null,
    patch: Partial<DirectorState> = {},
  ) {
    this.generation += 1;
    this.playing = null;
    this.animator?.cancel();
    for (const presenter of this.presenters) presenter.cancel();
    this.update({ busy: false, starterHidden: false, ...patch, viewState });
    this.animator?.snap(viewState);
    for (const presenter of this.presenters) presenter.snap(viewState);
  }
  /** `seq` is the last event this state holds. */
  reset(state: PublicState | null, seq = 0) {
    this.seq = seq;
    this.queue = [];
    this.held = false;
    this.show(state, { serverState: state, history: [] });
  }
  receive(events: readonly GameEvent[]) {
    let state = this.value.serverState;
    for (const event of events) {
      if (event.type === "GameCreated") state = event.state;
      else if (state) state = applyEvent(state, event);
    }
    this.update({
      serverState: state,
      history: [...this.value.history, ...events].slice(-250),
    });
    this.batch += 1;
    for (const event of events) {
      this.seq += 1;
      this.queue.push({ event, batch: this.batch, seq: this.seq });
    }
    if (this.queue.length > RECOVERY_BACKLOG || document.hidden)
      this.recoverToServer();
    else if (state?.pause?.kind === "paused") {
      if (this.playing) this.hold();
      else if (!this.held) this.recoverToServer();
    } else if (this.held) this.release();
    else if (!this.value.busy) void this.drain(this.generation);
  }
  /**
   * A pause stops the table: what was playing goes back in the queue, so nobody
   * finds a roll already over behind the menu.
   */
  private hold() {
    if (!this.playing) return;
    const { entries, from } = this.playing;
    this.queue.unshift(...entries);
    this.held = true;
    this.show(from, {
      busy: true,
      starterHidden: this.value.starterHidden,
    });
  }
  /** Play it again from its beginning, at its normal rate. */
  private release() {
    this.held = false;
    for (const entry of this.queue) entry.batch = this.batch;
    // Again, for a handler that went on a little after it was stopped.
    this.show(this.value.viewState, {
      busy: true,
      starterHidden: this.value.starterHidden,
    });
    void this.drain(this.generation);
  }
  private async drain(generation: number) {
    this.update({ busy: true });
    while (this.queue.length && generation === this.generation) {
      const entry = this.queue.shift();
      if (!entry) break;
      const { event } = entry;
      // One server action arrives as one batch and plays at its normal rate.
      // Only a view several actions behind the server speeds up to catch up.
      const behind = this.batch - entry.batch;
      const previous = this.value.viewState;
      const following = this.queue[0]?.event;
      const salary =
        event.type === "PlayerMoved" &&
        following?.type === "SalaryPaid" &&
        following.seat === event.seat
          ? following
          : undefined;
      const paid = salary && this.queue.shift();
      const moved =
        event.type === "GameCreated"
          ? event.state
          : previous
            ? applyEvent(previous, event)
            : null;
      if (!moved) continue;
      // Creation supplies the first view immediately, beneath its opening moment.
      if (event.type === "GameCreated") {
        this.update({
          viewState: moved,
          starterHidden: event.state.config.turnOrderRule === "clockwise",
        });
        this.animator?.snap(moved);
      }
      this.playing = {
        entries: paid ? [entry, paid] : [entry],
        from: previous ?? moved,
      };
      const next = salary ? applyEvent(moved, salary) : moved;
      let settled = false;
      const settle = () => {
        const view = this.value.viewState;
        // A walk stopped by a pause plays again later: it pays then.
        if (!salary || settled || !view || generation !== this.generation)
          return false;
        settled = true;
        this.update({ viewState: applyEvent(view, salary) });
        return true;
      };
      let revealed = false;
      const reveal = () => {
        if (revealed || generation !== this.generation) return;
        revealed = true;
        for (const listener of this.revealListeners) listener(event, entry.seq);
      };
      if (this.animator || this.presenters.size) {
        const context = {
          seq: entry.seq,
          reveal,
          previous,
          next,
          upcoming: this.queue.map((queued) => queued.event),
          playbackRate: behind >= CATCH_UP_BATCHES ? CATCH_UP_PLAYBACK_RATE : 1,
          reducedMotion: this.value.reducedMotion,
          salary: salary && { event: salary, settle },
        };
        for (const presenter of this.presenters) {
          const announcement = presenter.announce?.(event, context);
          if (announcement) await announcement;
        }
        if (generation !== this.generation) return;
        const played = Promise.all([
          this.animator?.animate(event, context),
          ...Array.from(this.presenters, (presenter) =>
            presenter.animate(event, context),
          ),
        ]);
        if (SILENT_EVENTS.has(event.type))
          played.catch((fault: unknown) => reportError(fault));
        else await played;
      }
      if (generation !== this.generation) return;
      reveal();
      const view = this.value.viewState;
      this.update({
        viewState: settled && view ? applyEvent(view, event) : next,
        starterHidden: false,
      });
    }
    if (generation !== this.generation) return;
    this.playing = null;
    this.update({ busy: false });
  }
  recoverToServer = () => {
    this.queue = [];
    this.held = false;
    this.show(this.value.serverState);
    for (const listener of this.revealListeners) listener(null, this.seq);
  };
  /** The page is looked at again: what it missed is over, a pause is not. */
  returnToView = () => {
    if (!this.held) this.recoverToServer();
  };
  /** The wheel has stopped: the board and the players may show who starts. */
  revealStarter() {
    if (this.value.starterHidden) this.update({ starterHidden: false });
  }
  syncReducedMotion = () => {
    const reducedMotion = getReducedMotion();
    if (reducedMotion === this.value.reducedMotion) return;
    this.update({ reducedMotion });
    // The pieces stop: not even the one that moves goes on.
    if (reducedMotion) this.returnToView();
  };
}

export const director = new Director();
export function useDirector() {
  return useSyncExternalStore(director.subscribe, director.getSnapshot);
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden) director.returnToView();
});
subscribeReducedMotion(director.syncReducedMotion);
