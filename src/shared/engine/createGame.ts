import { BOT_POLICY } from "../board/bot-policy.js";
import type {
  BoardRule,
  BuildLevel,
  ChanceRule,
  CityTile,
  EconomyRule,
  ResortTile,
  ShieldRule,
  WorldTourRule,
} from "../board/index.js";
import {
  BOARD_SIZE,
  BOT_TIMING,
  CHANCE_AMOUNTS,
  CHANCE_DECK_COPIES,
  COUNTRY_IDS,
  DECISION_TIMING,
  ECONOMY,
  getBoard,
  getCountryCityTiles,
  getResortRent,
  getTile,
  getTileBaseRent,
  getTileInvestedValue,
  getTileLandPrice,
  isCityTile,
  isResortTile,
  PAUSE_TIMING,
  ruleEconomy,
  startLandingSalary,
  TABLE_ORDER,
} from "../board/index.js";
import { selectInitialFestivals } from "./festivals.js";
import { applyEvent, toPublic } from "./reducer.js";
import { createEntropySampler, nextRandom, shuffle } from "./rng.js";
import type {
  Action,
  ApplyActionResult,
  BotDifficulty,
  ChanceCard,
  CreateGameResult,
  EngineContext,
  ExtraRollReason,
  GameConfig,
  GameEvent,
  GameResult,
  GameState,
  KeepCard,
  PendingDecision,
  PlayerState,
  PropertyState,
  PublicState,
  RentCard,
  ResolutionTask,
  Seat,
  SeatInfo,
  Standing,
  TargetCard,
  WinKind,
} from "./types.js";
import {
  CHANCE_CARDS,
  LEGACY_CHANCE_CARDS,
  SHIELDED_CARDS,
  UNUSABLE_CARD,
} from "./types.js";

export { applyEvent, toPublic } from "./reducer.js";
export const DEFAULT_GAME_CONFIG = {
  gameId: "local-game",
  startingCash: ECONOMY.startingCash,
  startSalary: ECONOMY.startSalary,
  roundLimit: 10_000,
  timeLimitMinutes: 120,
  festivalCount: 3,
  festivalDistribution: "spread",
  resortFestivals: false,
  lineMonopoly: true,
  tripleMonopoly: true,
  resortMonopoly: false,
  hotelsAllowed: true,
  hotelsDirectly: false,
  hotelPurchaseRule: "staged-hotels",
  economyRule: "reference",
  boardRule: "country",
  worldTourRule: "free-and-own",
  fourResortRent: true,
  buildAfterBuyout: true,
  startLandingBonus: true,
  startExtraRoll: true,
  escapeCard: true,
  chanceRule: "reworked",
  powerCutLaps: CHANCE_AMOUNTS.powerCutLaps,
  shieldRule: "laps",
  unusableCardPay: true,
  turnOrderRule: "clockwise",
  sellBackPercent: 100,
  sellBeyondDebt: true,
  debtLimitedToAssets: true,
  extraRollOnDouble: true,
  tripleDoubleToIsland: true,
  botDifficulty: "medium",
  giftCanBankrupt: true,
} as const satisfies GameConfig;
/** Saves made before rules version 4 carry no marker: keep the prototype economy. */
export function economyRule(config: GameConfig): EconomyRule {
  return config.economyRule ?? "prototype";
}
/** Missing markers belong to matches made on the original production board. */
export function boardRule(config: Pick<GameConfig, "boardRule">): BoardRule {
  return config.boardRule ?? "legacy";
}
/** Saves made before rules version 6 reach own properties only when none is free. */
export function worldTourRule(
  config: Pick<GameConfig, "worldTourRule">,
): WorldTourRule {
  return config.worldTourRule ?? "free-first";
}
/** Saves before rules version 10 keep the original card set. */
export function chanceRule(config: Pick<GameConfig, "chanceRule">): ChanceRule {
  return config.chanceRule ?? "original";
}
/** Saves before rules version 15 keep the original three-lap Power Cut. */
export function powerCutLaps(config: Pick<GameConfig, "powerCutLaps">): 1 | 3 {
  return config.powerCutLaps ?? CHANCE_AMOUNTS.originalPowerCutLaps;
}
/** Saves before rules version 17 keep the Shield that stops a single attack. */
export function shieldRule(config: Pick<GameConfig, "shieldRule">): ShieldRule {
  return config.shieldRule ?? "one-attack";
}
/** The highest level a city can ever reach under the match's rules. */
export function cityTopLevel(
  config: Pick<GameConfig, "economyRule" | "hotelsAllowed">,
): BuildLevel {
  return config.hotelsAllowed === false
    ? 3
    : ruleEconomy(config.economyRule ?? "prototype").topLevel;
}
/** Hotels at once, unless the room has no Hotels at all. */
export function directHotels(
  config: Pick<GameConfig, "hotelsAllowed" | "hotelsDirectly">,
): boolean {
  return config.hotelsDirectly === true && config.hotelsAllowed !== false;
}
/**
 * The salary an arrival on Start pays: the bonus rate from rules version 11,
 * and the flat salary on saves made before it.
 */
export function arrivalSalary(
  config: Pick<GameConfig, "startSalary" | "startLandingBonus">,
): number {
  return config.startLandingBonus === true
    ? startLandingSalary(config.startSalary)
    : config.startSalary;
}
/**
 * The cards a full deck holds under the match's frozen rules: every card with
 * copies (version 10), or the original sixteen plus Escape from version 9.
 */
export function chanceDeck(
  config: Pick<GameConfig, "chanceRule" | "escapeCard">,
): ChanceCard[] {
  const copies: Partial<Record<ChanceCard, number>> = CHANCE_DECK_COPIES;
  if (chanceRule(config) === "reworked")
    return CHANCE_CARDS.flatMap((card) =>
      Array<ChanceCard>(copies[card] ?? 1).fill(card),
    );
  return config.escapeCard === true
    ? [...LEGACY_CHANCE_CARDS, "Escape"]
    : [...LEGACY_CHANCE_CARDS];
}
function rules(state: PublicState) {
  return ruleEconomy(economyRule(state.config));
}
/** New matches exclude resorts; unmarked saves retain their original economy. */
export function resortFestivals(
  config: Pick<GameConfig, "resortFestivals" | "economyRule">,
): boolean {
  return (
    config.resortFestivals ??
    ruleEconomy(config.economyRule ?? "prototype").resortFestivals
  );
}
export function getPlayer(state: PublicState, seat: Seat): PlayerState {
  const player = state.players.find((candidate) => candidate.seat === seat);
  if (!player) throw new RangeError(`Unknown seat ${seat}`);
  return player;
}
export function getProperty(
  state: PublicState,
  tile: number,
): PropertyState | undefined {
  return state.properties.find((property) => property.tile === tile);
}
/** A Power Cut lasts until the owner has passed Start enough times. */
export function powerCutActive(
  state: PublicState,
  property: PropertyState,
): boolean {
  return (
    property.powerCutUntilLap !== undefined &&
    property.owner !== null &&
    getPlayer(state, property.owner).laps < property.powerCutUntilLap
  );
}
/** A lap Shield keeps attacks and buyouts away until its owner's laps run out. */
export function lapShieldActive(
  state: PublicState,
  property: PropertyState,
): boolean {
  return (
    property.shieldUntilLap !== undefined &&
    property.owner !== null &&
    getPlayer(state, property.owner).laps < property.shieldUntilLap
  );
}
/** Whether any Shield, of either rule, protects this property right now. */
export function shieldActive(
  state: PublicState,
  property: PropertyState,
): boolean {
  return property.shielded === true || lapShieldActive(state, property);
}
/** The opponent still in play with the least (or most) cash; ties keep turn order. */
export function cashRankedOpponent(
  state: PublicState,
  seat: Seat,
  most: boolean,
): Seat | undefined {
  return state.turnOrder
    .filter((other) => other !== seat)
    .map((other) => getPlayer(state, other))
    .sort(
      (a, b) =>
        (most ? b.cash - a.cash : a.cash - b.cash) ||
        state.turnOrder.indexOf(a.seat) - state.turnOrder.indexOf(b.seat),
    )[0]?.seat;
}
export function propertyOwner(state: PublicState, tile: number): Seat | null {
  return getProperty(state, tile)?.owner ?? null;
}
export function propertyInvestedValue(
  state: PublicState,
  tileIndex: number,
): number {
  const tile = getTile(tileIndex, state.config);
  if (tile && isCityTile(tile))
    return getTileInvestedValue(
      tileIndex,
      getProperty(state, tileIndex)?.level ?? 0,
      economyRule(state.config),
      boardRule(state.config),
    );
  if (tile && isResortTile(tile)) return ECONOMY.resortPrice;
  return 0;
}
/** What landing on Taxes costs this player right now. */
export function taxDue(state: PublicState, seat: Seat): number {
  const invested = getPlayer(state, seat).properties.reduce(
    (sum, tile) => sum + propertyInvestedValue(state, tile),
    0,
  );
  return Math.max(
    rules(state).minimumTax,
    Math.ceil((invested * ECONOMY.taxPercent) / 100),
  );
}
export function netWorth(state: PublicState, seat: Seat | PlayerState): number {
  const player = typeof seat === "number" ? getPlayer(state, seat) : seat;
  return (
    player.cash +
    player.properties.reduce(
      (value, tile) => value + propertyInvestedValue(state, tile),
      0,
    )
  );
}
export function resortCount(state: PublicState, seat: Seat): number {
  return state.properties.filter(
    (property) =>
      property.owner === seat &&
      getTile(property.tile, state.config)?.kind === "resort",
  ).length;
}
function ownsCountry(
  state: PublicState,
  seat: Seat,
  country: (typeof COUNTRY_IDS)[number],
): boolean {
  return getCountryCityTiles(country, state.config).every(
    (tile) => propertyOwner(state, tile.index) === seat,
  );
}
/**
 * Prototype rooms apply the single largest modifier. Reference rooms add each
 * modifier's bonus: a full country (×2) and a ×2 championship make ×3.
 */
function rentMultiplier(
  state: PublicState,
  modifiers: readonly number[],
): number {
  const economy = rules(state);
  return economy.rentModifiers === "largest"
    ? Math.max(1, ...modifiers)
    : Math.min(
        economy.maxRentMultiplier,
        modifiers.reduce((total, modifier) => total + modifier - 1, 1),
      );
}
export function propertyRent(state: PublicState, tileIndex: number): number {
  const tile = getTile(tileIndex, state.config);
  const property = getProperty(state, tileIndex);
  const rule = economyRule(state.config);
  const festival = state.festivalTiles.includes(tileIndex)
    ? CHANCE_AMOUNTS.initialHostMultiplier
    : 1;
  if (tile && isResortTile(tile)) {
    const count =
      property?.owner !== null && property?.owner !== undefined
        ? resortCount(state, property.owner)
        : 1;
    // Saves before rules version 8 pay a fourth resort like the third.
    const top = state.config.fourResortRent === true ? 4 : 3;
    const rent = getResortRent(
      Math.min(top, Math.max(1, count)) as 1 | 2 | 3 | 4,
      rule,
    );
    return resortFestivals(state.config)
      ? rent * rentMultiplier(state, [festival])
      : rent;
  }
  if (!tile || !isCityTile(tile) || !property) return 0;
  if (powerCutActive(state, property)) return 0;
  const rent = getTileBaseRent(
    tileIndex,
    property.level,
    rule,
    boardRule(state.config),
  );
  if (property.level === 5) return rent;
  const country =
    property.owner !== null && ownsCountry(state, property.owner, tile.country)
      ? CHANCE_AMOUNTS.countryMultiplier
      : 1;
  const host =
    state.championshipHost?.tile === tileIndex
      ? state.championshipHost.multiplier
      : 1;
  return rent * rentMultiplier(state, [country, host, festival]);
}
export type RentBoost = {
  readonly multiplier: number;
  readonly source: "championship" | "festival" | "country" | "combined";
};
/** Uses the same frozen stacking rule as the live rent calculation. */
export function rentBoost(
  state: PublicState,
  tileIndex: number,
): RentBoost | null {
  const tile = getTile(tileIndex, state.config);
  const property = getProperty(state, tileIndex);
  if (!tile || !property || (!isCityTile(tile) && !isResortTile(tile)))
    return null;
  if (isCityTile(tile) && property.level === 5) return null;
  if (isResortTile(tile) && !resortFestivals(state.config)) return null;
  if (powerCutActive(state, property)) return null;
  const boosts: RentBoost[] = [];
  if (isCityTile(tile) && state.championshipHost?.tile === tileIndex)
    boosts.push({
      multiplier: state.championshipHost.multiplier,
      source: "championship",
    });
  if (state.festivalTiles.includes(tileIndex))
    boosts.push({
      multiplier: CHANCE_AMOUNTS.initialHostMultiplier,
      source: "festival",
    });
  if (
    isCityTile(tile) &&
    property.owner !== null &&
    ownsCountry(state, property.owner, tile.country)
  )
    boosts.push({
      multiplier: CHANCE_AMOUNTS.countryMultiplier,
      source: "country",
    });
  if (boosts.length === 0) return null;
  if (rules(state).rentModifiers === "additive")
    return {
      multiplier: rentMultiplier(
        state,
        boosts.map((boost) => boost.multiplier),
      ),
      source: boosts.length > 1 ? "combined" : boosts[0].source,
    };
  return boosts.reduce((best, boost) =>
    best.multiplier >= boost.multiplier ? best : boost,
  );
}
/** Quote another build level without changing ownership or frozen bonuses. */
export function propertyRentAt(
  state: PublicState,
  tile: number,
  level: BuildLevel,
): number {
  return propertyRent(
    {
      ...state,
      properties: state.properties.map((property) =>
        property.tile === tile ? { ...property, level } : property,
      ),
    },
    tile,
  );
}
/** Quote the current owned city; a Hotel/legacy Landmark or a lap Shield forbids it. */
export function buyoutPrice(state: PublicState, tile: number): number | null {
  const property = getProperty(state, tile);
  return !property ||
    property.owner === null ||
    lapShieldActive(state, property)
    ? null
    : buyoutPriceAt(state, tile, property.level);
}
/** Projects a single purchase or upgrade through the same rent rules as live play. */
export function previewPropertyRent(
  state: PublicState,
  tile: number,
  seat: Seat,
  level: BuildLevel,
): number {
  const property = getProperty(state, tile);
  if (!property) return 0;
  const hostChangesOwner =
    !rules(state).championshipPersists &&
    property.owner !== seat &&
    state.championshipHost?.tile === tile;
  return propertyRent(
    {
      ...state,
      properties: state.properties.map((candidate) =>
        candidate.tile === tile
          ? { ...candidate, owner: seat, level }
          : candidate,
      ),
      championshipHost: hostChangesOwner ? null : state.championshipHost,
    },
    tile,
  );
}

