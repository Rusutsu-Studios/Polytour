import { DECISION_TIMING } from "../../shared/board/index.js";
import type { GameEvent, Seat } from "../../shared/engine/index.js";
import type { AnimationContext } from "../director/director.js";
import type { SoundId } from "./catalogue.js";
import { AUDIO_TIMING } from "./mix.js";

/** The one sound of an event, `at` milliseconds after its animation starts. */
export type Cue = {
  readonly sound: SoundId;
  readonly at: number;
  /** False when somebody else acted: the sound is then quieter. */
  readonly own: boolean;
  /** Worth hearing to its end: the next sound waits, or is dropped. */
  readonly whole?: boolean;
};
export type EventCues = {
  readonly main?: Cue;
  /** When each audible knock of a walking pawn falls. */
  readonly steps: readonly number[];
};

const BOARD_SIZE = 32;
const SILENT: EventCues = { steps: [] };
/** When the thrown dice first touch the board in the scene's animation. */
const DICE_IMPACT = 720;
/** When a pawn dropped on the island first touches it. */
const ISLAND_IMPACT = 250;

/** Milliseconds from the start of a walk to each landing of the pawn. */
function landings(steps: number): number[] {
  const count = Math.abs(steps);
  if (count === 0) return [DECISION_TIMING.jumpAnimation];
  const hop = Math.min(
    DECISION_TIMING.stepAnimation,
    DECISION_TIMING.walkAnimation / count,
  );
  return Array.from({ length: count }, (_, index) => (index + 1) * hop);
}

/** Long walks hop faster than an ear wants to count, so some hops are silent. */
function spaced(times: readonly number[]): number[] {
  const kept: number[] = [];
  for (const time of times) {
    const last = kept.at(-1);
    if (last === undefined || time - last >= AUDIO_TIMING.stepGap)
      kept.push(time);
  }
  return kept;
}

/**
 * Who leaves on a World Tour with this event, if anybody: a departure closes
 * the option, then moves the pawn without a roll.
 */
function departing(event: GameEvent, upcoming: readonly GameEvent[]) {
  if (event.type !== "TravelOptionChanged" || event.available) return null;
  const next = upcoming.find(
    ({ type }) =>
      type === "PlayerMoved" ||
      type === "DiceRolled" ||
      type === "TurnAdvanced",
  );
  return next?.type === "PlayerMoved" && next.seat === event.seat
    ? event.seat
    : null;
}

/**
 * What an event sounds like on this screen. At most one main sound each, and
 * nothing at all while the view is catching up, except the plane of a World Tour,
 * whoever flies: it is always heard to its end. Money earned is only heard by the
 * player who earns it; events left out here are silent on purpose.
 */
export function cuesFor(
  event: GameEvent,
  context: Pick<
    AnimationContext,
    | "previous"
    | "next"
    | "upcoming"
    | "salary"
    | "playbackRate"
    | "reducedMotion"
  >,
  localSeats: readonly Seat[],
): EventCues {
  const still = context.reducedMotion;
  const local = (seat: Seat) => localSeats.includes(seat);
  const traveller = departing(event, context.upcoming);
  if (context.playbackRate > 1 && traveller === null) return SILENT;
  const main = (sound: SoundId, at = 0, own = true): EventCues => ({
    main: { sound, at: still ? 0 : at, own },
    steps: [],
  });
  switch (event.type) {
    case "DiceRolled":
      return main("dice", DICE_IMPACT, local(event.seat));
    case "PlayerMoved": {
      const from =
        event.from ??
        context.previous?.players.find(({ seat }) => seat === event.seat)
          ?.position ??
        0;
      const steps =
        event.steps ?? (event.position - from + BOARD_SIZE) % BOARD_SIZE;
      const times = landings(steps);
      const paid = context.salary && local(event.seat);
      // The scene pays the salary as the pawn reaches Start.
      const atStart = times.findIndex(
        (_, index) =>
          (from + (index + 1) * Math.sign(steps) + BOARD_SIZE) % BOARD_SIZE ===
          0,
      );
      return {
        ...(paid
          ? main("salary", times[atStart] ?? times.at(-1) ?? 0)
          : SILENT),
        steps: still ? [] : spaced(times),
      };
    }
    case "SalaryPaid":
      return local(event.seat) ? main("salary") : SILENT;
    case "TravelOptionChanged":
      return traveller === null
        ? SILENT
        : {
            main: {
              sound: "travel",
              at: 0,
              own: local(traveller),
              whole: true,
            },
            steps: [],
          };
    // A buyout is a purchase too, with the same till.
    case "PropertyBought":
    case "BoughtOut":
      return main("buy", 0, local(event.seat));
    case "PropertyUpgraded":
      return main("build", 0, local(event.seat));
    case "PropertySold":
      return main("sell", 0, local(event.seat));
    case "RentPaid":
      return event.amount > 0 && local(event.owner) ? main("rent") : SILENT;
    case "SentToIsland":
      return main("island", ISLAND_IMPACT, local(event.seat));
    case "ChampionshipChanged":
      return event.host ? main("championship") : SILENT;
    case "TurnAdvanced": {
      // Players sharing one screen already watch it: ring only when the turn
      // comes back to it, and never for a bot holding an absent player's seat.
      const before = context.previous?.activeSeat;
      const player = context.next.players.find(
        ({ seat }) => seat === event.activeSeat,
      );
      return local(event.activeSeat) &&
        player?.control === "human" &&
        (before === undefined || !local(before))
        ? main("turn")
        : SILENT;
    }
    case "GameOver":
      return main("victory");
    default:
      return SILENT;
  }
}
