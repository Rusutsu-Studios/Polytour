import { BOARD_SIZE, DECISION_TIMING } from "../../shared/board/index.js";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import type { AnimationContext } from "./director.js";

/** One picture of an event, and how long it stays before the next. */
export type Still = {
  readonly state: PublicState;
  readonly ms: number;
  /** The pawn stands on Start here: the salary of its move is paid now. */
  readonly pays?: boolean;
};

/**
 * How long the board takes to play an event that has no route. Cards, notices
 * and the opening wheel keep their own time, and may be closed early.
 */
function boardTime(event: GameEvent): number {
  switch (event.type) {
    case "DiceRolled":
      return DECISION_TIMING.diceAnimation;
    case "SentToIsland":
      return DECISION_TIMING.islandAnimation;
    case "SalaryPaid":
    case "RentPaid":
    case "MoneyTransferred":
      return DECISION_TIMING.moneyAnimation;
    case "BoughtOut":
    case "PropertyBought":
    case "PropertySold":
    case "PropertyUpgraded":
      return DECISION_TIMING.moneyAnimation + DECISION_TIMING.propertyAnimation;
    case "PropertyDowngraded":
      return DECISION_TIMING.wreckAnimation;
    case "ChampionshipChanged":
      return event.host ? DECISION_TIMING.championshipAnimation : 0;
    case "PropertiesSwapped":
    case "PowerCut":
    case "ShieldRaised":
    case "ShieldBroken":
    case "PropertyGiven":
      return DECISION_TIMING.propertyAnimation;
    default:
      return 0;
  }
}

/**
 * What a board that does not move shows of an event, in the time the others see
 * it move: a result that came at once would tell nobody how it came about. A pawn
 * stands on each space of its way, one after the other.
 */
export function stills(
  event: GameEvent,
  { previous, next }: Pick<AnimationContext, "previous" | "next">,
): Still[] {
  if (event.type !== "PlayerMoved" || !previous)
    return [{ state: next, ms: boardTime(event) }];
  const from =
    event.from ??
    previous.players.find(({ seat }) => seat === event.seat)?.position ??
    0;
  const steps =
    event.steps ?? (event.position - from + BOARD_SIZE) % BOARD_SIZE;
  const count = Math.abs(steps);
  if (count === 0)
    return [
      { state: previous, ms: DECISION_TIMING.jumpAnimation },
      { state: next, ms: 0, pays: true },
    ];
  const ms = Math.min(
    DECISION_TIMING.stepAnimation,
    DECISION_TIMING.walkAnimation / count,
  );
  return Array.from({ length: count + 1 }, (_, step) => {
    const position =
      (((from + step * Math.sign(steps)) % BOARD_SIZE) + BOARD_SIZE) %
      BOARD_SIZE;
    const last = step === count;
    return {
      state: last
        ? next
        : {
            ...previous,
            players: previous.players.map((player) =>
              player.seat === event.seat ? { ...player, position } : player,
            ),
          },
      ms: last ? 0 : ms,
      pays: last || (step > 0 && position === 0),
    };
  });
}

/** Shows an event picture by picture until it ends or something stops it. */
export function stillPlayer(show: (state: PublicState) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finish: (() => void) | undefined;
  const stop = () => {
    clearTimeout(timer);
    const done = finish;
    finish = undefined;
    done?.();
  };
  return {
    stop,
    play: (event: GameEvent, context: AnimationContext) =>
      new Promise<void>((done) => {
        stop();
        finish = done;
        // Dice that do not roll show their faces from the first picture.
        if (event.type === "DiceRolled") context.reveal();
        const pictures = stills(event, context);
        const turn = (index: number) => {
          const picture = pictures[index];
          if (!picture) return stop();
          show(picture.state);
          if (picture.pays) context.salary?.settle();
          if (picture.ms === 0) return turn(index + 1);
          timer = setTimeout(
            () => turn(index + 1),
            picture.ms / context.playbackRate,
          );
        };
        turn(0);
      }),
  };
}