/** Construction cap before checking the player's budget or stored decision cap. */
export function maxBuildLevel(
  state: PublicState,
  seat: Seat,
  tileIndex: number,
  purchasing: boolean,
): BuildLevel {
  if (getTile(tileIndex, state.config)?.kind === "resort") return 0;
  const level = getProperty(state, tileIndex)?.level ?? 0;
  if (!purchasing && level === 4) return rules(state).topLevel;
  if (directHotels(state.config)) return 4;
  // Reference rooms allow two houses before a first completed lap, then three.
  const lapped = getPlayer(state, seat).laps > 0;
  const houses = lapped ? 3 : rules(state).firstLapHouseCap;
  if (
    state.config.hotelsAllowed === false ||
    (state.config.hotelPurchaseRule === "staged-hotels" &&
      (purchasing || level < 3))
  )
    return houses;
  return lapped ? 4 : houses;
}
/**
 * Whether a forced sale is now the seller's own choice: the debt is settled
 * and the room lets them keep raising cash. Saves before rules version 14
 * close the phase the moment cash reaches zero.
 */
function optionalSale(state: PublicState, seat: Seat): boolean {
  return (
    state.config.sellBeyondDebt === true && getPlayer(state, seat).cash >= 0
  );
}
export function propertyRefund(state: PublicState, tile: number): number {
  return Math.floor(
    (propertyInvestedValue(state, tile) *
      (state.config.sellBackPercent ?? rules(state).sellBackPercent)) /
      100,
  );
}
function purchaseCost(
  state: PublicState,
  tileIndex: number,
  level: BuildLevel,
): number {
  const tile = getTile(tileIndex, state.config);
  return tile && isCityTile(tile)
    ? getTileInvestedValue(
        tileIndex,
        level,
        economyRule(state.config),
        boardRule(state.config),
      )
    : ECONOMY.resortPrice;
}
/**
 * What an opponent would pay to buy out this city at a level, or null when
 * the level (reference Hotel, prototype Landmark) or a resort is protected.
 */
export function buyoutPriceAt(
  state: PublicState,
  tileIndex: number,
  level: BuildLevel,
): number | null {
  const tile = getTile(tileIndex, state.config);
  if (!tile || !isCityTile(tile) || level >= rules(state).protectedLevel)
    return null;
  return (
    getTileInvestedValue(
      tileIndex,
      level,
      economyRule(state.config),
      boardRule(state.config),
    ) * ECONOMY.buyoutMultiplier
  );
}
/** Hosting again on the current host is free; moving the championship has a fee. */
export function championshipCost(state: PublicState, tile: number): number {
  return state.championshipHost?.tile === tile
    ? 0
    : rules(state).championshipFee;
}
/** The championship after hosting it on a tile: a prototype move restarts at ×2. */
export function nextChampionship(
  state: PublicState,
  tile: number,
): NonNullable<PublicState["championshipHost"]> {
  const economy = rules(state);
  const host = state.championshipHost;
  return {
    tile,
    multiplier:
      host && (host.tile === tile || economy.championshipPersists)
        ? Math.min(economy.maxHostMultiplier, host.multiplier + 1)
        : CHANCE_AMOUNTS.initialHostMultiplier,
  };
}
/** The rent owed after choosing at most one protection; null pays it in full. */
export function rentCardPayment(amount: number, card: KeepCard | null): number {
  return card === "Guardian Angel"
    ? 0
    : card === "Coupon"
      ? Math.ceil(amount / 2)
      : amount;
}
/** Destinations are quoted from the same rule used when opening a flight. */
export function worldTourTargets(state: PublicState, seat: Seat): number[] {
  const player = getPlayer(state, seat);
  const others = getBoard(state.config)
    .filter((tile) => tile.index !== player.position)
    .map((tile) => tile.index);
  if (!rules(state).travelToFreeProperties) return others;
  const owned = (...owners: (Seat | null)[]) =>
    others.filter(
      (tile) =>
        getProperty(state, tile) !== undefined &&
        owners.includes(propertyOwner(state, tile)),
    );
  if (worldTourRule(state.config) === "free-and-own") return owned(null, seat);
  const free = owned(null);
  return free.length > 0 ? free : owned(seat);
}
/** Tiles from one space to another going clockwise; the same space is a lap. */
function clockwiseSteps(from: number, to: number): number {
  return (to - from + BOARD_SIZE) % BOARD_SIZE || BOARD_SIZE;
}
/** The Start salary a flight to this tile collects on its clockwise route. */
export function travelSalary(
  state: PublicState,
  seat: Seat,
  tile: number,
): number {
  const position = getPlayer(state, seat).position;
  return position + clockwiseSteps(position, tile) >= BOARD_SIZE
    ? state.config.startSalary
    : 0;
}
export function actionCost(state: PublicState, action: Action): number {
  const pending = state.pending;
  if (!pending) return 0;
  switch (action.type) {
    case "Buy":
      return pending.kind === "buy"
        ? purchaseCost(state, pending.tile, action.level)
        : 0;
    case "Build":
      return pending.kind === "build"
        ? purchaseCost(state, pending.tile, action.level) -
            propertyInvestedValue(state, pending.tile)
        : 0;
    case "Buyout":
      return pending.kind === "buyout" ? pending.price : 0;
    case "PayIsland":
      return pending.kind === "island" ? pending.fee : 0;
    case "Travel":
      return pending.kind === "travel" ? pending.fee : 0;
    case "ChooseHost":
      return pending.kind === "host" ? championshipCost(state, action.tile) : 0;
    default:
      return 0;
  }
}
export function legalActions(state: PublicState, seat: Seat): Action[] {
  const pending = state.pending;
  if (
    state.status !== "active" ||
    state.pause?.kind === "paused" ||
    !pending ||
    pending.seat !== seat ||
    getPlayer(state, seat).bankrupt
  )
    return [];
  const player = getPlayer(state, seat);
  switch (pending.kind) {
    case "roll":
      return [{ type: "Roll" }];
    case "island":
      return [
        { type: "Roll" },
        ...(player.cash >= pending.fee ? [{ type: "PayIsland" as const }] : []),
        ...(player.heldCards.includes("Escape")
          ? [{ type: "UseEscapeCard" as const }]
          : []),
      ];
    case "travel":
      return player.cash >= pending.fee
        ? [
            { type: "Roll" },
            ...pending.targets.map((tile) => ({
              type: "Travel" as const,
              tile,
            })),
          ]
        : [{ type: "Roll" }];
    case "buy": {
      const actions: Action[] = [{ type: "Decline" }];
      const purchaseCap =
        state.config.hotelPurchaseRule === "staged-hotels"
          ? Math.min(
              pending.maxLevel,
              maxBuildLevel(state, seat, pending.tile, true),
            )
          : pending.maxLevel;
      for (let level = 0; level <= purchaseCap; level++)
        if (
          purchaseCost(state, pending.tile, level as BuildLevel) <= player.cash
        )
          actions.push({ type: "Buy", level: level as BuildLevel });
      return actions;
    }
    case "build": {
      const actions: Action[] = [{ type: "Decline" }];
      const current = getProperty(state, pending.tile)?.level ?? 0;
      const upgradeCap =
        state.config.hotelPurchaseRule === "staged-hotels"
          ? Math.min(
              pending.maxLevel,
              maxBuildLevel(state, seat, pending.tile, false),
            )
          : pending.maxLevel;
      for (let level = current + 1; level <= upgradeCap; level++) {
        const action: Action = { type: "Build", level: level as BuildLevel };
        if (actionCost(state, action) <= player.cash) actions.push(action);
      }
      return actions;
    }
    case "buyout":
      return player.cash >= pending.price
        ? [{ type: "Decline" }, { type: "Buyout" }]
        : [{ type: "Decline" }];
    case "rent-card":
      return [
        { type: "Decline" },
        ...pending.cards.map((card) => ({
          type: "UseRentCard" as const,
          card,
        })),
      ];
    case "host":
      return [
        // A paid championship is optional; the prototype host is mandatory.
        ...(rules(state).championshipFee > 0
          ? [{ type: "Decline" as const }]
          : []),
        ...pending.targets
          .filter((tile) => championshipCost(state, tile) <= player.cash)
          .map((tile) => ({ type: "ChooseHost" as const, tile })),
      ];
    case "card-target":
      return [
        ...(pending.card === "Land Swap" ? [{ type: "Decline" as const }] : []),
        ...pending.targets.map((tile) => ({
          type: "ChooseTarget" as const,
          tile,
        })),
      ];
    case "sell":
      // Settling the debt turns the phase optional: Decline finishes it.
      return [
        ...(optionalSale(state, seat) ? [{ type: "Decline" as const }] : []),
        ...pending.targets.map((tile) => ({ type: "Sell" as const, tile })),
      ];
  }
}
function sameAction(a: Action, b: Action): boolean {
  return (
    a.type === b.type &&
    (!("tile" in a) || ("tile" in b && a.tile === b.tile)) &&
    (!("level" in a) || ("level" in b && a.level === b.level)) &&
    (!("card" in a) || ("card" in b && a.card === b.card))
  );
}
/**
 * Whether a seat may take this action now. `legalActions` lists every single
 * choice; a grouped sale is checked against its single sales instead, because
 * its combinations are too many to list. It needs a room that lets a sale go
 * beyond the debt: elsewhere the phase must close the moment cash reaches zero.
 */
