import type { Seat } from "../board/seats.js";
import type {
  BoardRule,
  BuildLevel,
  ChanceRule,
  EconomyRule,
  ShieldRule,
  WorldTourRule,
} from "../board/types.js";

export type { Seat } from "../board/seats.js";
export type SeatInfo = {
  readonly playerId: string;
  readonly name: string;
  readonly control: "human" | "bot";
  /** An individual bot's choice, frozen when its match starts. */
  readonly botDifficulty?: BotDifficulty;
  /**
   * The table seat (colour and corner). Defaults to the list index, so a room
   * of two or three players can keep the seats they chose in the lobby.
   */
  readonly seat?: Seat;
};
export type GameConfig = {
  readonly gameId: string;
  readonly startingCash: number;
  readonly startSalary: number;
  readonly roundLimit: number;
  readonly decisionSeconds?: number;
  /** null disables time and round limits; undefined retains round-only games. */
  readonly timeLimitMinutes?: number | null;
  readonly festivalCount?: number;
  /** Missing on saved rooms before version 12: retain the original random draw. */
  readonly festivalDistribution?: "spread" | "random";
  /** Missing on older saves: retain the economy's original resort festivals. */
  readonly resortFestivals?: boolean;
  readonly lineMonopoly?: boolean;
  readonly tripleMonopoly?: boolean;
  /** Missing on saved matches made before the option: they keep the win enabled. */
  readonly resortMonopoly?: boolean;
  /** Room option. Missing on saved matches: cities may rise to the Hotel. */
  readonly hotelsAllowed?: boolean;
  /** Has no effect in a room without Hotels. */
  readonly hotelsDirectly?: boolean;
  /** Missing on existing saves: preserve the original lap-only hotel rule. */
  readonly hotelPurchaseRule?: "staged-hotels" | "legacy-lap";
  /** Missing on existing saves: preserve the prototype economy and Landmark. */
  readonly economyRule?: EconomyRule;
  /** Missing on saved matches: keep the original production tile indices. */
  readonly boardRule?: BoardRule;
  /** Missing on saves before rules version 6: own properties only when none is free. */
  readonly worldTourRule?: WorldTourRule;
  /** Missing on saves before rules version 8: four resorts pay what three do. */
  readonly fourResortRent?: boolean;
  /** Missing on saves before rules version 8: a bought-out city is not built on. */
  readonly buildAfterBuyout?: boolean;
  /** Missing on saves before rules version 11: landing on Start pays a flat salary. */
  readonly startLandingBonus?: boolean;
  /** Missing on saves before rules version 15: a landing on Start ends there. */
  readonly startExtraRoll?: boolean;
  /** Missing on saves before rules version 9: retain the original Chance deck. */
  readonly escapeCard?: boolean;
  /** Missing on saves before rules version 10: the original card set. */
  readonly chanceRule?: ChanceRule;
  /** Missing on saves before rules version 15: a Power Cut lasts three laps. */
  readonly powerCutLaps?: 1 | 3;
  /** Missing on saves before rules version 17: a Shield stops a single attack. */
  readonly shieldRule?: ShieldRule;
  /** Missing on saves before rules version 17: a card without a target does nothing. */
  readonly unusableCardPay?: boolean;
  /** Missing on saves before rules version 11: their recorded order stays shuffled. */
  readonly turnOrderRule?: "clockwise" | "shuffled";
  /** An explicit room rule wins; old prototype saves default to 50%. */
  readonly sellBackPercent?: 50 | 100;
  /** Missing on saves before rules version 14: a forced sale stops at zero. */
  readonly sellBeyondDebt?: boolean;
  /**
   * Missing on saves before rules version 16: the bank makes up what a bankrupt
   * player cannot pay another player.
   */
  readonly debtLimitedToAssets?: boolean;
  readonly extraRollOnDouble?: boolean;
  /** Missing on existing saves: the third consecutive double sends you to the island. */
  readonly tripleDoubleToIsland?: boolean;
  /** Missing on saved matches: retain Medium decisions. */
  readonly botDifficulty?: BotDifficulty;
  readonly giftCanBankrupt?: boolean;
};
export type BotDifficulty = "easy" | "medium" | "hard";
export const LEGACY_CHANCE_CARDS = [
  "Grand Tour",
  "Stranded",
  "Jet Set",
  "Stadium Call",
  "Windfall",
  "Parking Fine",
  "Birthday",
  "Audit",
  "Guardian Angel",
  "Coupon",
  "Earthquake",
  "Land Swap",
  "Detour",
  "Contractor",
  "Rescue Boat",
  "Charity",
] as const;
/** Reworked decks only (rules version 10). */
export const REWORKED_CHANCE_CARDS = [
  "Tailwind",
  "Power Cut",
  "Forced Sale",
  "Shield",
  "Patron",
  "Fan Trip",
  "Gift",
  "Roll Again",
] as const;
export const CHANCE_CARDS = [
  ...LEGACY_CHANCE_CARDS,
  "Escape",
  ...REWORKED_CHANCE_CARDS,
] as const;
export type ChanceCard = (typeof CHANCE_CARDS)[number];
/** Cards that cost the drawer money, a turn or ground; framed as bad cards. */
export const BAD_CHANCE_CARDS: readonly ChanceCard[] = [
  "Stranded",
  "Parking Fine",
  "Audit",
  "Charity",
  "Detour",
  "Fan Trip",
  "Gift",
];
/** The attacks a Shield stops; see ShieldRule for how long. */
export const SHIELDED_CARDS: readonly ChanceCard[] = [
  "Earthquake",
  "Power Cut",
  "Forced Sale",
  "Land Swap",
];
/** The `MoneyTransferred` reason when a helpful card had nothing to act on. */
export const UNUSABLE_CARD = "Unusable card";
export type RentCard = "Guardian Angel" | "Coupon";
export type KeepCard = RentCard | "Escape";
export type TargetCard =
  | "Earthquake"
  | "Land Swap"
  | "Contractor"
  | "Power Cut"
  | "Forced Sale"
  | "Shield"
  | "Patron"
  | "Gift";
