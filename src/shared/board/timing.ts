/**
 * Rules and animation budgets, shared by the engine and presentation.
 * Animation budgets are the 1× durations the client plays; the engine adds
 * them to the next decision so its clock never runs during an animation.
 */
export const DECISION_TIMING = {
  roll: 10_000,
  choice: 15_000,
  sell: 30_000,
  /** Opening wheel: 2 seconds of selection, then 2.5 seconds for the result. */
  startAnimation: 4_500,
  startSpinAnimation: 2_000,
  diceAnimation: 1_700,
  stepAnimation: 300,
  /** The longest walk (twelve hops): longer moves hop faster to fit it. */
  walkAnimation: 3_600,
  jumpAnimation: 900,
  cardAnimation: 8_000,
  taxAnimation: 6_000,
  /** The public "cannot afford" notice for a city or a buyout. */
  noticeAnimation: 4_000,
  moneyAnimation: 650,
  propertyAnimation: 1_100,
  /** What a player chose with a card, or sold for a debt: read before it happens. */
  choiceAnimation: 4_000,
  /** A player leaves the game: everyone sees who, and what comes back for sale. */
  bankruptcyAnimation: 5_000,
  /** Earthquake: the city shakes, its top building sinks, the rest settle. */
  wreckAnimation: 2_000,
  islandAnimation: 700,
  /** Everyone reads why a third double sends the player to the Island first. */
  tripleDoubleAnimation: 4_000,
  /** The championship's cup flies to its host city and lands there. */
  championshipAnimation: 1_600,
} as const;

/**
 * Seconds for each choice in a room that a television opens: its players look up
 * at the board, then down at their phone. Other rooms start with the usual time of
 * `RoomConfigSchema`, and the leader changes both.
 */
export const TELEVISION_DECISION_SECONDS = 60;

/** Server bots act only after the 1× presentation, then pause like a player. */
export const BOT_TIMING = {
  roll: 700,
  choice: 1_400,
  /** After a wake-up or reconnect, when no animation is left to wait for. */
  resume: 900,
} as const;

/** Multiplayer pause requests share one cooldown, even when declined or expired. */
export const PAUSE_TIMING = {
  vote: 30_000,
  cooldown: 5 * 60_000,
} as const;

export const CHANCE_AMOUNTS = {
  windfall: 150_000,
  fine: 100_000,
  birthday: 50_000,
  auditPercent: 10,
  charity: 100_000,
  /** Original rule only; reworked rooms roll a die for Detour and Tailwind. */
  detourSteps: 3,
  /** Start passes the owner makes before a cut city earns rent again. */
  powerCutLaps: 1,
  /** The same count in rooms opened before rules version 15. */
  originalPowerCutLaps: 3,
  /** Start passes the owner makes before a Shield fades. */
  shieldLaps: 3,
  /** The bank pays this when a helpful card has nothing to act on. */
  unusableCard: 100_000,
  /** A full country, a festival and a newly hosted championship each double rent. */
  countryMultiplier: 2,
  initialHostMultiplier: 2,
} as const;

/**
 * Copies of a card in a reworked deck; unlisted cards appear once. The bad
 * cards fill 18 of 36 slots, so half the draws cost the drawer. Fan Trip
 * stays a rare single copy.
 */
export const CHANCE_DECK_COPIES = {
  "Parking Fine": 3,
  Audit: 3,
  Charity: 3,
  Detour: 3,
  Stranded: 3,
  Gift: 2,
} as const;