export function isLegalAction(
  state: PublicState,
  seat: Seat,
  action: Action,
): boolean {
  const actions = legalActions(state, seat);
  if (action.type !== "SellMany")
    return actions.some((candidate) => sameAction(candidate, action));
  const { tiles } = action;
  return (
    state.config.sellBeyondDebt === true &&
    tiles.length >= 2 &&
    new Set(tiles).size === tiles.length &&
    tiles.every((tile) =>
      actions.some(
        (candidate) => candidate.type === "Sell" && candidate.tile === tile,
      ),
    )
  );
}
function rankStandings(state: PublicState, winner?: Seat): Standing[] {
  const rank = (seat: Seat) => state.startingTurnOrder.indexOf(seat);
  const living = state.players
    .filter((player) => !player.bankrupt)
    .sort(
      (a, b) =>
        netWorth(state, b) - netWorth(state, a) ||
        b.cash - a.cash ||
        resortCount(state, b.seat) - resortCount(state, a.seat) ||
        rank(a.seat) - rank(b.seat),
    );
  const eliminated = [...state.eliminated]
    .reverse()
    .map((seat) => getPlayer(state, seat));
  const players = [...living, ...eliminated];
  if (winner !== undefined)
    players.sort((a, b) =>
      a.seat === winner ? -1 : b.seat === winner ? 1 : 0,
    );
  return players.map((player) => ({
    seat: player.seat,
    netWorth: netWorth(state, player),
  }));
}
function ownedCountries(state: PublicState, seat: Seat) {
  return COUNTRY_IDS.filter((country) => ownsCountry(state, seat, country));
}
/** The properties of every side of the board that belongs whole to a seat. */
function ownedLines(state: PublicState, seat: Seat): number[][] {
  const properties = getBoard(state.config).filter(
    (tile) => isCityTile(tile) || isResortTile(tile),
  );
  return [1, 2, 3, 4]
    .map((side) =>
      properties.filter((tile) => tile.side === side).map((tile) => tile.index),
    )
    .filter((line) =>
      line.every((tile) => propertyOwner(state, tile) === seat),
    );
}
/**
 * The spaces that won the match: the cities of the winner's whole countries,
 * the whole side or the beaches. The other wins come from no space at all.
 */
export function winningTiles(
  state: PublicState,
  { winner, kind }: Pick<GameResult, "winner" | "kind">,
): number[] {
  switch (kind) {
    case "triple-monopoly":
      return ownedCountries(state, winner).flatMap((country) =>
        getCountryCityTiles(country, state.config).map((tile) => tile.index),
      );
    case "line-monopoly":
      return ownedLines(state, winner).flat();
    case "resort-monopoly":
      return getBoard(state.config).flatMap((tile) =>
        isResortTile(tile) && propertyOwner(state, tile.index) === winner
          ? [tile.index]
          : [],
      );
    case "last-standing":
    case "round-limit":
    case "time-limit":
      return [];
    default: {
      const unknown: never = kind;
      return unknown;
    }
  }
}
function instantWin(state: PublicState, seat: Seat): WinKind | null {
  if (getPlayer(state, seat).bankrupt) return null;
  if (state.players.filter((player) => !player.bankrupt).length === 1)
    return "last-standing";
  if (
    state.config.tripleMonopoly !== false &&
    ownedCountries(state, seat).length >= 3
  )
    return "triple-monopoly";
  if (state.config.lineMonopoly !== false && ownedLines(state, seat).length > 0)
    return "line-monopoly";
  if (state.config.resortMonopoly !== false && resortCount(state, seat) === 4)
    return "resort-monopoly";
  return null;
}
/**
 * How long the client's 1× presentation of these events lasts. A phone used as
 * a controller also waits this long before it tells what the television shows.
 */
export function animationBudget(events: readonly GameEvent[]): number {
  return events.reduce((total, event) => {
    switch (event.type) {
      case "GameCreated":
        return (
          total +
          (event.state.config.turnOrderRule === "clockwise"
            ? DECISION_TIMING.startAnimation
            : 0)
        );
      case "DiceRolled":
        return total + DECISION_TIMING.diceAnimation;
      case "PlayerMoved": {
        // Mirrors the client: a move walks its route tile by tile, a long one
        // hops faster; only a move without a route jumps.
        const steps = Math.abs(event.steps ?? 0);
        return (
          total +
          (steps === 0
            ? DECISION_TIMING.jumpAnimation
            : Math.min(
                steps * DECISION_TIMING.stepAnimation,
                DECISION_TIMING.walkAnimation,
              ))
        );
      }
      case "SentToIsland":
        return (
          total +
          DECISION_TIMING.islandAnimation +
          (event.reason === "triple-double"
            ? DECISION_TIMING.tripleDoubleAnimation
            : 0)
        );
      case "PlayerBankrupt":
        return total + DECISION_TIMING.bankruptcyAnimation;
      case "CardDrawn":
        return total + DECISION_TIMING.cardAnimation;
      case "SalaryPaid":
      case "RentPaid":
        return total + DECISION_TIMING.moneyAnimation;
      case "MoneyTransferred":
        return (
          total +
          (event.reason === "Tax"
            ? Math.max(
                DECISION_TIMING.moneyAnimation,
                DECISION_TIMING.taxAnimation,
              )
            : DECISION_TIMING.moneyAnimation)
        );
      case "BoughtOut":
      case "PropertyBought":
      case "PropertySold":
      case "PropertyUpgraded":
        return (
          total +
          DECISION_TIMING.moneyAnimation +
          DECISION_TIMING.propertyAnimation
        );
      case "PurchaseUnaffordable":
        return total + DECISION_TIMING.noticeAnimation;
      case "CardAimed":
      case "SaleConfirmed":
        return total + DECISION_TIMING.choiceAnimation;
      case "PropertyDowngraded":
        return total + DECISION_TIMING.wreckAnimation;
      case "ChampionshipChanged":
        return total + (event.host ? DECISION_TIMING.championshipAnimation : 0);
      case "PropertiesSwapped":
      case "PowerCut":
      case "ShieldRaised":
      case "ShieldBroken":
      case "PropertyGiven":
        return total + DECISION_TIMING.propertyAnimation;
      default:
        return total;
    }
  }, 0);
}
/** A player's own time for a decision, after the animations that open it. */
export function decisionWindow(
  config: GameConfig,
  kind: PendingDecision["kind"],
): number {
  return config.decisionSeconds !== undefined
    ? config.decisionSeconds * 1_000
    : kind === "sell"
      ? DECISION_TIMING.sell
      : kind === "roll" || kind === "island" || kind === "travel"
        ? DECISION_TIMING.roll
        : DECISION_TIMING.choice;
}
/**
 * When the animations that opened the pending decision finish at 1× speed.
 * The deadline already holds that presentation budget.
 */
export function decisionOpensAt(state: PublicState): number | null {
  const pending = state.pending;
  if (!pending || state.pause?.kind === "paused") return null;
  return pending.deadline - decisionWindow(state.config, pending.kind);
}
/** Server bots wait for the full presentation, followed by their thinking pause. */
export function botDecisionAt(state: PublicState): number | null {
  const presented = decisionOpensAt(state);
  if (presented === null || !state.pending) return null;
  return (
    presented +
    (state.pending.kind === "roll" ? BOT_TIMING.roll : BOT_TIMING.choice)
  );
}
type DecisionInput = PendingDecision extends infer T
  ? T extends PendingDecision
    ? Omit<T, "deadline">
    : never
  : never;

type ResolutionContext = EngineContext & {
  readonly chanceIndex?: (range: number) => number;
};
function resolutionContext(context: EngineContext): ResolutionContext {
  return {
    ...context,
    chanceIndex:
      context.chanceEntropy === undefined
        ? undefined
        : createEntropySampler(context.chanceEntropy),
  };
}