export type PlayerState = {
  readonly playerId: string;
  readonly name: string;
  readonly control: "human" | "bot";
  /** Missing saved fields use the match's default, then Medium. */
  readonly botDifficulty?: BotDifficulty;
  readonly seat: Seat;
  readonly cash: number;
  readonly position: number;
  readonly laps: number;
  readonly onIsland: boolean;
  readonly islandTurns: number;
  readonly bankrupt: boolean;
  readonly properties: readonly number[];
  readonly heldCards: readonly KeepCard[];
  readonly travelPending: boolean;
};
export type PropertyState = {
  readonly tile: number;
  readonly owner: Seat | null;
  readonly level: BuildLevel;
  /** Power Cut: no rent until the owner's lap count reaches this value. */
  readonly powerCutUntilLap?: number;
  /** One-attack Shield: absorbs the next attack card aimed at this property. */
  readonly shielded?: true;
  /** Lap Shield: no attack or buyout until the owner's lap count reaches this. */
  readonly shieldUntilLap?: number;
};
/**
 * Why a player rolls again in the same turn: a double, a stop on Start or the
 * Roll Again card.
 */
export type ExtraRollReason = "double" | "start" | "card";
type DecisionBase = { readonly seat: Seat; readonly deadline: number };
export type PendingDecision = DecisionBase &
  (
    | {
        readonly kind: "roll";
        /** Absent on the turn's first roll and on older saved decisions. */
        readonly again?: ExtraRollReason;
      }
    | { readonly kind: "island"; readonly fee: number }
    | {
        readonly kind: "travel";
        readonly fee: number;
        readonly targets: readonly number[];
      }
    | {
        readonly kind: "buy";
        readonly tile: number;
        readonly maxLevel: BuildLevel;
      }
    | {
        readonly kind: "build";
        readonly tile: number;
        readonly maxLevel: BuildLevel;
      }
    | { readonly kind: "buyout"; readonly tile: number; readonly price: number }
    | {
        readonly kind: "rent-card";
        readonly tile: number;
        readonly owner: Seat;
        readonly amount: number;
        readonly cards: readonly RentCard[];
      }
    | { readonly kind: "host"; readonly targets: readonly number[] }
    | {
        readonly kind: "card-target";
        readonly card: TargetCard;
        readonly targets: readonly number[];
        readonly sourceTile?: number;
      }
    | {
        readonly kind: "sell";
        readonly targets: readonly number[];
        readonly creditor: Seat | null;
      }
  );
