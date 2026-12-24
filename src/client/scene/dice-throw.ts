import gsap from "gsap";

type Point = { x: number; y: number; z: number };

/** How one throw looks. Nothing here can change what the dice show. */
export type DiceThrow = {
  /** How far behind their resting place the dice leave from. */
  readonly reach: number;
  /** The top of the throw, over the lawn. */
  readonly height: number;
  /** Whole turns around x, y and z: the dice still land on their face. */
  readonly turns: readonly [number, number, number];
  /** The part of the flight the trail covers behind a die. */
  readonly trail: number;
  /** Its half width right behind the die, and how solid it is there. */
  readonly width: number;
  readonly opacity: number;
};

/** The share of the flight in the air before the dice first bounce. */
const RISE = 0.3;
const out = gsap.parseEase("power3.out");
const up = gsap.parseEase("power2.out");
const bounce = gsap.parseEase("bounce.out");

/** How far back the hand goes, for a force from 0 to 1. */
export const throwReach = (force: number) => 2.6 + 0.35 * force;

/**
 * A throw from its power: 1 to 100, or nothing for a quick press. A strong one
 * goes higher, spins more and draws a longer trail, in the same time: the dice
 * touch the board when their sound does.
 */
export function diceThrow(power = 0): DiceThrow {
  const force = Math.min(100, Math.max(0, power)) / 100;
  return {
    reach: throwReach(force),
    height: 2.1 + 1.7 * force,
    turns: [
      3 + Math.round(3 * force),
      2 + Math.round(2 * force),
      2 + Math.round(2 * force),
    ],
    trail: 0.1 + 0.12 * force,
    width: 0.24 + 0.14 * force,
    opacity: 0.85 + 0.1 * force,
  };
}

/** Where a die is after a share `at` of its flight, from 0 to 1. */
export function flightPoint(
  into: Point,
  start: Readonly<Point>,
  rest: Readonly<Point>,
  height: number,
  at: number,
) {
  const flown = Math.min(1, Math.max(0, at));
  const along = out(flown);
  into.x = start.x + (rest.x - start.x) * along;
  into.z = start.z + (rest.z - start.z) * along;
  const top = rest.y + height;
  into.y =
    flown < RISE
      ? start.y + (top - start.y) * up(flown / RISE)
      : top - height * bounce((flown - RISE) / (1 - RISE));
}