/** An action-local resolver: all public writes go through emit/applyEvent. */
function resolver(
  initial: GameState,
  context: ResolutionContext,
  openingEvents: readonly GameEvent[] = [],
) {
  let state = initial;
  const events: GameEvent[] = [...openingEvents];
  const emit = (event: GameEvent) => {
    state = { ...state, ...applyEvent(toPublic(state), event) };
    events.push(event);
  };
  const secrets = (
    changes: Partial<
      Pick<
        GameState,
        | "rngState"
        | "deck"
        | "discard"
        | "resolutionQueue"
        | "extraRoll"
        | "turnEnded"
        | "presentedSince"
      >
    >,
  ) => {
    state = { ...state, ...changes };
  };
  const prepend = (...tasks: ResolutionTask[]) =>
    secrets({ resolutionQueue: [...tasks, ...state.resolutionQueue] });
  const open = (decision: DecisionInput) => {
    emit({
      type: "DecisionOpened",
      pending: {
        ...decision,
        deadline:
          context.now +
          decisionWindow(state.config, decision.kind) +
          animationBudget(events),
      } as PendingDecision,
    });
    secrets({ presentedSince: context.now });
  };
  /** An ownership change clears a prototype host; a reference host stays put. */
  const clearHost = (tiles: readonly number[]) => {
    if (
      !rules(state).championshipPersists &&
      state.championshipHost &&
      tiles.includes(state.championshipHost.tile)
    )
      emit({ type: "ChampionshipChanged", host: null });
  };
  const checkWins = (): boolean => {
    const order = [
      state.activeSeat,
      ...state.startingTurnOrder.slice(
        state.startingTurnOrder.indexOf(state.activeSeat) + 1,
      ),
      ...state.startingTurnOrder.slice(
        0,
        state.startingTurnOrder.indexOf(state.activeSeat),
      ),
    ];
    for (const seat of order) {
      const kind = instantWin(state, seat);
      if (kind) {
        emit({
          type: "GameOver",
          winner: seat,
          kind,
          standings: rankStandings(state, seat),
        });
        secrets({ resolutionQueue: [], extraRoll: false });
        return true;
      }
    }
    return false;
  };
  const bankrupt = (
    seat: Seat,
    creditor: Seat | null,
    debt?: { readonly owed: number; readonly paid: number },
  ) => {
    const player = getPlayer(state, seat);
    clearHost(player.properties);
    secrets({ discard: [...state.discard, ...player.heldCards] });
    emit({
      type: "PlayerBankrupt",
      seat,
      creditor,
      writtenOff: Math.max(0, -player.cash),
      ...(debt ? { debt } : {}),
      turnOrder: state.turnOrder.filter((candidate) => candidate !== seat),
      roundSeatsRemaining: state.roundSeatsRemaining.filter(
        (candidate) => candidate !== seat,
      ),
    });
  };
  /** What a player could pay at most: their cash and every property sold. */
  const assets = (player: PlayerState) =>
    player.properties.reduce(
      (sum, tile) => sum + propertyRefund(state, tile),
      player.cash,
    );
  const insolvency = (seat: Seat, creditor: Seat | null) => {
    const player = getPlayer(state, seat);
    if (player.bankrupt || player.cash >= 0) return;
    if (assets(player) < 0 || player.properties.length === 0)
      bankrupt(seat, creditor);
    else open({ kind: "sell", seat, targets: player.properties, creditor });
  };
  const payment = (
    from: Seat,
    to: Seat | null,
    amount: number,
    reason: string,
    tile?: number,
  ) => {
    if (getPlayer(state, from).bankrupt || amount === 0) return;
    if (to !== null && getPlayer(state, to).bankrupt) to = null;
    if (
      state.config.giftCanBankrupt === false &&
      ["Birthday", "Charity", "Patron"].includes(reason)
    )
      amount = Math.min(amount, Math.max(0, getPlayer(state, from).cash));
    // Another player never gets more than the debtor is worth. The bank buys back
    // the properties for it, which is what `writtenOff` then records.
    const owed = amount;
    if (to !== null && state.config.debtLimitedToAssets === true)
      amount = Math.min(amount, Math.max(0, assets(getPlayer(state, from))));
    if (amount > 0 || amount === owed) {
      if (tile !== undefined && to !== null)
        emit({ type: "RentPaid", seat: from, owner: to, tile, amount });
      else emit({ type: "MoneyTransferred", from, to, amount, reason });
    }
    if (amount < owed) bankrupt(from, to, { owed, paid: amount });
    else insolvency(from, to);
  };
  /** Reference flights reach unowned and own properties; see WorldTourRule. */
  const travelTargets = (player: PlayerState): number[] => {
    return worldTourTargets(state, player.seat);
  };
  const startDecision = (again?: ExtraRollReason) => {
    const player = getPlayer(state, state.activeSeat);
    if (player.onIsland)
      open({
        kind: "island",
        seat: player.seat,
        fee: rules(state).islandReleaseFee,
      });
    else if (player.travelPending)
      open({
        kind: "travel",
        seat: player.seat,
        fee: ECONOMY.worldTourFee,
        targets: travelTargets(player),
      });
    else
      open({
        kind: "roll",
        seat: player.seat,
        ...(again === undefined ? {} : { again }),
      });
  };
  const endTurn = () => {
    if (checkWins()) return;
    if (
      state.extraRoll &&
      !state.turnEnded &&
      !getPlayer(state, state.activeSeat).bankrupt
    ) {
      secrets({ extraRoll: false });
      emit({ type: "TurnPhaseChanged", phase: "roll" });
      startDecision(extraRollReason(state));
      return;
    }
    let remaining = state.roundSeatsRemaining.filter(
      (seat) => seat !== state.activeSeat && !getPlayer(state, seat).bankrupt,
    );
    const completedRound = remaining.length === 0;
    if (
      completedRound &&
      state.config.timeLimitMinutes !== null &&
      state.round >= state.config.roundLimit
    ) {
      const standings = rankStandings(state);
      emit({
        type: "GameOver",
        winner: standings[0].seat,
        kind: "round-limit",
        standings,
      });
      return;
    }
    if (completedRound) remaining = [...state.turnOrder];
    const index = state.startingTurnOrder.indexOf(state.activeSeat);
    const clockwise = [
      ...state.startingTurnOrder.slice(index + 1),
      ...state.startingTurnOrder.slice(0, index + 1),
    ];
    const activeSeat = clockwise.find((seat) => remaining.includes(seat));
    if (activeSeat === undefined)
      throw new Error("No next player in an active game");
    emit({
      type: "TurnAdvanced",
      activeSeat,
      round: state.round + Number(completedRound),
      roundSeatsRemaining: remaining,
    });
    secrets({ extraRoll: false, turnEnded: false });
    startDecision();
  };
  const move = (seat: Seat, steps: number) => {
    const player = getPlayer(state, seat);
    const absolute = player.position + steps;
    const crossings = steps > 0 ? Math.floor(absolute / BOARD_SIZE) : 0;
    const position = ((absolute % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
    emit({
      type: "PlayerMoved",
      seat,
      from: player.position,
      position,
      steps,
      laps: player.laps + crossings,
    });
    if (crossings > 0) {
      // A clockwise landing exactly on Start pays its crossing at the bonus
      // rate; any earlier crossing on the same move stays at the flat salary.
      const landed =
        position === 0 && (state.config.startLandingBonus ?? false);
      const amount =
        state.config.startSalary * (crossings - (landed ? 1 : 0)) +
        (landed ? startLandingSalary(state.config.startSalary) : 0);
      emit({
        type: "SalaryPaid",
        seat,
        amount,
        cash: player.cash + amount,
      });
    }
  };
  const moveTo = (seat: Seat, target: number) => {
    move(seat, clockwiseSteps(getPlayer(state, seat).position, target));
  };
  const roll = (seat: Seat, power?: number) => {
    const player = getPlayer(state, seat);
    let dice = context.dice;
    if (!dice) {
      const a = nextRandom(state.rngState);
      const b = nextRandom(a.state);
      secrets({ rngState: b.state });
      dice = [Math.floor(a.value * 6) + 1, Math.floor(b.value * 6) + 1];
    }
    const isDouble = dice[0] === dice[1];
    const isEscapeRoll = player.onIsland;
    emit({
      type: "DiceRolled",
      seat,
      dice,
      isDouble,
      purpose: isEscapeRoll ? "escape" : "move",
      ...(power === undefined ? {} : { power }),
    });
    emit({ type: "TurnPhaseChanged", phase: "resolve" });
    if (isEscapeRoll && !isDouble) {
      const islandTurns = player.islandTurns + 1;
      emit({ type: "IslandEscapeFailed", seat, islandTurns });
      if (islandTurns >= rules(state).islandMaxFailedEscapes)
        emit({ type: "LeftIsland", seat, method: "released" });
      secrets({ extraRoll: false, turnEnded: true });
      prepend({ kind: "finish" });
    } else if (
      !isEscapeRoll &&
      isDouble &&
      state.config.tripleDoubleToIsland !== false &&
      state.doublesInTurn >= ECONOMY.doublesToIsland
    ) {
      emit({ type: "SentToIsland", seat, reason: "triple-double" });
      secrets({ extraRoll: false, turnEnded: true });
      prepend({ kind: "finish" });
    } else {
      if (isEscapeRoll) emit({ type: "LeftIsland", seat, method: "doubles" });
      secrets({
        extraRoll:
          !isEscapeRoll && isDouble && state.config.extraRollOnDouble !== false,
        turnEnded: false,
      });
      move(seat, dice[0] + dice[1]);
      prepend({ kind: "landing", seat }, { kind: "finish" });
    }
  };
  /** Own cities below the Landmark: hosts and Contractor targets. */
  const eligibleOwnCities = (seat: Seat) =>
    state.properties.filter(
      (property) =>
        property.owner === seat &&
        getTile(property.tile, state.config)?.kind === "city" &&
        property.level < 5,
    );
  /** Own cities a free level can still raise: Contractor and Patron. */
  const upgradeTargets = (seat: Seat) => {
    const cap =
      getPlayer(state, seat).laps > 0 || directHotels(state.config)
        ? Math.min(4, cityTopLevel(state.config))
        : rules(state).firstLapHouseCap;
    return eligibleOwnCities(seat)
      .filter((property) => property.level < cap)
      .map((property) => property.tile);
  };
  /** A card's own die: live entropy, or the seeded sequence in simulations. */
  const rollDie = () => {
    if (context.chanceIndex) return context.chanceIndex(6) + 1;
    const next = nextRandom(state.rngState);
    secrets({ rngState: next.state });
    return Math.floor(next.value * 6) + 1;
  };
  const chance = (seat: Seat) => {
    if (state.deck.length === 0) {
      if (context.chanceIndex) {
        secrets({ deck: state.discard, discard: [] });
      } else {
        const reshuffled = shuffle(state.discard, state.rngState);
        secrets({
          deck: reshuffled.items,
          discard: [],
          rngState: reshuffled.state,
        });
      }
    }
    if (state.deck.length === 0) return;
    // Selecting anew makes even a saved seeded deck unpredictable in live play.
    const index = context.chanceIndex?.(state.deck.length) ?? 0;
    const card = state.deck[index];
    if (!card) return;
    secrets({
      deck: [...state.deck.slice(0, index), ...state.deck.slice(index + 1)],
    });
    const keep =
      card === "Guardian Angel" || card === "Coupon" || card === "Escape";
    const kept =
      keep && !getPlayer(state, seat).heldCards.includes(card as KeepCard);
    const reworked = chanceRule(state.config) === "reworked";
    // The card shows its die, so the roll happens with the draw.
    const roll =
      card === "Tailwind" || (reworked && card === "Detour")
        ? rollDie()
        : undefined;
    emit({
      type: "CardDrawn",
      seat,
      card,
      kept,
      ...(roll === undefined ? {} : { roll }),
    });
    if (kept) return;
    secrets({ discard: [...state.discard, card] });
    /** A helpful card asks for its target; without one, the bank makes up for it. */
    const aim = (
      targetCard: TargetCard,
      targets: readonly number[],
      sourceTile?: number,
    ) => {
      if (targets.length)
        open({
          kind: "card-target",
          seat,
          card: targetCard,
          targets,
          ...(sourceTile === undefined ? {} : { sourceTile }),
        });
      else if (state.config.unusableCardPay === true)
        emit({
          type: "MoneyTransferred",
          from: null,
          to: seat,
          amount: CHANCE_AMOUNTS.unusableCard,
          reason: UNUSABLE_CARD,
        });
    };
    /** An attack can only aim at a property that no lap Shield protects. */
    const exposed = (property: PropertyState) =>
      property.owner !== null &&
      property.owner !== seat &&
      !lapShieldActive(state, property);
    const relocate = (target: number) => {
      secrets({ extraRoll: false });
      moveTo(seat, target);
      prepend({ kind: "landing", seat });
    };
    switch (card) {
      case "Grand Tour":
        relocate(0);
        break;
      case "Stranded":
        emit({ type: "SentToIsland", seat, reason: "card" });
        secrets({ turnEnded: true, extraRoll: false });
        break;
      case "Jet Set":
        relocate(24);
        break;
      case "Stadium Call":
        relocate(16);
        break;
      case "Windfall":
        emit({
          type: "MoneyTransferred",
          from: null,
          to: seat,
          amount: CHANCE_AMOUNTS.windfall,
          reason: card,
        });
        break;
      case "Parking Fine":
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount: CHANCE_AMOUNTS.fine,
          reason: card,
        });
        break;
      case "Birthday":
        prepend(
          ...state.turnOrder
            .filter((other) => other !== seat)
            .map((from) => ({
              kind: "payment" as const,
              from,
              to: seat,
              amount: CHANCE_AMOUNTS.birthday,
              reason: card,
            })),
        );
        break;
      case "Audit":
        if (reworked) {
          const tax = getBoard(state.config).find(
            (tile) => tile.kind === "tax",
          );
          if (tax) relocate(tax.index);
          break;
        }
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount: Math.ceil(
            (Math.max(0, getPlayer(state, seat).cash) *
              CHANCE_AMOUNTS.auditPercent) /
              100,
          ),
          reason: card,
        });
        break;
      case "Earthquake": {
        const targets = state.properties
          .filter(
            (property) =>
              exposed(property) &&
              property.level > 0 &&
              property.level < 5 &&
              getTile(property.tile, state.config)?.kind === "city",
          )
          .map((property) => property.tile);
        aim(card, targets);
        break;
      }
      case "Land Swap": {
        // Protected cities (Landmarks, reference Hotels) never change hands.
        const swappable = (property: PropertyState) =>
          getTile(property.tile, state.config)?.kind === "city" &&
          property.level < rules(state).protectedLevel;
        const price = (tile: number) => landPrice(state, tile);
        const own = state.properties
          .filter((property) => property.owner === seat && swappable(property))
          .sort((a, b) => price(a.tile) - price(b.tile) || a.tile - b.tile)[0];
        const targets = own
          ? state.properties
              .filter(
                (property) =>
                  exposed(property) &&
                  swappable(property) &&
                  price(property.tile) <= price(own.tile),
              )
              .map((property) => property.tile)
          : [];
        aim(card, targets, own?.tile);
        break;
      }
      case "Detour":
      case "Tailwind":
        secrets({ extraRoll: false });
        move(
          seat,
          (card === "Detour" ? -1 : 1) * (roll ?? CHANCE_AMOUNTS.detourSteps),
        );
        prepend({ kind: "landing", seat });
        break;
      case "Power Cut": {
        const targets = state.properties
          .filter(
            (property) =>
              exposed(property) &&
              getTile(property.tile, state.config)?.kind === "city" &&
              !powerCutActive(state, property),
          )
          .map((property) => property.tile);
        aim(card, targets);
        break;
      }
      case "Contractor":
      case "Patron":
        aim(card, upgradeTargets(seat));
        break;
      case "Forced Sale":
      case "Shield":
        // Forced Sale hits any opponent property; Shield guards one of yours.
        aim(
          card,
          state.properties
            .filter((property) =>
              card === "Forced Sale"
                ? exposed(property)
                : property.owner === seat && !shieldActive(state, property),
            )
            .map((property) => property.tile),
        );
        break;
      case "Gift": {
        // A bad card: with no city below the Hotel to give away, nobody pays.
        const targets = state.properties
          .filter(
            (property) =>
              property.owner === seat &&
              getTile(property.tile, state.config)?.kind === "city" &&
              property.level < rules(state).protectedLevel,
          )
          .map((property) => property.tile);
        if (targets.length) open({ kind: "card-target", seat, card, targets });
        break;
      }
      case "Fan Trip":
        // Off to whoever hosts the championship, to pay its rent there.
        if (state.championshipHost) relocate(state.championshipHost.tile);
        break;
      case "Roll Again":
        secrets({ extraRoll: true });
        break;
      case "Rescue Boat":
        for (const player of state.players)
          if (player.onIsland)
            emit({ type: "LeftIsland", seat: player.seat, method: "card" });
        break;
      case "Escape":
        break;
      case "Charity": {
        const poorest = cashRankedOpponent(state, seat, false);
        if (poorest !== undefined)
          prepend({
            kind: "payment",
            from: seat,
            to: poorest,
            amount: CHANCE_AMOUNTS.charity,
            reason: card,
          });
        break;
      }
      case "Guardian Angel":
      case "Coupon":
        break;
    }
  };
  /** Opens a build decision on an own city that can still rise. */
  const offerBuild = (seat: Seat, tileIndex: number) => {
    const property = getProperty(state, tileIndex);
    if (
      getTile(tileIndex, state.config)?.kind !== "city" ||
      property?.owner !== seat ||
      property.level >= 5
    )
      return;
    const maxLevel = maxBuildLevel(state, seat, tileIndex, false);
    if (property.level < maxLevel)
      open({ kind: "build", seat, tile: tileIndex, maxLevel });
  };
  const landing = (seat: Seat) => {
    const player = getPlayer(state, seat);
    if (player.bankrupt) return;
    const tile = getTile(player.position, state.config);
    if (!tile) throw new Error("Invalid board tile");
    switch (tile.kind) {
      case "city":
      case "resort": {
        const property = getProperty(state, tile.index);
        if (!property) throw new Error("Missing property state");
        if (property.owner === null) {
          // Without the cash for even the land, everyone sees why nothing opens.
          const price = purchaseCost(state, tile.index, 0);
          if (player.cash < price)
            emit({
              type: "PurchaseUnaffordable",
              seat,
              tile: tile.index,
              purchase: "buy",
              price,
            });
          else
            open({
              kind: "buy",
              seat,
              tile: tile.index,
              maxLevel: maxBuildLevel(state, seat, tile.index, true),
            });
        } else if (property.owner === seat) {
          offerBuild(seat, tile.index);
        } else {
          const amount = propertyRent(state, tile.index);
          prepend({ kind: "buyout", seat, tile: tile.index });
          const cards = player.heldCards.filter(
            (card): card is RentCard => card !== "Escape",
          );
          if (cards.length > 0 && amount > 0)
            open({
              kind: "rent-card",
              seat,
              tile: tile.index,
              owner: property.owner,
              amount,
              cards,
            });
          else
            prepend({
              kind: "rent",
              from: seat,
              to: property.owner,
              amount,
              tile: tile.index,
            });
        }
        break;
      }
      case "island":
        emit({ type: "SentToIsland", seat, reason: "tile" });
        secrets({ extraRoll: false, turnEnded: true });
        break;
      case "world-tour":
        emit({ type: "TravelOptionChanged", seat, available: true });
        secrets({ extraRoll: false, turnEnded: true });
        break;
      case "championship": {
        const targets = eligibleOwnCities(seat)
          .map((property) => property.tile)
          .filter((tile) => championshipCost(state, tile) <= player.cash);
        if (targets.length) open({ kind: "host", seat, targets });
        break;
      }
      case "tax":
        prepend({
          kind: "payment",
          from: seat,
          to: null,
          amount: taxDue(state, seat),
          reason: "Tax",
        });
        break;
      case "chance":
        chance(seat);
        break;
      case "start":
        // One extra roll at most: a double on the same move adds nothing.
        if (state.config.startExtraRoll === true && seat === state.activeSeat)
          secrets({ extraRoll: true });
        break;
    }
  };
  const drain = () => {
    let count = 0;
    while (
      state.status === "active" &&
      state.pending === null &&
      state.resolutionQueue.length > 0
    ) {
      if (++count > 100)
        throw new Error("Resolution task loop exceeded safety bound");
      const task = state.resolutionQueue[0];
      secrets({ resolutionQueue: state.resolutionQueue.slice(1) });
      switch (task.kind) {
        case "landing":
          landing(task.seat);
          break;
        case "payment":
          payment(task.from, task.to, task.amount, task.reason);
          break;
        case "rent":
          payment(task.from, task.to, task.amount, "Rent", task.tile);
          break;
        case "buyout": {
          const property = getProperty(state, task.tile);
          if (
            !getPlayer(state, task.seat).bankrupt &&
            property &&
            property.owner !== null &&
            property.owner !== task.seat &&
            property.level < rules(state).protectedLevel &&
            getTile(task.tile, state.config)?.kind === "city"
          ) {
            // No offer, and no "too expensive" notice, while a Shield protects it.
            const price = buyoutPrice(state, task.tile);
            if (price !== null && getPlayer(state, task.seat).cash >= price)
              open({ kind: "buyout", seat: task.seat, tile: task.tile, price });
            else if (price !== null)
              emit({
                type: "PurchaseUnaffordable",
                seat: task.seat,
                tile: task.tile,
                purchase: "buyout",
                price,
              });
          }
          break;
        }
        case "improve":
          if (!getPlayer(state, task.seat).bankrupt)
            offerBuild(task.seat, task.tile);
          break;
        case "wins":
          checkWins();
          break;
        case "finish":
          endTurn();
          break;
      }
    }
  };
  const act = (seat: Seat, action: Action) => {
    const pending = state.pending;
    if (!pending) throw new Error("Action requires a decision");
    emit({ type: "DecisionClosed" });
    switch (action.type) {
      case "Roll":
        if (getPlayer(state, seat).travelPending)
          emit({ type: "TravelOptionChanged", seat, available: false });
        roll(seat, action.power);
        break;
      case "PayIsland":
        if (pending.kind === "island")
          payment(seat, null, pending.fee, "Island release");
        emit({ type: "LeftIsland", seat, method: "paid" });
        startDecision();
        break;
      case "UseEscapeCard":
        emit({ type: "CardUsed", seat, card: "Escape" });
        secrets({ discard: [...state.discard, "Escape"] });
        emit({ type: "LeftIsland", seat, method: "card" });
        startDecision();
        break;
      case "Travel":
        if (pending.kind === "travel")
          payment(seat, null, pending.fee, "World Tour");
        emit({ type: "TravelOptionChanged", seat, available: false });
        emit({ type: "TurnPhaseChanged", phase: "resolve" });
        secrets({ extraRoll: false, turnEnded: false });
        moveTo(seat, action.tile);
        prepend({ kind: "landing", seat }, { kind: "finish" });
        break;
      case "Buy":
        if (pending.kind === "buy") {
          emit({
            type: "PropertyBought",
            seat,
            tile: pending.tile,
            level: action.level,
            amount: purchaseCost(state, pending.tile, action.level),
          });
          prepend({ kind: "wins" });
        }
        break;
      case "Build":
        if (pending.kind === "build") {
          const amount =
            purchaseCost(state, pending.tile, action.level) -
            propertyInvestedValue(state, pending.tile);
          if (action.level === 5) clearHost([pending.tile]);
          emit({
            type: "PropertyUpgraded",
            seat,
            tile: pending.tile,
            level: action.level,
            amount,
            free: false,
          });
        }
        break;
      case "Buyout":
        if (pending.kind === "buyout") {
          const owner = propertyOwner(state, pending.tile);
          if (owner === null) throw new Error("Buyout requires owner");
          clearHost([pending.tile]);
          emit({
            type: "BoughtOut",
            seat,
            previousOwner: owner,
            tile: pending.tile,
            amount: pending.price,
          });
          prepend(
            { kind: "wins" },
            ...(state.config.buildAfterBuyout === true
              ? [{ kind: "improve" as const, seat, tile: pending.tile }]
              : []),
          );
        }
        break;
      case "Sell":
      case "SellMany":
        if (pending.kind === "sell") {
          const tiles = action.type === "Sell" ? [action.tile] : action.tiles;
          emit({
            type: "SaleConfirmed",
            seat,
            creditor: pending.creditor,
            tiles,
            amount: tiles.reduce(
              (sum, tile) => sum + propertyRefund(state, tile),
              0,
            ),
          });
          for (const tile of tiles) {
            const amount = propertyRefund(state, tile);
            clearHost([tile]);
            emit({ type: "PropertySold", seat, tile, amount });
          }
          // Once for the whole group, so it opens a single next decision.
          insolvency(seat, pending.creditor);
          // A settled seller keeps the phase until they decline it.
          if (state.pending === null) {
            const player = getPlayer(state, seat);
            if (optionalSale(state, seat) && player.properties.length > 0)
              open({
                kind: "sell",
                seat,
                targets: player.properties,
                creditor: pending.creditor,
              });
            else prepend({ kind: "wins" });
          }
        }
        break;
      case "ChooseHost": {
        const host = nextChampionship(state, action.tile);
        const fee = championshipCost(state, action.tile);
        if (fee > 0) payment(seat, null, fee, "Championship");
        emit({ type: "ChampionshipChanged", host });
        break;
      }
      case "ChooseTarget":
        if (pending.kind === "card-target") {
          const property = getProperty(state, action.tile);
          if (!property) throw new Error("Card target requires property");
          const tile = action.tile;
          emit({ type: "CardAimed", seat, card: pending.card, tile });
          if (SHIELDED_CARDS.includes(pending.card) && property.shielded)
            emit({ type: "ShieldBroken", seat, tile });
          else if (pending.card === "Earthquake")
            emit({
              type: "PropertyDowngraded",
              tile: action.tile,
              level: (property.level - 1) as BuildLevel,
            });
          else if (pending.card === "Power Cut" && property.owner !== null)
            emit({
              type: "PowerCut",
              seat,
              tile: action.tile,
              untilLap:
                getPlayer(state, property.owner).laps +
                powerCutLaps(state.config),
            });
          else if (pending.card === "Forced Sale" && property.owner !== null) {
            // A Hotel loses its top level instead of the whole city.
            const owner = property.owner;
            if (property.level >= 4) {
              const level = (property.level - 1) as BuildLevel;
              const refund =
                propertyRefund(state, tile) -
                propertyRefund(
                  {
                    ...state,
                    properties: state.properties.map((entry) =>
                      entry.tile === tile ? { ...entry, level } : entry,
                    ),
                  },
                  tile,
                );
              emit({ type: "PropertyDowngraded", tile, level });
              if (refund > 0)
                emit({
                  type: "MoneyTransferred",
                  from: null,
                  to: owner,
                  amount: refund,
                  reason: pending.card,
                });
            } else {
              clearHost([tile]);
              emit({
                type: "PropertySold",
                seat: owner,
                tile,
                amount: propertyRefund(state, tile),
              });
            }
          } else if (pending.card === "Shield")
            emit({
              type: "ShieldRaised",
              seat,
              tile,
              ...(shieldRule(state.config) === "laps"
                ? {
                    untilLap:
                      getPlayer(state, seat).laps + CHANCE_AMOUNTS.shieldLaps,
                  }
                : {}),
            });
          else if (pending.card === "Gift") {
            const to = cashRankedOpponent(state, seat, false);
            if (to !== undefined) {
              clearHost([tile]);
              emit({ type: "PropertyGiven", seat, to, tile });
              prepend({ kind: "wins" });
            }
          } else if (pending.card === "Patron") {
            // The richest opponent pays the bank for your next level.
            const payer = cashRankedOpponent(state, seat, true);
            const level = (property.level + 1) as BuildLevel;
            const cost =
              purchaseCost(state, tile, level) -
              propertyInvestedValue(state, tile);
            emit({
              type: "PropertyUpgraded",
              seat,
              tile,
              level,
              amount: 0,
              free: true,
            });
            if (payer !== undefined)
              prepend({
                kind: "payment",
                from: payer,
                to: null,
                amount: cost,
                reason: pending.card,
              });
          } else if (pending.card === "Contractor")
            emit({
              type: "PropertyUpgraded",
              seat,
              tile: action.tile,
              level: (property.level + 1) as BuildLevel,
              amount: 0,
              free: true,
            });
          else if (
            pending.sourceTile !== undefined &&
            property.owner !== null
          ) {
            clearHost([action.tile, pending.sourceTile]);
            emit({
              type: "PropertiesSwapped",
              seat,
              otherSeat: property.owner,
              tile: pending.sourceTile,
              otherTile: action.tile,
            });
            prepend({ kind: "wins" });
          }
        }
        break;
      case "UseRentCard":
        if (pending.kind === "rent-card") {
          emit({ type: "CardUsed", seat, card: action.card });
          secrets({ discard: [...state.discard, action.card] });
          prepend({
            kind: "rent",
            from: seat,
            to: pending.owner,
            amount: rentCardPayment(pending.amount, action.card),
            tile: pending.tile,
          });
        }
        break;
      case "Decline":
        // Only a settled seller may decline a sale; the phase ends here.
        if (pending.kind === "sell") prepend({ kind: "wins" });
        if (pending.kind === "rent-card")
          prepend({
            kind: "rent",
            from: seat,
            to: pending.owner,
            amount: rentCardPayment(pending.amount, null),
            tile: pending.tile,
          });
        break;
    }
    drain();
  };
  return { act, startDecision, result: () => ({ state, events }) };
}
/** Read when the extra roll opens, from where the pawn stopped and why. */
function extraRollReason(state: PublicState): ExtraRollReason {
  const position = getPlayer(state, state.activeSeat).position;
  const kind = getTile(position, state.config)?.kind;
  if (kind === "start" && state.config.startExtraRoll === true) return "start";
  // The Roll Again card leaves its drawer on the Chance space.
  return kind === "chance" &&
    state.lastCard?.seat === state.activeSeat &&
    state.lastCard.card === "Roll Again"
    ? "card"
    : "double";
}
function landPrice(state: PublicState, tileIndex: number): number {
  const tile = getTile(tileIndex, state.config);
  return tile && isCityTile(tile)
    ? getTileLandPrice(
        tileIndex,
        economyRule(state.config),
        boardRule(state.config),
      )
    : ECONOMY.resortPrice;
}