type PauseVote = {
  readonly kind: "vote";
  readonly requestedBy: Seat;
  readonly requiredSeats: readonly Seat[];
  readonly acceptedSeats: readonly Seat[];
  readonly deadline: number;
};
export type PauseState =
  | PauseVote
  | {
      readonly kind: "paused";
      readonly requestedBy: Seat;
      readonly startedAt: number;
      /** Nobody asked for it: every player was gone. */
      readonly unattended?: true;
      /** The vote that was open then. It goes on if somebody is soon back. */
      readonly vote?: PauseVote;
    };
export type PublicState = {
  readonly gameId: string;
  readonly config: GameConfig;
  readonly players: readonly PlayerState[];
  readonly properties: readonly PropertyState[];
  readonly turnOrder: readonly Seat[];
  readonly startingTurnOrder: readonly Seat[];
  readonly roundSeatsRemaining: readonly Seat[];
  readonly eliminated: readonly Seat[];
  readonly activeSeat: Seat;
  readonly round: number;
  readonly phase: "roll" | "resolve";
  readonly doublesInTurn: number;
  readonly pending: PendingDecision | null;
  readonly pause: PauseState | null;
  readonly pauseCooldownUntil: number;
  readonly lastRoll: {
    readonly seat: Seat;
    readonly dice: readonly [number, number];
  } | null;
  readonly lastCard: { readonly seat: Seat; readonly card: ChanceCard } | null;
  readonly bankLedger: number;
  /**
   * The bank's own account: salaries and money that cards, taxes and fines move
   * between players and the bank. Property purchases, building, sales and
   * written-off debts stay in `bankLedger` only.
   */
  readonly bankReceived: number;
  readonly bankPaidOut: number;
  readonly championshipHost: {
    readonly tile: number;
    readonly multiplier: number;
  } | null;
  readonly status: "active" | "finished";
  readonly result: GameResult | null;
  readonly startedAt: number;
  readonly matchDeadline: number | null;
  readonly festivalTiles: readonly number[];
};
export type WinKind =
  | "last-standing"
  | "triple-monopoly"
  | "line-monopoly"
  | "resort-monopoly"
  | "round-limit"
  | "time-limit";
export type Standing = { readonly seat: Seat; readonly netWorth: number };
export type GameResult = {
  readonly winner: Seat;
  readonly kind: WinKind;
  readonly standings: readonly Standing[];
};
export type ResolutionTask =
  | { readonly kind: "landing"; readonly seat: Seat }
  | { readonly kind: "finish" }
  | {
      readonly kind: "payment";
      readonly from: Seat;
      readonly to: Seat | null;
      readonly amount: number;
      readonly reason: string;
    }
  | {
      readonly kind: "rent";
      readonly from: Seat;
      readonly to: Seat;
      readonly amount: number;
      readonly tile: number;
    }
  | { readonly kind: "buyout"; readonly seat: Seat; readonly tile: number }
  /** Offers the new owner of a bought-out city the chance to build on it. */
  | { readonly kind: "improve"; readonly seat: Seat; readonly tile: number }
  | { readonly kind: "wins" };
