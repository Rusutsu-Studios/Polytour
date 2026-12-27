import { SEATS } from "../../shared/board/index.js";
import type { GameEvent, PublicState } from "../../shared/engine/index.js";
import type { ServerMessage } from "../../shared/protocol/index.js";
import {
  LinkKeySchema,
  PawnSchema,
  RoomConfigSchema,
  SeatSchema,
} from "../../shared/protocol/index.js";
import { RoomDiagnosticsSchema } from "../../shared/protocol/room-diagnostics.js";
import { z } from "../../shared/protocol/zod.js";

const seat = SeatSchema;
const botDifficulty = z.enum(["easy", "medium", "hard"]);
const tile = z.number().int().min(0).max(31);
const integer = z.number().int();
const powerCutLaps = z.union([z.literal(1), z.literal(3)]);
const shieldRule = z.enum(["laps", "one-attack"]);
const pause = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("vote"),
      requestedBy: seat,
      requiredSeats: z.array(seat).min(2).max(SEATS.length),
      acceptedSeats: z.array(seat).min(1).max(SEATS.length),
      deadline: integer.nonnegative(),
    }),
    z.object({
      kind: z.literal("paused"),
      requestedBy: seat,
      startedAt: integer.nonnegative(),
      unattended: z.literal(true).optional(),
    }),
  ])
  .nullable();
const pending = z
  .object({
    kind: z.enum([
      "roll",
      "island",
      "travel",
      "buy",
      "build",
      "buyout",
      "rent-card",
      "host",
      "card-target",
      "sell",
    ]),
    seat,
    deadline: z.number(),
  })
  .passthrough()
  .nullable();