function pauseChanged(
  state: GameState,
  pause: PublicState["pause"],
  pauseCooldownUntil = state.pauseCooldownUntil,
): CreateGameResult {
  const event: GameEvent = { type: "PauseChanged", pause, pauseCooldownUntil };
  return {
    state: { ...state, ...applyEvent(toPublic(state), event) },
    events: [event],
  };
}
/** Expire just the vote, without rolling dice or applying a player's decision. */
export function expirePauseVote(
  state: GameState,
  now: number,
): CreateGameResult {
  return state.status === "active" &&
    state.pause?.kind === "vote" &&
    now >= state.pause.deadline
    ? pauseChanged(state, null)
    : { state, events: [] };
}
/**
 * Every player is gone: the match waits for them as it was when the last one
 * left, whether they agreed to a pause or not. Any of them can resume it.
 */
export function pauseUnattended(
  state: GameState,
  leftAt: number,
): CreateGameResult {
  const player = state.players.find(
    (candidate) => candidate.control === "human" && !candidate.bankrupt,
  );
  // Whatever happened after that departure was played before the pause.
  const startedAt = Math.max(leftAt, state.presentedSince ?? 0);
  if (
    state.status !== "active" ||
    state.pause?.kind === "paused" ||
    !player ||
    // Its time was up before: such a match ends, it does not wait.
    (state.matchDeadline !== null && startedAt >= state.matchDeadline)
  )
    return { state, events: [] };
  const vote = state.pause;
  return pauseChanged(state, {
    kind: "paused",
    requestedBy: player.seat,
    startedAt,
    unattended: true,
    ...(vote && startedAt < vote.deadline ? { vote } : {}),
  });
}
/**
 * One of them is back before anybody could miss them: the match goes on by
 * itself, and so does the vote that their departure interrupted. A pause that
 * players asked for stays.
 */