export type GameState = PublicState & {
  readonly rngState: number;
  readonly deck: readonly ChanceCard[];
  readonly discard: readonly ChanceCard[];
  readonly resolutionQueue: readonly ResolutionTask[];
  readonly extraRoll: boolean;
  readonly turnEnded: boolean;
  /**
   * When the screens began to play what opened the pending decision, or began
   * it again after a pause. Matches saved before it was kept have none.
   */
  readonly presentedSince?: number;
};
export type GameCreatedEvent = {
  readonly type: "GameCreated";
  readonly state: PublicState;
};
export type DiceRolledEvent = {
  readonly type: "DiceRolled";
  readonly seat: Seat;
  readonly dice: readonly [number, number];
  readonly isDouble: boolean;
  readonly purpose: "move" | "escape";
  /** How hard the player threw, from 1 to 100. For show: never moves a die. */
  readonly power?: number;
};
export type PlayerMovedEvent = {
  readonly type: "PlayerMoved";
  readonly seat: Seat;
  readonly position: number;
  readonly laps: number;
  readonly from?: number;
  readonly steps?: number;
};
export type SalaryPaidEvent = {
  readonly type: "SalaryPaid";
  readonly seat: Seat;
  readonly amount: number;
  /** Legacy absolute balance retained for wire compatibility; the reducer credits amount. */
  readonly cash: number;
};
export type TurnPhaseChangedEvent = {
  readonly type: "TurnPhaseChanged";
  readonly phase: "roll" | "resolve";
};
export type TurnAdvancedEvent = {
  readonly type: "TurnAdvanced";
  readonly activeSeat: Seat;
  readonly round: number;
  readonly roundSeatsRemaining: readonly Seat[];
};
export type SentToIslandEvent = {
  readonly type: "SentToIsland";
  readonly seat: Seat;
  readonly reason: "tile" | "triple-double" | "card";
};
export type IslandEscapeFailedEvent = {
  readonly type: "IslandEscapeFailed";
  readonly seat: Seat;
  readonly islandTurns: number;
};
export type LeftIslandEvent = {
  readonly type: "LeftIsland";
  readonly seat: Seat;
  readonly method: "doubles" | "released" | "paid" | "card";
};
export type GameOverEvent = { readonly type: "GameOver" } & GameResult;
export type GameEvent =
  | GameCreatedEvent
  | DiceRolledEvent
  | PlayerMovedEvent
  | SalaryPaidEvent
  | TurnPhaseChangedEvent
  | TurnAdvancedEvent
  | SentToIslandEvent
  | IslandEscapeFailedEvent
  | LeftIslandEvent
  | GameOverEvent
  | {
      readonly type: "PauseChanged";
      readonly pause: PauseState | null;
      readonly pauseCooldownUntil: number;
    }
  | {
      readonly type: "GameResumed";
      readonly seat: Seat;
      readonly pending: PendingDecision | null;
      readonly matchDeadline: number | null;
    }
  | { readonly type: "DecisionOpened"; readonly pending: PendingDecision }
  | { readonly type: "DecisionClosed" }
  | {
      readonly type: "TravelOptionChanged";
      readonly seat: Seat;
      readonly available: boolean;
    }
  | {
      readonly type: "PropertyBought";
      readonly seat: Seat;
      readonly tile: number;
      readonly level: BuildLevel;
      readonly amount: number;
    }
  | {
      readonly type: "PropertyUpgraded";
      readonly seat: Seat;
      readonly tile: number;
      readonly level: BuildLevel;
      readonly amount: number;
      readonly free: boolean;
    }
  | {
      readonly type: "PropertySold";
      readonly seat: Seat;
      readonly tile: number;
      readonly amount: number;
    }
  | {
      readonly type: "BoughtOut";
      readonly seat: Seat;
      readonly previousOwner: Seat;
      readonly tile: number;
      readonly amount: number;
    }
  /**
   * A player cannot pay for the city or resort they landed on: the land of a
   * free one, or the buyout of an opponent's. Public notice only; no state change.
   */
  | {
      readonly type: "PurchaseUnaffordable";
      readonly seat: Seat;
      readonly tile: number;
      readonly purchase: "buy" | "buyout";
      readonly price: number;
    }
  | {
      readonly type: "RentPaid";
      readonly seat: Seat;
      readonly owner: Seat;
      readonly tile: number;
      readonly amount: number;
    }
  | {
      readonly type: "MoneyTransferred";
      readonly from: Seat | null;
      readonly to: Seat | null;
      readonly amount: number;
      readonly reason: string;
    }
  | {
      readonly type: "ChampionshipChanged";
      readonly host: PublicState["championshipHost"];
    }
  | {
      readonly type: "CardDrawn";
      readonly seat: Seat;
      readonly card: ChanceCard;
      readonly kept: boolean;
      /** The die a reworked (rules version 10) Detour or Tailwind rolled, 1 to 6. */
      readonly roll?: number;
    }
  | { readonly type: "CardUsed"; readonly seat: Seat; readonly card: KeepCard }
  /**
   * Where a player aims the card they drew, just before its effect. Public notice
   * only; no state change.
   */
  | {
      readonly type: "CardAimed";
      readonly seat: Seat;
      readonly card: TargetCard;
      readonly tile: number;
    }
  /**
   * What a player sells in one confirmation to settle a debt, just before the
   * properties go. Public notice only; no state change.
   */
  | {
      readonly type: "SaleConfirmed";
      readonly seat: Seat;
      readonly creditor: Seat | null;
      readonly tiles: readonly number[];
      readonly amount: number;
    }
  | {
      readonly type: "PropertyDowngraded";
      readonly tile: number;
      readonly level: BuildLevel;
    }
  | {
      readonly type: "ShieldRaised";
      readonly seat: Seat;
      readonly tile: number;
      /** The owner's lap count that ends a lap Shield; absent on a one-attack one. */
      readonly untilLap?: number;
    }
  /** An attack card hit a one-attack shield: it breaks and the attack is lost. */
  | {
      readonly type: "ShieldBroken";
      readonly seat: Seat;
      readonly tile: number;
    }
  | {
      readonly type: "PropertyGiven";
      readonly seat: Seat;
      readonly to: Seat;
      readonly tile: number;
    }
  | {
      readonly type: "PowerCut";
      readonly seat: Seat;
      readonly tile: number;
      readonly untilLap: number;
    }
  | {
      readonly type: "PropertiesSwapped";
      readonly seat: Seat;
      readonly otherSeat: Seat;
      readonly tile: number;
      readonly otherTile: number;
    }
  | {
      readonly type: "PlayerBankrupt";
      readonly seat: Seat;
      readonly creditor: Seat | null;
      /** What the bank puts in to bring the player back to zero. */
      readonly writtenOff: number;
      /** Set when another player received only what was left. */
      readonly debt?: { readonly owed: number; readonly paid: number };
      readonly turnOrder: readonly Seat[];
      readonly roundSeatsRemaining: readonly Seat[];
    }
  | {
      readonly type: "PlayerControlChanged";
      readonly seat: Seat;
      readonly control: "human" | "bot";
      /** The new controller's name, when a person takes over a bot's place. */
      readonly name?: string;
    };