const publicState = z.object({
  gameId: z.string(),
  config: z
    .object({
      gameId: z.string(),
      startingCash: integer,
      startSalary: integer,
      roundLimit: integer,
      resortFestivals: z.boolean().optional(),
      escapeCard: z.boolean().optional(),
      startLandingBonus: z.boolean().optional(),
      startExtraRoll: z.boolean().optional(),
      debtLimitedToAssets: z.boolean().optional(),
      powerCutLaps: powerCutLaps.optional(),
      shieldRule: shieldRule.optional(),
      unusableCardPay: z.boolean().optional(),
      hotelsAllowed: z.boolean().optional(),
      botDifficulty: botDifficulty.optional(),
      turnOrderRule: z.enum(["clockwise", "shuffled"]).optional(),
      festivalDistribution: z.enum(["spread", "random"]).optional(),
    })
    .passthrough(),
  players: z.array(
    z.object({
      playerId: z.string(),
      name: z.string(),
      seat,
      control: z.enum(["human", "bot"]),
      botDifficulty: botDifficulty.optional(),
      cash: integer,
      position: tile,
      laps: integer,
      onIsland: z.boolean(),
      bankrupt: z.boolean(),
      islandTurns: integer,
      properties: z.array(tile),
      heldCards: z.array(z.enum(["Guardian Angel", "Coupon", "Escape"])),
      travelPending: z.boolean(),
    }),
  ),
  properties: z.array(
    z.object({
      tile,
      owner: seat.nullable(),
      level: integer.min(0).max(5),
      powerCutUntilLap: integer.optional(),
      shielded: z.literal(true).optional(),
      shieldUntilLap: integer.optional(),
    }),
  ),
  turnOrder: z.array(seat),
  startingTurnOrder: z.array(seat),
  roundSeatsRemaining: z.array(seat),
  eliminated: z.array(seat),
  activeSeat: seat,
  round: integer,
  phase: z.enum(["roll", "resolve"]),
  doublesInTurn: integer,
  pending,
  lastRoll: z
    .object({
      seat,
      dice: z.tuple([integer.min(1).max(6), integer.min(1).max(6)]),
    })
    .nullable(),
  lastCard: z.object({ seat, card: z.string() }).nullable(),
  bankLedger: integer,
  bankReceived: integer.min(0),
  bankPaidOut: integer.min(0),
  championshipHost: z.object({ tile, multiplier: integer }).nullable(),
  festivalTiles: z.array(tile),
  matchDeadline: z.number().nullable(),
  status: z.enum(["active", "finished"]),
  result: z
    .object({
      winner: seat,
      kind: z.string(),
      standings: z.array(z.object({ seat, netWorth: integer })),
    })
    .nullable(),
  startedAt: z.number(),
  pause,
  pauseCooldownUntil: integer.nonnegative(),
});
const state = z.custom<PublicState>(
  (value) => publicState.safeParse(value).success,
);
const eventTypes = new Set([
  "GameCreated",
  "DiceRolled",
  "PlayerMoved",
  "SalaryPaid",
  "TurnPhaseChanged",
  "TurnAdvanced",
  "SentToIsland",
  "IslandEscapeFailed",
  "LeftIsland",
  "GameOver",
  "DecisionOpened",
  "DecisionClosed",
  "TravelOptionChanged",
  "PropertyBought",
  "PropertyUpgraded",
  "PropertySold",
  "BoughtOut",
  "PurchaseUnaffordable",
  "RentPaid",
  "MoneyTransferred",
  "ChampionshipChanged",
  "CardDrawn",
  "CardUsed",
  "CardAimed",
  "SaleConfirmed",
  "PropertyDowngraded",
  "PropertiesSwapped",
  "PowerCut",
  "ShieldRaised",
  "ShieldBroken",
  "PropertyGiven",
  "PlayerBankrupt",
  "PlayerControlChanged",
  "PauseChanged",
  "GameResumed",
]);
const event = z.custom<GameEvent>((value) => {
  if (
    typeof value !== "object" ||
    value === null ||
    !("type" in value) ||
    typeof value.type !== "string" ||
    !eventTypes.has(value.type)
  )
    return false;
  if (value.type === "GameCreated")
    return "state" in value && publicState.safeParse(value.state).success;
  if (value.type === "PauseChanged")
    return z
      .object({ pause, pauseCooldownUntil: integer.nonnegative() })
      .safeParse(value).success;
  if (value.type === "GameResumed")
    return z
      .object({ seat, pending, matchDeadline: z.number().nullable() })
      .safeParse(value).success;
  if ("seat" in value && !seat.safeParse(value.seat).success) return false;
  if ("tile" in value && !tile.safeParse(value.tile).success) return false;
  if (value.type === "DiceRolled")
    return z
      .object({
        dice: z.tuple([integer.min(1).max(6), integer.min(1).max(6)]),
        power: integer.min(1).max(100).optional(),
      })
      .safeParse(value).success;
  if (value.type === "ShieldRaised")
    return z.object({ untilLap: integer.optional() }).safeParse(value).success;
  if (value.type === "SaleConfirmed")
    return z
      .object({
        creditor: seat.nullable(),
        tiles: z.array(tile).min(1),
        amount: integer.nonnegative(),
      })
      .safeParse(value).success;
  if (value.type === "PlayerBankrupt")
    return z
      .object({
        creditor: seat.nullable(),
        writtenOff: integer.nonnegative(),
        debt: z
          .object({
            owed: integer.nonnegative(),
            paid: integer.nonnegative(),
          })
          .optional(),
      })
      .safeParse(value).success;
  return true;
});
const lobby = z.object({
  roomCode: z.string(),
  hostSeat: seat,
  locked: z.boolean().default(false),
  streamer: z.literal(true).optional(),
  waiting: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        approved: z.boolean(),
        online: z.boolean(),
        wants: seat.nullable().default(null),
      }),
    )
    .default([]),
  screens: z
    .array(
      z.object({
        id: z.string(),
        online: z.boolean(),
        asks: z.literal(true).optional(),
      }),
    )
    .optional(),
  tv: z.literal(true).optional(),
  inStep: z.literal(true).optional(),
  status: z.enum(["lobby", "playing", "finished"]),
  config: RoomConfigSchema,
  boardRule: z.enum(["country", "legacy"]).default("country"),
  economyRule: z.enum(["reference", "prototype"]).default("reference"),
  sellBackPercent: z.union([z.literal(50), z.literal(100)]).default(100),
  sellBeyondDebt: z.boolean().optional(),
  debtLimitedToAssets: z.boolean().optional(),
  hotelPurchaseRule: z
    .enum(["staged-hotels", "legacy-lap"])
    .default("staged-hotels"),
  worldTourRule: z.enum(["free-and-own", "free-first"]).default("free-and-own"),
  fourResortRent: z.boolean().default(true),
  buildAfterBuyout: z.boolean().default(true),
  escapeCard: z.boolean().optional(),
  startLandingBonus: z.boolean().optional(),
  startExtraRoll: z.boolean().optional(),
  chanceRule: z.enum(["reworked", "original"]).default("reworked"),
  powerCutLaps: powerCutLaps.optional(),
  shieldRule: shieldRule.optional(),
  unusableCardPay: z.boolean().optional(),
  turnOrderRule: z.enum(["clockwise", "shuffled"]).optional(),
  festivalDistribution: z.enum(["spread", "random"]).optional(),
  resortFestivals: z.boolean().optional(),
  seats: z
    .array(
      z.object({
        seat,
        name: z.string(),
        control: z.enum(["human", "bot"]).nullable(),
        botDifficulty: botDifficulty.optional(),
        pawn: PawnSchema.nullable().default(null),
        online: z.boolean(),
        controller: seat.nullable().default(null),
        absent: z.boolean().optional(),
        missed: integer.nonnegative().optional(),
        devices: integer.min(2).optional(),
        tvOnly: z.literal(true).optional(),
      }),
    )
    // Rooms opened before the table grew to eight places keep their four.
    .refine((seats) => seats.length === SEATS.length || seats.length === 4),
});
const commitment = z.object({
  mode: z.enum(["secure", "drand"]),
  context: z.string(),
  committedAt: z.number(),
  availableAt: z.number(),
  round: integer.nullable(),
  chainHash: z.string().nullable(),
});
const proof = commitment.extend({
  dice: z.tuple([integer.min(1).max(6), integer.min(1).max(6)]),
  verified: z.boolean(),
  randomness: z.string().nullable(),
  signature: z.string().nullable(),
  source: z.string(),
});
const randomness = z.object({
  status: z.enum(["committed", "waiting", "error", "resolved"]),
  commitment: commitment.optional(),
  proof: proof.optional(),
  message: z.string().optional(),
});
const envelope = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("welcome"),
    protocolVersion: integer,
    you: z.object({
      seat: seat.nullable(),
      member: z.string().nullable().default(null),
      screen: z.string().optional(),
      linked: z.literal(true).optional(),
    }),
    seq: integer.nonnegative(),
    snapshot: state.nullable(),
    lobby,
    randomness: randomness.nullable(),
    roomDebugVersion: z.number().int().positive().optional(),
    stepVersion: integer.positive().optional(),
  }),
  z.object({
    type: z.literal("events"),
    fromSeq: integer.nonnegative(),
    toSeq: integer.nonnegative(),
    events: z.array(event),
    proofs: z.array(z.object({ seq: integer, proof })).optional(),
  }),
  z.object({ type: z.literal("lobby"), lobby }),
  z.object({ type: z.literal("ack"), id: z.string() }),
  z.object({
    type: z.literal("link"),
    id: z.string(),
    seat,
    key: LinkKeySchema,
    expiresAt: z.number(),
  }),
  z.object({
    type: z.literal("reject"),
    id: z.string(),
    reason: z.string(),
    message: z.string().optional(),
  }),
  z.object({
    type: z.literal("presence"),
    seat,
    status: z.enum(["online", "away", "bot"]),
  }),
  randomness.extend({ type: z.literal("randomness") }),
  z.object({ type: z.literal("considering"), seat, tile: tile.nullable() }),
  z.object({ type: z.literal("shown"), seq: integer.positive() }),
  z.object({ type: z.literal("skip"), seq: integer.positive() }),
  z.object({ type: z.literal("music"), startsAt: integer, late: integer }),
  z.object({ type: z.literal("pong"), t: z.number(), serverNow: z.number() }),
  z.object({
    type: z.literal("room-diagnostics"),
    value: RoomDiagnosticsSchema,
  }),
]);
export function parseServerMessage(raw: string): ServerMessage {
  return envelope.parse(JSON.parse(raw) as unknown);
}