export function resumeUnattended(
  state: GameState,
  seat: Seat,
  now: number,
): CreateGameResult {
  const { pause } = state;
  if (
    state.status !== "active" ||
    pause?.kind !== "paused" ||
    !pause.unattended ||
    now < pause.startedAt
  )
    return { state, events: [] };
  const resumed = resumeAt(state, pause.startedAt, seat, now);
  if (!pause.vote) return resumed;
  const voting = pauseChanged(resumed.state, {
    ...pause.vote,
    deadline: pause.vote.deadline + now - pause.startedAt,
  });
  return {
    state: voting.state,
    events: [...resumed.events, ...voting.events],
  };
}
/** Ends a pause, and gives back all the time that it took. */
function resumeAt(
  state: GameState,
  pausedAt: number,
  seat: Seat,
  now: number,
): CreateGameResult {
  const duration = now - pausedAt;
  const { pending } = state;
  // The screens play again, from its beginning, the event a pause cut short:
  // at most all they had shown, or the longest event. That time comes back, so
  // no choice opens on a clock already running. A bot waits for it like a
  // player, or the next human's choice would start late.
  const cutShort =
    pending !== null &&
    pausedAt < pending.deadline - decisionWindow(state.config, pending.kind);
  const replay = cutShort
    ? Math.min(
        pausedAt - (state.presentedSince ?? 0),
        DECISION_TIMING.cardAnimation,
      )
    : 0;
  const event: GameEvent = {
    type: "GameResumed",
    seat,
    pending: pending && {
      ...pending,
      deadline: pending.deadline + duration + replay,
    },
    matchDeadline:
      state.matchDeadline === null ? null : state.matchDeadline + duration,
  };
  return {
    state: {
      ...state,
      ...applyEvent(toPublic(state), event),
      presentedSince: now,
    },
    events: [event],
  };
}
function applyPauseAction(
  state: GameState,
  seat: Seat,
  action: Extract<
    Action,
    { type: "RequestPause" | "VotePause" | "ResumeGame" }
  >,
  context: ResolutionContext,
): ApplyActionResult {
  const humanSeats = state.players
    .filter(
      (player) =>
        !player.bankrupt &&
        (context.pauseSeats === undefined
          ? player.control === "human"
          : context.pauseSeats.includes(player.seat)),
    )
    .map((player) => player.seat);
  const reject = (message: string): ApplyActionResult => ({
    ok: false,
    error: { code: "illegal-action", message },
  });
  if (!humanSeats.includes(seat))
    return reject("Only a human player still in the game can pause or resume");
  if (action.type === "ResumeGame") {
    if (state.pause?.kind !== "paused") return reject("The game is not paused");
    const { startedAt } = state.pause;
    if (context.now < startedAt) return reject("Invalid resume time");
    return { ok: true, ...resumeAt(state, startedAt, seat, context.now) };
  }
  if (state.pause?.kind === "paused")
    return {
      ok: false,
      error: { code: "game-paused", message: "The game is paused" },
    };
  if (state.matchDeadline !== null && context.now >= state.matchDeadline)
    return { ok: true, ...finishOnTime(state, context) };
  if (state.pending && context.now >= state.pending.deadline)
    return reject("The current decision has expired");
  if (action.type === "RequestPause") {
    if (state.pause !== null)
      return reject("A pause vote is already in progress");
    if (humanSeats.length === 1)
      return {
        ok: true,
        ...pauseChanged(state, {
          kind: "paused",
          requestedBy: seat,
          startedAt: context.now,
        }),
      };
    if (context.now < state.pauseCooldownUntil)
      return {
        ok: false,
        error: {
          code: "pause-cooldown",
          message: "Wait before requesting another pause",
        },
      };
    return {
      ok: true,
      ...pauseChanged(
        state,
        {
          kind: "vote",
          requestedBy: seat,
          requiredSeats: humanSeats,
          acceptedSeats: [seat],
          deadline: context.now + PAUSE_TIMING.vote,
        },
        context.now + PAUSE_TIMING.cooldown,
      ),
    };
  }
  const vote = state.pause;
  if (vote?.kind !== "vote" || context.now >= vote.deadline)
    return reject("There is no open pause vote");
  if (!vote.requiredSeats.includes(seat))
    return reject("This player is not part of the pause vote");
  if (vote.acceptedSeats.includes(seat))
    return reject("This player has already voted");
  if (!action.accept) return { ok: true, ...pauseChanged(state, null) };
  const acceptedSeats = [...vote.acceptedSeats, seat];
  return {
    ok: true,
    ...pauseChanged(
      state,
      vote.requiredSeats.every((required) => acceptedSeats.includes(required))
        ? {
            kind: "paused",
            requestedBy: vote.requestedBy,
            startedAt: context.now,
          }
        : { ...vote, acceptedSeats },
    ),
  };
}
export function applyAction(
  state: GameState,
  seat: Seat,
  action: Action,
  context: EngineContext,
): ApplyActionResult {
  return applyActionWithContext(
    state,
    seat,
    action,
    resolutionContext(context),
  );
}
function applyActionWithContext(
  state: GameState,
  seat: Seat,
  action: Action,
  context: ResolutionContext,
): ApplyActionResult {
  if (state.status !== "active")
    return {
      ok: false,
      error: { code: "game-over", message: "The game is over" },
    };
  if (!Number.isFinite(context.now))
    return {
      ok: false,
      error: { code: "illegal-action", message: "Invalid action time" },
    };
  if (
    action.type === "RequestPause" ||
    action.type === "VotePause" ||
    action.type === "ResumeGame"
  )
    return applyPauseAction(state, seat, action, context);
  if (state.pause?.kind === "paused")
    return {
      ok: false,
      error: { code: "game-paused", message: "The game is paused" },
    };
  if (state.pending?.seat !== seat)
    return {
      ok: false,
      error: {
        code: "not-active-seat",
        message: "It is not this seat's decision",
      },
    };
  if (state.matchDeadline !== null && context.now >= state.matchDeadline)
    return { ok: true, ...finishOnTime(state, context) };
  if (
    action.type === "Roll" &&
    context.dice !== undefined &&
    (context.dice.length !== 2 ||
      context.dice.some((die) => !Number.isInteger(die) || die < 1 || die > 6))
  )
    return {
      ok: false,
      error: {
        code: "invalid-dice",
        message: "Dice must be two integers from 1 to 6",
      },
    };
  if (
    action.type === "Roll" &&
    action.power !== undefined &&
    (!Number.isInteger(action.power) || action.power < 1 || action.power > 100)
  )
    return {
      ok: false,
      error: {
        code: "illegal-action",
        message: "The power of a throw is an integer from 1 to 100",
      },
    };
  if (!isLegalAction(state, seat, action))
    return {
      ok: false,
      error: {
        code: "illegal-action",
        message: "This action is not legal for the current decision",
      },
    };
  const resolved = resolver(state, context);
  resolved.act(seat, action);
  const result = resolved.result();
  if (
    result.state.pause?.kind === "vote" &&
    result.state.pause.requiredSeats.some(
      (required) => getPlayer(result.state, required).bankrupt,
    )
  ) {
    const cancelled = pauseChanged(result.state, null);
    return {
      ok: true,
      state: cancelled.state,
      events: [...result.events, ...cancelled.events],
    };
  }
  return { ok: true, ...result };
}
function bestRentTarget(
  state: PublicState,
  targets: readonly number[],
): number {
  return [...targets].sort(
    (a, b) => propertyRent(state, b) - propertyRent(state, a) || a - b,
  )[0];
}
function nextRentIncrease(state: PublicState, tileIndex: number): number {
  const property = getProperty(state, tileIndex);
  const rule = economyRule(state.config);
  return getTile(tileIndex, state.config)?.kind === "city" &&
    property &&
    property.level < Math.min(4, cityTopLevel(state.config))
    ? getTileBaseRent(
        tileIndex,
        (property.level + 1) as BuildLevel,
        rule,
        boardRule(state.config),
      ) -
        getTileBaseRent(
          tileIndex,
          property.level,
          rule,
          boardRule(state.config),
        )
    : 0;
}
function timeoutAction(state: PublicState): Action {
  const pending = state.pending;
  if (!pending) return { type: "Roll" };
  switch (pending.kind) {
    case "roll":
    case "island":
    case "travel":
      return { type: "Roll" };
    case "buy":
    case "build":
    case "buyout":
    case "rent-card":
      return { type: "Decline" };
    case "host": {
      // A paid championship is optional: renew your own host for free, never
      // spend on a move by default.
      if (rules(state).championshipFee === 0)
        return {
          type: "ChooseHost",
          tile: bestRentTarget(state, pending.targets),
        };
      const current = state.championshipHost?.tile;
      return current !== undefined && pending.targets.includes(current)
        ? { type: "ChooseHost", tile: current }
        : { type: "Decline" };
    }
    case "card-target": {
      if (pending.card === "Land Swap") return { type: "Decline" };
      const targets = pending.targets;
      // Attacks prefer an unshielded property; a Gift gives the cheapest city.
      const exposed = targets.filter(
        (tile) => !getProperty(state, tile)?.shielded,
      );
      return {
        type: "ChooseTarget",
        tile:
          pending.card === "Gift"
            ? [...targets].sort(
                (a, b) =>
                  propertyInvestedValue(state, a) -
                    propertyInvestedValue(state, b) || a - b,
              )[0]
            : pending.card === "Contractor" || pending.card === "Patron"
              ? [...targets].sort(
                  (a, b) =>
                    nextRentIncrease(state, b) - nextRentIncrease(state, a) ||
                    a - b,
                )[0]
              : bestRentTarget(
                  state,
                  SHIELDED_CARDS.includes(pending.card) && exposed.length
                    ? exposed
                    : targets,
                ),
      };
    }
    case "sell":
      // An expired optional sale ends the phase instead of liquidating more.
      if (optionalSale(state, pending.seat)) return { type: "Decline" };
      return {
        type: "Sell",
        tile: [...pending.targets].sort(
          (a, b) =>
            propertyRefund(state, a) - propertyRefund(state, b) || a - b,
        )[0],
      };
  }
}
function finishOnTime(
  state: GameState,
  context: ResolutionContext,
): CreateGameResult {
  // Complete the already-earned landing before ranking; never start a fresh roll.
  let settled = state;
  const events: GameEvent[] = [];
  for (
    let count = 0;
    settled.status === "active" &&
    settled.pending &&
    !["roll", "island", "travel"].includes(settled.pending.kind);
    count++
  ) {
    if (count > 100)
      throw new Error("Deadline settlement exceeded safety bound");
    const result = applyActionWithContext(
      settled,
      settled.pending.seat,
      timeoutAction(settled),
      { ...context, now: (state.matchDeadline ?? state.startedAt) - 1 },
    );
    if (!result.ok)
      throw new Error(`Deadline settlement failed: ${result.error.message}`);
    settled = result.state;
    events.push(...result.events);
  }
  if (settled.status === "finished") return { state: settled, events };
  const standings = rankStandings(settled);
  const event: GameEvent = {
    type: "GameOver",
    winner: standings[0].seat,
    kind: "time-limit",
    standings,
  };
  return {
    state: {
      ...settled,
      ...applyEvent(toPublic(settled), event),
      resolutionQueue: [],
      extraRoll: false,
    },
    events: [...events, event],
  };
}
export function applyTimeout(
  state: GameState,
  input: EngineContext,
): CreateGameResult {
  const context = resolutionContext(input);
  if (state.status !== "active" || state.pause?.kind === "paused")
    return { state, events: [] };
  const expiredVote = expirePauseVote(state, context.now);
  state = expiredVote.state;
  if (state.matchDeadline !== null && context.now >= state.matchDeadline) {
    const finished = finishOnTime(state, context);
    return {
      state: finished.state,
      events: [...expiredVote.events, ...finished.events],
    };
  }
  if (!state.pending || context.now < state.pending.deadline)
    return expiredVote;
  const events: GameEvent[] = [...expiredVote.events];
  let next = state;
  const forcedSell = state.pending.kind === "sell";
  do {
    const pending = next.pending;
    if (!pending) break;
    const applied = applyActionWithContext(
      next,
      pending.seat,
      timeoutAction(next),
      context,
    );
    if (!applied.ok)
      throw new Error(`Invalid timeout action: ${applied.error.message}`);
    next = applied.state;
    events.push(...applied.events);
  } while (
    forcedSell &&
    next.pending?.kind === "sell" &&
    next.pending.seat === state.pending.seat
  );
  return { state: next, events };
}
/**
 * Hands a seat to another controller during a match, as when someone who
 * joined late takes a server bot's place. The seat keeps its cash, cities,
 * position, cards and turn; only its name and control change. A person who
 * takes over in the middle of the bot's choice gets that decision's whole
 * window, counted from now (or from the resume, if the game is paused).
 */