export type RollAction = {
  readonly type: "Roll";
  /** How hard the dice are thrown, from 1 to 100, for everyone to see. */
  readonly power?: number;
};
export type Action =
  | RollAction
  | { readonly type: "RequestPause" }
  | { readonly type: "VotePause"; readonly accept: boolean }
  | { readonly type: "ResumeGame" }
  | { readonly type: "PayIsland" }
  | { readonly type: "UseEscapeCard" }
  | { readonly type: "Travel"; readonly tile: number }
  | { readonly type: "Decline" }
  | { readonly type: "Buy"; readonly level: BuildLevel }
  | { readonly type: "Build"; readonly level: BuildLevel }
  | { readonly type: "Buyout" }
  | { readonly type: "Sell"; readonly tile: number }
  /**
   * Several of the seller's properties in one confirmation, sold in this order:
   * all of them, or none. Only where a sale may go beyond the debt.
   */
  | { readonly type: "SellMany"; readonly tiles: readonly number[] }
  | { readonly type: "ChooseHost"; readonly tile: number }
  | { readonly type: "ChooseTarget"; readonly tile: number }
  | { readonly type: "UseRentCard"; readonly card: RentCard };
export type RuleError = {
  readonly code:
    | "not-active-seat"
    | "invalid-phase"
    | "game-over"
    | "game-paused"
    | "pause-cooldown"
    | "illegal-action"
    | "invalid-dice";
  readonly message: string;
};
export type ApplyActionResult =
  | {
      readonly ok: true;
      readonly state: GameState;
      readonly events: readonly GameEvent[];
    }
  | { readonly ok: false; readonly error: RuleError };
export type EngineContext = {
  readonly now: number;
  /** Permanent human seats, including those under temporary disconnect takeover. */
  readonly pauseSeats?: readonly Seat[];
  readonly dice?: readonly [number, number];
  /** Fresh server uint32 words for live Chance draws; omit for seeded simulation. */
  readonly chanceEntropy?: readonly number[];
};
export type CreateGameResult = {
  readonly state: GameState;
  readonly events: readonly GameEvent[];
};