export function changeControl(
  state: GameState,
  seat: Seat,
  control: "human" | "bot",
  now: number,
  name?: string,
): ApplyActionResult {
  if (state.status !== "active")
    return {
      ok: false,
      error: { code: "game-over", message: "The game has ended" },
    };
  const player = state.players.find((candidate) => candidate.seat === seat);
  if (!player || player.bankrupt)
    return {
      ok: false,
      error: {
        code: "illegal-action",
        message: "Only a player still in the game can change control",
      },
    };
  if (name !== undefined && name.trim().length === 0)
    return {
      ok: false,
      error: { code: "illegal-action", message: "A player needs a name" },
    };
  const event: GameEvent = {
    type: "PlayerControlChanged",
    seat,
    control,
    ...(name === undefined ? {} : { name }),
  };
  const events: GameEvent[] = [event];
  const pending = state.pending;
  if (control === "human" && pending?.seat === seat) {
    const clock = state.pause?.kind === "paused" ? state.pause.startedAt : now;
    const deadline = clock + decisionWindow(state.config, pending.kind);
    if (deadline > pending.deadline)
      events.push({
        type: "DecisionOpened",
        pending: { ...pending, deadline },
      });
  }
  return {
    ok: true,
    state: { ...state, ...events.reduce(applyEvent, toPublic(state)) },
    events,
  };
}
function acquiredState(
  state: PublicState,
  tile: number,
  seat: Seat | null,
): PublicState {
  const owner = propertyOwner(state, tile);
  if (owner === seat) return state;
  // Follow real ownership cleanup: transfer restores power and drops a shield.
  let acquired: PublicState;
  if (seat === null) {
    if (owner === null) return state;
    acquired = applyEvent(state, {
      type: "PropertySold",
      seat: owner,
      tile,
      amount: 0,
    });
  } else {
    acquired = applyEvent(state, {
      type: "PropertyGiven",
      seat: owner ?? seat,
      to: seat,
      tile,
    });
  }
  return {
    ...acquired,
    championshipHost:
      !rules(state).championshipPersists &&
      state.championshipHost?.tile === tile
        ? null
        : state.championshipHost,
  };
}

/** A short public-state heuristic, not a search of future dice or Chance cards. */
function botHoldingsValue(state: PublicState, seat: Seat): number {
  if (instantWin(state, seat)) return BOT_POLICY.winningValue;
  const player = getPlayer(state, seat);
  const collections = COUNTRY_IDS.reduce((value, country) => {
    const cities = getCountryCityTiles(country, state.config);
    const owned = cities.filter(
      (city) => propertyOwner(state, city.index) === seat,
    ).length;
    return (
      value +
      (owned === cities.length ? BOT_POLICY.collectionValue : 0) +
      Math.max(0, owned - 1) * BOT_POLICY.collectionProgressValue
    );
  }, 0);
  return (
    collections +
    player.properties.reduce(
      (value, tile) =>
        value +
        propertyInvestedValue(state, tile) +
        propertyRent(state, tile) * BOT_POLICY.rentHorizon,
      0,
    )
  );
}

function acquisitionValue(
  state: PublicState,
  tile: number,
  seat: Seat,
): number {
  const acquired = acquiredState(state, tile, seat);
  if (instantWin(acquired, seat)) return BOT_POLICY.winningValue;
  const without = acquiredState(state, tile, null);
  const blocks = state.players.some(
    (player) =>
      player.seat !== seat &&
      !player.bankrupt &&
      instantWin(acquiredState(state, tile, player.seat), player.seat),
  );
  return (
    botHoldingsValue(acquired, seat) -
    botHoldingsValue(without, seat) +
    (blocks ? BOT_POLICY.winningValue / 2 : 0)
  );
}

function hardSwapTarget(
  state: PublicState,
  seat: Seat,
  actions: readonly Action[],
): Action {
  const pending = state.pending;
  if (pending?.kind !== "card-target" || pending.sourceTile === undefined)
    return { type: "Decline" };
  let best: Action = { type: "Decline" };
  let bestValue = 0;
  for (const action of actions) {
    if (action.type !== "ChooseTarget") continue;
    const target = getProperty(state, action.tile);
    if (!target || target.owner === null || target.shielded) continue;
    const beforeSwap =
      !rules(state).championshipPersists &&
      state.championshipHost !== null &&
      [pending.sourceTile, action.tile].includes(state.championshipHost.tile)
        ? { ...state, championshipHost: null }
        : state;
    const swapped = applyEvent(beforeSwap, {
      type: "PropertiesSwapped",
      seat,
      otherSeat: target.owner,
      tile: pending.sourceTile,
      otherTile: action.tile,
    });
    // The active seat wins first if the swap completes two instant conditions.
    if (instantWin(swapped, seat)) return action;
    if (instantWin(swapped, target.owner)) continue;
    const value =
      botHoldingsValue(swapped, seat) -
      botHoldingsValue(state, seat) -
      (botHoldingsValue(swapped, target.owner) -
        botHoldingsValue(state, target.owner));
    if (value > bestValue) {
      bestValue = value;
      best = action;
    }
  }
  return best;
}

function botReserve(state: PublicState, seat: Seat): number {
  const position = getPlayer(state, seat).position;
  let exposure = 0;
  for (let first = 1; first <= 6; first++) {
    for (let second = 1; second <= 6; second++) {
      const tile = (position + first + second) % BOARD_SIZE;
      const owner = propertyOwner(state, tile);
      if (owner !== null && owner !== seat)
        exposure += propertyRent(state, tile);
    }
  }
  return Math.max(
    rules(state).islandReleaseFee,
    Math.ceil((exposure * BOT_POLICY.threatHorizon) / 36),
  );
}

/**
 * What a bot sells for its debt, the least useful property first. Where the room
 * takes several at once it confirms them all together, the same ones as one by
 * one, so the table reads a single sale.
 */
function botSale(state: PublicState, seat: Seat, hard: boolean): Action {
  const tiles: number[] = [];
  let left = state;
  for (;;) {
    const { cash, properties } = getPlayer(left, seat);
    if (tiles.length > 0 && (cash >= 0 || properties.length === 0)) break;
    const refund = (tile: number) => propertyRefund(left, tile);
    const loss = (tile: number) =>
      hard
        ? acquisitionValue(left, tile, seat) / Math.max(1, refund(tile))
        : refund(tile);
    const tile = [...properties].sort((a, b) => loss(a) - loss(b) || a - b)[0];
    tiles.push(tile);
    if (state.config.sellBeyondDebt !== true) break;
    left = applyEvent(left, {
      type: "PropertySold",
      seat,
      tile,
      amount: refund(tile),
    });
  }
  return tiles.length === 1
    ? { type: "Sell", tile: tiles[0] }
    : { type: "SellMany", tiles };
}
export function botAction(
  state: PublicState,
  seat: Seat,
  difficulty: BotDifficulty = getPlayer(state, seat).botDifficulty ??
    state.config.botDifficulty ??
    "medium",
): Action {
  const actions = legalActions(state, seat);
  if (actions.length === 0) throw new RangeError("Bot has no legal decision");
  const pending = state.pending;
  if (!pending) return actions[0];
  const cash = getPlayer(state, seat).cash;
  // Public, reproducible lapses leave Easy close to the ordinary Medium policy.
  const easyLapse =
    difficulty === "easy" &&
    "tile" in pending &&
    (state.round + seat + pending.tile) % BOT_POLICY.easyLapsePeriod === 0;
  switch (pending.kind) {
    case "island":
      return (
        actions.find((action) => action.type === "UseEscapeCard") ??
        actions.find(
          (action) => action.type === "PayIsland" && cash > pending.fee * 3,
        ) ??
        actions[0]
      );
    case "travel": {
      const travel = actions
        .filter(
          (action): action is Extract<Action, { type: "Travel" }> =>
            action.type === "Travel",
        )
        .filter(
          (action) =>
            difficulty !== "hard" ||
            (propertyOwner(state, action.tile) === seat
              ? nextRentIncrease(state, action.tile) > 0
              : cash +
                  travelSalary(state, seat, action.tile) -
                  ECONOMY.worldTourFee >=
                landPrice(state, action.tile)),
        )
        .sort((a, b) => {
          const score = (tile: number) =>
            difficulty === "hard"
              ? propertyOwner(state, tile) === null
                ? acquisitionValue(state, tile, seat)
                : nextRentIncrease(state, tile)
              : propertyOwner(state, tile) === null && getProperty(state, tile)
                ? landPrice(state, tile) +
                  (getTile(tile, state.config)?.kind === "resort"
                    ? ECONOMY.resortPrice
                    : 0)
                : propertyOwner(state, tile) === seat
                  ? nextRentIncrease(state, tile)
                  : -propertyRent(state, tile);
          return score(b.tile) - score(a.tile) || a.tile - b.tile;
        });
      return (difficulty === "hard" || cash > ECONOMY.worldTourFee * 4) &&
        travel.length
        ? travel[0]
        : actions[0];
    }
    case "buy":
    case "build": {
      const builds = actions.filter(
        (action) => action.type === "Buy" || action.type === "Build",
      );
      const economy = rules(state);
      const reserve =
        difficulty === "hard"
          ? botReserve(state, seat)
          : economy.islandReleaseFee;
      const winningPurchase =
        difficulty === "hard" &&
        pending.kind === "buy" &&
        instantWin(acquiredState(state, pending.tile, seat), seat) !== null;
      const affordable = builds.filter(
        (action) =>
          cash - actionCost(state, action) >= (winningPurchase ? 0 : reserve),
      );
      const selected = [...affordable]
        .reverse()
        .find(
          (action) =>
            action.type !== "Build" ||
            action.level < 5 ||
            cash >= actionCost(state, action) * 3,
        );
      if (easyLapse && selected && selected.level > 0)
        return (
          affordable.find(
            (action) =>
              action.type === selected.type &&
              action.level === selected.level - 1,
          ) ?? { type: "Decline" }
        );
      return selected ?? { type: "Decline" };
    }
    case "buyout":
      if (difficulty === "hard")
        return actions.some((action) => action.type === "Buyout") &&
          (instantWin(acquiredState(state, pending.tile, seat), seat) !==
            null ||
            (cash - pending.price >= botReserve(state, seat) &&
              acquisitionValue(state, pending.tile, seat) >= pending.price))
          ? { type: "Buyout" }
          : { type: "Decline" };
      return !easyLapse &&
        cash - pending.price >= rules(state).islandReleaseFee &&
        pending.price <= cash / 2
        ? { type: "Buyout" }
        : { type: "Decline" };
    case "rent-card":
      return {
        type: "UseRentCard",
        card: pending.cards.includes("Guardian Angel")
          ? "Guardian Angel"
          : "Coupon",
      };
    case "host": {
      const best = bestRentTarget(state, pending.targets);
      const fee = championshipCost(state, best);
      // Free renewals always; a paid move only with a comfortable reserve.
      return fee === 0 || cash - fee >= rules(state).islandReleaseFee * 2
        ? { type: "ChooseHost", tile: best }
        : timeoutAction(state);
    }
    case "sell":
      return optionalSale(state, seat)
        ? { type: "Decline" }
        : botSale(state, seat, difficulty === "hard");
    case "card-target":
      if (difficulty === "hard" && pending.card === "Land Swap")
        return hardSwapTarget(state, seat, actions);
      if (difficulty === "hard" && pending.card === "Gift") {
        const recipient = cashRankedOpponent(state, seat, false);
        if (recipient !== undefined)
          return {
            type: "ChooseTarget",
            tile: [...pending.targets].sort((a, b) => {
              const loss = (tile: number) =>
                acquisitionValue(state, tile, seat) +
                acquisitionValue(state, tile, recipient);
              return loss(a) - loss(b) || a - b;
            })[0],
          };
      }
      return pending.card === "Land Swap"
        ? (actions.find(
            (action) =>
              action.type === "ChooseTarget" &&
              !getProperty(state, action.tile)?.shielded,
          ) ??
            actions.find((action) => action.type === "ChooseTarget") ??
            actions[0])
        : timeoutAction(state);
    case "roll":
      return actions[0];
  }
}
export function createGame(
  config: GameConfig,
  seats: readonly SeatInfo[],
  seed: number,
  context: EngineContext,
): CreateGameResult {
  if (config.gameId.length === 0) throw new RangeError("A game ID is required");
  if (!Number.isSafeInteger(config.startingCash) || config.startingCash < 0)
    throw new RangeError("Starting cash must be a non-negative integer");
  if (!Number.isSafeInteger(config.startSalary) || config.startSalary < 0)
    throw new RangeError("Start salary must be a non-negative integer");
  if (!Number.isInteger(config.roundLimit) || config.roundLimit < 1)
    throw new RangeError("Round limit must be a positive integer");
  if (
    config.botDifficulty !== undefined &&
    !["easy", "medium", "hard"].includes(config.botDifficulty)
  )
    throw new RangeError("Unsupported bot difficulty");
  if (
    config.decisionSeconds !== undefined &&
    (!Number.isInteger(config.decisionSeconds) || config.decisionSeconds < 1)
  )
    throw new RangeError("Decision time must be a positive integer");
  if (
    config.timeLimitMinutes !== undefined &&
    config.timeLimitMinutes !== null &&
    (!Number.isFinite(config.timeLimitMinutes) || config.timeLimitMinutes <= 0)
  )
    throw new RangeError("Time limit must be positive");
  if (
    config.festivalCount !== undefined &&
    (!Number.isInteger(config.festivalCount) ||
      config.festivalCount < 0 ||
      config.festivalCount > 20)
  )
    throw new RangeError("Festival count must be from 0 to 20");
  if (
    config.resortFestivals !== undefined &&
    typeof config.resortFestivals !== "boolean"
  )
    throw new RangeError("Resort festival rule must be a boolean");
  if (
    config.hotelPurchaseRule !== undefined &&
    !["staged-hotels", "legacy-lap"].includes(config.hotelPurchaseRule)
  )
    throw new RangeError("Unsupported hotel purchase rule");
  if (
    config.economyRule !== undefined &&
    !["reference", "prototype"].includes(config.economyRule)
  )
    throw new RangeError("Unsupported economy rule");
  if (
    config.boardRule !== undefined &&
    !["country", "legacy"].includes(config.boardRule)
  )
    throw new RangeError("Unsupported board rule");
  if (
    config.worldTourRule !== undefined &&
    !["free-and-own", "free-first"].includes(config.worldTourRule)
  )
    throw new RangeError("Unsupported World Tour rule");
  for (const marker of [config.fourResortRent, config.buildAfterBuyout])
    if (marker !== undefined && typeof marker !== "boolean")
      throw new RangeError("Unsupported rules version 8 marker");
  if (config.escapeCard !== undefined && typeof config.escapeCard !== "boolean")
    throw new RangeError("Escape card rule must be a boolean");
  if (
    config.sellBeyondDebt !== undefined &&
    typeof config.sellBeyondDebt !== "boolean"
  )
    throw new RangeError("Extra sale rule must be a boolean");
  if (
    config.debtLimitedToAssets !== undefined &&
    typeof config.debtLimitedToAssets !== "boolean"
  )
    throw new RangeError("Limited debt rule must be a boolean");
  if (
    config.startLandingBonus !== undefined &&
    typeof config.startLandingBonus !== "boolean"
  )
    throw new RangeError("Start landing bonus rule must be a boolean");
  if (
    config.startExtraRoll !== undefined &&
    typeof config.startExtraRoll !== "boolean"
  )
    throw new RangeError("Start extra roll rule must be a boolean");
  if (
    config.powerCutLaps !== undefined &&
    config.powerCutLaps !== CHANCE_AMOUNTS.powerCutLaps &&
    config.powerCutLaps !== CHANCE_AMOUNTS.originalPowerCutLaps
  )
    throw new RangeError("Power Cut must last one or three laps");
  if (
    config.shieldRule !== undefined &&
    !["laps", "one-attack"].includes(config.shieldRule)
  )
    throw new RangeError("Unsupported Shield rule");
  if (
    config.unusableCardPay !== undefined &&
    typeof config.unusableCardPay !== "boolean"
  )
    throw new RangeError("Unusable card rule must be a boolean");
  if (
    config.hotelsAllowed !== undefined &&
    typeof config.hotelsAllowed !== "boolean"
  )
    throw new RangeError("Hotel option must be a boolean");
  if (
    config.chanceRule !== undefined &&
    !["reworked", "original"].includes(config.chanceRule)
  )
    throw new RangeError("Unsupported Chance rule");
  if (
    config.turnOrderRule !== undefined &&
    !["clockwise", "shuffled"].includes(config.turnOrderRule)
  )
    throw new RangeError("Unsupported turn order rule");
  const turnOrderRule = config.turnOrderRule ?? "clockwise";
  if (
    config.festivalDistribution !== undefined &&
    !["spread", "random"].includes(config.festivalDistribution)
  )
    throw new RangeError("Unsupported festival distribution rule");
  const festivalDistribution = config.festivalDistribution ?? "spread";
  const chances = config.chanceRule ?? "reworked";
  if (
    config.sellBackPercent !== undefined &&
    config.sellBackPercent !== 50 &&
    config.sellBackPercent !== 100
  )
    throw new RangeError("Sell-back percentage must be 50 or 100");
  const economy = ruleEconomy(config.economyRule ?? "reference");
  const board = getBoard(config.boardRule ?? "country");
  if (!Number.isFinite(context.now))
    throw new RangeError("Game time must be finite");
  if (
    seats.length < ECONOMY.minimumPlayers ||
    seats.length > ECONOMY.maximumPlayers
  )
    throw new RangeError(
      `A game requires ${ECONOMY.minimumPlayers} to ${ECONOMY.maximumPlayers} seats`,
    );
  if (new Set(seats.map((seat) => seat.playerId)).size !== seats.length)
    throw new RangeError("Every seat must have a unique player ID");
  if (
    seats.some((seat) => seat.playerId.length === 0 || seat.name.length === 0)
  )
    throw new RangeError("Every seat must have a player ID and name");
  if (
    seats.some(
      (seat) =>
        seat.botDifficulty !== undefined &&
        !["easy", "medium", "hard"].includes(seat.botDifficulty),
    )
  )
    throw new RangeError("Unsupported seat bot difficulty");
  const tableSeats = seats.map((seat, index) => seat.seat ?? index);
  if (
    tableSeats.some(
      (seat) =>
        !Number.isInteger(seat) || seat < 0 || seat >= ECONOMY.maximumPlayers,
    ) ||
    new Set(tableSeats).size !== tableSeats.length
  )
    throw new RangeError(
      `Every player needs a unique table seat from 0 to ${ECONOMY.maximumPlayers - 1}`,
    );
  const players: PlayerState[] = seats
    .map((seat, index) => ({
      playerId: seat.playerId,
      name: seat.name,
      control: seat.control,
      ...(seat.control === "bot"
        ? {
            botDifficulty:
              seat.botDifficulty ?? config.botDifficulty ?? "medium",
          }
        : {}),
      seat: tableSeats[index] as Seat,
      cash: config.startingCash,
      position: 0,
      laps: 0,
      onIsland: false,
      islandTurns: 0,
      bankrupt: false,
      properties: [],
      heldCards: [],
      travelPending: false,
    }))
    .sort((a, b) => a.seat - b.seat);
  const occupiedSeats = players.map((player) => player.seat);
  const order = shuffle(occupiedSeats, seed);
  // Four places read 0, 1, 2, 3 around the table; the others sit in between.
  const table = TABLE_ORDER.filter((seat) => occupiedSeats.includes(seat));
  const startingIndex = table.indexOf(order.items[0]);
  const turnOrder =
    turnOrderRule === "shuffled"
      ? order.items
      : [...table.slice(startingIndex), ...table.slice(0, startingIndex)];
  const deck = shuffle(
    chanceDeck({
      chanceRule: chances,
      escapeCard: config.escapeCard ?? true,
    }),
    order.state,
  );
  const festivals = selectInitialFestivals(
    board.filter(
      (tile): tile is CityTile | ResortTile =>
        isCityTile(tile) ||
        (config.resortFestivals === true && isResortTile(tile)),
    ),
    config.festivalCount ?? 0,
    deck.state,
    festivalDistribution,
  );
  const publicState: PublicState = {
    gameId: config.gameId,
    config: {
      ...config,
      resortFestivals: config.resortFestivals ?? false,
      festivalDistribution,
      hotelPurchaseRule: config.hotelPurchaseRule ?? "staged-hotels",
      economyRule: config.economyRule ?? "reference",
      boardRule: config.boardRule ?? "country",
      worldTourRule: config.worldTourRule ?? "free-and-own",
      fourResortRent: config.fourResortRent ?? true,
      buildAfterBuyout: config.buildAfterBuyout ?? true,
      escapeCard: config.escapeCard ?? true,
      startLandingBonus: config.startLandingBonus ?? true,
      startExtraRoll: config.startExtraRoll ?? true,
      chanceRule: chances,
      powerCutLaps: config.powerCutLaps ?? CHANCE_AMOUNTS.powerCutLaps,
      shieldRule: config.shieldRule ?? "laps",
      unusableCardPay: config.unusableCardPay ?? true,
      turnOrderRule,
      sellBackPercent: config.sellBackPercent ?? economy.sellBackPercent,
      sellBeyondDebt: config.sellBeyondDebt ?? true,
      debtLimitedToAssets: config.debtLimitedToAssets ?? true,
    },
    players,
    properties: board
      .filter((tile) => isCityTile(tile) || isResortTile(tile))
      .map((tile) => ({ tile: tile.index, owner: null, level: 0 })),
    turnOrder,
    startingTurnOrder: turnOrder,
    roundSeatsRemaining: turnOrder,
    eliminated: [],
    activeSeat: turnOrder[0],
    round: 1,
    phase: "roll",
    doublesInTurn: 0,
    pending: null,
    pause: null,
    pauseCooldownUntil: 0,
    lastRoll: null,
    lastCard: null,
    bankLedger: 0,
    bankReceived: 0,
    bankPaidOut: 0,
    championshipHost: null,
    status: "active",
    result: null,
    startedAt: context.now,
    matchDeadline:
      config.timeLimitMinutes !== undefined && config.timeLimitMinutes !== null
        ? context.now + config.timeLimitMinutes * 60_000
        : null,
    festivalTiles: festivals.items,
  };
  const state: GameState = {
    ...publicState,
    rngState: festivals.state,
    deck: deck.items,
    discard: [],
    resolutionQueue: [],
    extraRoll: false,
    turnEnded: false,
  };
  const resolved = resolver(state, resolutionContext(context), [
    { type: "GameCreated", state: toPublic(state) },
  ]);
  resolved.startDecision();
  const result = resolved.result();
  return {
    state: result.state,
    events: [{ type: "GameCreated", state: toPublic(result.state) }],
  };
}
