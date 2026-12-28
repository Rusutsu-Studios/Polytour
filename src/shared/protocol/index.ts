import {
  BOARD_SIZE,
  type BoardRule,
  type ChanceRule,
  ECONOMY,
  type EconomyRule,
  PAWNS,
  type PawnId,
  SEATS,
  type ShieldRule,
  TELEVISION_DECISION_SECONDS,
  type WorldTourRule,
} from "../board/index.js";
import type {
  Action,
  BotDifficulty,
  GameEvent,
  PublicState,
  Seat,
} from "../engine/index.js";
import type { DiceCommitment, DiceProof } from "../randomness/types.js";
import type { RoomDiagnostics } from "./room-diagnostics.js";
import { z } from "./zod.js";

// Version 15 adds screens without a place, several devices for one player and the
// TV display. Version 14 added the lap count that ends a Shield (`untilLap`,
// `shieldUntilLap`). Version 13 added the public CardAimed and SaleConfirmed notices and the power
// of a throw. Version 12 replaced six of the twelve pieces a player can choose.
// Version 11 opened eight places and let a person ask, during a match, for the
// place of a bot or of a player who is gone; version 10 added the public
// PurchaseUnaffordable notice. Stale clients reload.
export const PROTOCOL_VERSION = 15;
/**
 * The room passes on `shown`, `skip` and `music` between a television and the
 * phones in front of it. It says so in its welcome: a page never sends them to a
 * room that would refuse them, and the room only sends them to a page that sent
 * `step`. So neither side has to reload while the other is one deploy behind.
 */
export const STEP_VERSION = 1;
/**
 * Milliseconds. A television further than this from everybody else's music does
 * not say so: something else is wrong there, and no phone should follow it.
 */
export const MUSIC_LATE_LIMIT = 15_000;
/**
 * Closes the socket of someone the leader did not let into the room, or took
 * out of the lobby. The close reason tells which.
 */
export const NOT_ADMITTED_CODE = 4003;
export const REMOVED_REASON = "Removed";
/**
 * Closes the socket of a player whose place went to someone else while they
 * were gone. The close reason is the public name of the person who took it.
 */
export const SEAT_GIVEN_CODE = 4004;
/** Closes the quietest window of someone who opened the room once too often. */
export const OPENED_ELSEWHERE_CODE = 4005;
/** Why a device its player disconnected from their place is out of the room. */
export const UNLINKED_REASON = "Unlinked";
/** Screens without a place, such as televisions, one room shows itself on. */
export const MAX_SCREENS = 4;
/** Devices one player adds to the one they came with. */
export const MAX_LINKED_DEVICES = 3;
/** How long a code to add a device works. It works once. */
export const LINK_LIFETIME = 10 * 60_000;
/**
 * Decisions in a row a connected device lets run out before it counts as gone.
 * They must also cover as much time as a disconnected device gets to return, so
 * a room with quick decisions waits for more of them.
 */
export const MISSED_DECISIONS_LIMIT = 2;
/** The longest match a leader can set, in minutes: one day. */
export const LONGEST_MATCH_MINUTES = 1_440;
export const RoomCodeSchema = z
  .string()
  .regex(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
// Characters that change how the text around a name reads, or break its line.
const UNSAFE_IN_NAME = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu;
const VISIBLE_IN_NAME =
  /(?![\p{Default_Ignorable_Code_Point}\u2800])[\p{L}\p{N}\p{P}\p{S}]/u;
/** A name keeps every script and emoji, on one line, and can always be seen. */
export const NameSchema = z
  .string()
  .overwrite((name) => name.replace(UNSAFE_IN_NAME, ""))
  .trim()
  .min(1)
  .max(24)
  .regex(VISIBLE_IN_NAME);
/** The name a form would send, or an empty one when the room would refuse it. */
export const nameToSend = (name: string): string =>
  NameSchema.safeParse(name).data ?? "";
const RoomRulesSchema = z
  .object({
    startingCash: z.number().int().min(0).max(10_000_000).default(2_000_000),
    startSalary: z.number().int().min(0).max(1_000_000).default(400_000),
    roundLimit: z.number().int().min(1).max(10_000).default(10_000),
    timeLimitMinutes: z.number().int().min(15).nullable().default(120),
    festivalCount: z.number().int().min(0).max(20).default(3),
    lineMonopoly: z.boolean().default(true),
    tripleMonopoly: z.boolean().default(true),
    resortMonopoly: z.boolean().default(false),
    /** Off: cities stop at three houses and `hotelsDirectly` has no effect. */
    hotelsAllowed: z.boolean().default(true),
    hotelsDirectly: z.boolean().default(false),
    extraRollOnDouble: z.boolean().default(true),
    tripleDoubleToIsland: z.boolean().default(true),
    botDifficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
    giftCanBankrupt: z.boolean().default(true),
    decisionSeconds: z.number().int().min(10).max(60).default(30),
    randomnessMode: z.enum(["secure", "drand"]).default("secure"),
  })
  .strict();
/** An older room or page may still name a rule that no longer exists. */
export const RoomConfigSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || !("botCanBuild" in value))
    return value;
  const { botCanBuild: _retired, ...rest } = value;
  return rest;
}, RoomRulesSchema);
export type RoomConfig = z.infer<typeof RoomConfigSchema>;
/** The settings a new room starts with, before anybody changes them. */
export const newRoomConfig = (television: boolean): RoomConfig =>
  RoomConfigSchema.parse(
    television ? { decisionSeconds: TELEVISION_DECISION_SECONDS } : {},
  );
const NewRoomSchema = z
  .object({
    name: NameSchema,
    config: RoomConfigSchema.optional(),
    /** Server bots seated after the creator. Play asks for none. */
    bots: z
      .number()
      .int()
      .min(0)
      .max(ECONOMY.maximumPlayers - 1)
      .default(0),
  })
  .strict();
/** A television opens a room for others: it takes no place and has no name. */
const NewScreenRoomSchema = z
  .object({
    screen: z.literal(true),
    config: RoomConfigSchema.optional(),
  })
  .strict();
export const CreateRoomSchema = z.union([NewRoomSchema, NewScreenRoomSchema]);
export const JoinRoomSchema = z.object({ name: NameSchema }).strict();
export const LinkKeySchema = z.string().regex(/^[a-f0-9]{32}$/);
export const LinkDeviceSchema = z
  .object({
    key: LinkKeySchema,
    /** The capability of a place in line this browser gives up in exchange. */
    waiting: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();
/** Shows a room; a screen that already did sends the capability it kept. */
export const ShowRoomSchema = z
  .object({
    token: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();

/** A table place. The room itself decides how many of them it offers. */
export const SeatSchema = z.literal(SEATS);
const seat = SeatSchema;
export const PawnSchema = z.enum(PAWNS);
/** A waiting member's public id: random, and never a capability. */
export const MemberIdSchema = z.string().regex(/^[a-f0-9]{16}$/);
const tile = z.number().int().min(0).max(31);
const level = z.number().int().min(0).max(5);
export const ActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("RequestPause") }).strict(),
  z.object({ type: z.literal("VotePause"), accept: z.boolean() }).strict(),
  z.object({ type: z.literal("ResumeGame") }).strict(),
  z
    .object({
      type: z.literal("Roll"),
      power: z.number().int().min(1).max(100).optional(),
    })
    .strict(),
  z.object({ type: z.literal("PayIsland") }).strict(),
  z.object({ type: z.literal("UseEscapeCard") }).strict(),
  z.object({ type: z.literal("Decline") }).strict(),
  z.object({ type: z.literal("Buyout") }).strict(),
  z.object({ type: z.literal("Travel"), tile }).strict(),
  z.object({ type: z.literal("Sell"), tile }).strict(),
  // Two or more: a single property keeps `Sell`. The engine checks the rest.
  z
    .object({
      type: z.literal("SellMany"),
      tiles: z.array(tile).min(2).max(BOARD_SIZE),
    })
    .strict(),
  z.object({ type: z.literal("ChooseHost"), tile }).strict(),
  z.object({ type: z.literal("ChooseTarget"), tile }).strict(),
  z.object({ type: z.literal("Buy"), level }).strict(),
  z.object({ type: z.literal("Build"), level }).strict(),
  z
    .object({
      type: z.literal("UseRentCard"),
      card: z.enum(["Guardian Angel", "Coupon"]),
    })
    .strict(),
]);
const id = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[\w-]+$/);
const eventSeq = z.number().int().positive();
export const ClientMessageSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("sync"),
      lastSeq: z.number().int().nonnegative().nullable(),
    })
    .strict(),
  z
    .object({
      type: z.literal("intent"),
      id,
      atSeq: z.number().int().nonnegative(),
      action: ActionSchema,
      seat: seat.optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal("lobby"),
      id,
      op: z.discriminatedUnion("type", [
        z.object({ type: z.literal("start"), fillBots: z.boolean() }).strict(),
        z
          .object({ type: z.literal("settings"), config: RoomConfigSchema })
          .strict(),
        z.object({ type: z.literal("add-bot"), seat }).strict(),
        z.object({ type: z.literal("remove-bot"), seat }).strict(),
        z
          .object({
            type: z.literal("bot-difficulty"),
            seat,
            difficulty: z.enum(["easy", "medium", "hard"]),
          })
          .strict(),
        z
          .object({ type: z.literal("add-local"), seat, name: NameSchema })
          .strict(),
        z.object({ type: z.literal("remove-local"), seat }).strict(),
        z
          .object({ type: z.literal("choose-pawn"), seat, pawn: PawnSchema })
          .strict(),
        z.object({ type: z.literal("remove-player"), seat }).strict(),
        z.object({ type: z.literal("transfer-host"), seat }).strict(),
        z
          .object({
            type: z.literal("lock"),
            locked: z.boolean(),
            streamer: z.boolean().optional(),
          })
          .strict(),
        z.object({ type: z.literal("admit"), member: MemberIdSchema }).strict(),
        z.object({ type: z.literal("deny"), member: MemberIdSchema }).strict(),
        z
          .object({
            type: z.literal("replace-bot"),
            member: MemberIdSchema,
            seat,
          })
          .strict(),
        z
          .object({
            type: z.literal("replace-bot-local"),
            seat,
            name: NameSchema,
          })
          .strict(),
        z
          .object({ type: z.literal("claim-seat"), seat: seat.nullable() })
          .strict(),
        z
          .object({ type: z.literal("decline-claim"), member: MemberIdSchema })
          .strict(),
        z.object({ type: z.literal("return-to-lobby") }).strict(),
        z.object({ type: z.literal("link-device"), seat }).strict(),
        z.object({ type: z.literal("unlink-devices") }).strict(),
        z
          .object({ type: z.literal("remove-screen"), screen: MemberIdSchema })
          .strict(),
      ]),
    })
    .strict(),
  z
    .object({
      type: z.literal("consider"),
      tile: tile.nullable(),
      seat: seat.optional(),
    })
    .strict(),
  z.object({ type: z.literal("here") }).strict(),
  z.object({ type: z.literal("display"), tv: z.boolean() }).strict(),
  z
    .object({
      type: z.literal("step"),
      as: z.enum(["tv", "controller"]).nullable(),
    })
    .strict(),
  z.object({ type: z.literal("shown"), seq: eventSeq }).strict(),
  z.object({ type: z.literal("skip"), seq: eventSeq }).strict(),
  z
    .object({
      type: z.literal("music"),
      startsAt: z.number().int().positive(),
      late: z.number().int().min(-MUSIC_LATE_LIMIT).max(MUSIC_LATE_LIMIT),
    })
    .strict(),
  z.object({ type: z.literal("ping"), t: z.number().finite() }).strict(),
  z.object({ type: z.literal("debug-info") }).strict(),
]);
/**
 * Room operations. The room leader (`hostSeat`) owns all of them except the
 * local-player pair, where any seated device may add a player sharing its
 * screen and remove that player again, `choose-pawn`, where each device
 * chooses for its own players and the leader for the bots too, and
 * `claim-seat`, which belongs to people without a place. `start` with `fillBots` completes the table to four
 * players with bots; without it, the room starts with its occupied seats (two
 * or more). `start`, `settings`, `choose-pawn`, `remove-player`, the bot pair and
 * the local pair are lobby-only; the `replace-bot` pair, `claim-seat` and `decline-claim` need a
 * match in progress, and `return-to-lobby` a match.
 *
 * During a match, a waiting person asks for the place of a bot, or of an
 * `absent` player, with `claim-seat` (null withdraws the request). The leader
 * answers with `replace-bot` or `decline-claim`, or seats a friend beside them
 * with `replace-bot-local`. A player who is there always keeps their place.
 *
 * At any moment, a seated device asks with `link-device` for a code that lets
 * another one, usually a phone, play its own seat or take a local player along.
 * `unlink-devices` disconnects the devices added to the sender's own seat.
 * `remove-screen` is the leader's, and so is `admit` with the id of a screen
 * that `asks`. A screen itself may send one operation, `lock` with `true`: the
 * one that is being filmed closes the door, and only the leader opens it.
 *
 * With `streamer`, the leader's `lock` also says whether their screen is filmed:
 * the code then stays hidden on every device of the room, until they say
 * otherwise or open the door. Without it, a closed door leaves that as it was.
 */
export type LobbyOp =
  | { type: "start"; fillBots: boolean }
  | { type: "settings"; config: RoomConfig }
  | { type: "add-bot"; seat: Seat }
  | { type: "remove-bot"; seat: Seat }
  | { type: "bot-difficulty"; seat: Seat; difficulty: BotDifficulty }
  | { type: "add-local"; seat: Seat; name: string }
  | { type: "remove-local"; seat: Seat }
  | { type: "choose-pawn"; seat: Seat; pawn: PawnId }
  | { type: "remove-player"; seat: Seat }
  | { type: "transfer-host"; seat: Seat }
  | { type: "lock"; locked: boolean; streamer?: boolean }
  | { type: "admit"; member: string }
  | { type: "deny"; member: string }
  | { type: "replace-bot"; member: string; seat: Seat }
  | { type: "replace-bot-local"; seat: Seat; name: string }
  | { type: "claim-seat"; seat: Seat | null }
  | { type: "decline-claim"; member: string }
  | { type: "return-to-lobby" }
  | { type: "link-device"; seat: Seat }
  | { type: "unlink-devices" }
  | { type: "remove-screen"; screen: string };
export type ClientMessage =
  | { type: "sync"; lastSeq: number | null }
  | {
      type: "intent";
      id: string;
      atSeq: number;
      action: Action;
      /** A local player's seat on this device; the device's own seat if absent. */
      seat?: Seat;
    }
  | { type: "lobby"; id: string; op: LobbyOp }
  /**
   * The space the deciding player is looking at, before they confirm; null when
   * they look away. A hint for the others, never stored and never answered.
   */
  | { type: "consider"; tile: number | null; seat?: Seat }
  /**
   * Someone touched this device after it let a decision run out: they are there
   * and keep their place. Never answered; the next lobby shows the result.
   */
  | { type: "here" }
  /**
   * Whether this device shows the TV display, which leaves the answers to the
   * other devices of its players. Never answered; the next lobby shows it.
   */
  | { type: "display"; tv: boolean }
  /**
   * What this device does for the others in the same room: a television that is
   * looked at tells what it has shown, a phone without a board waits for it.
   * Never answered; `lobby.inStep` says when both are there.
   */
  | { type: "step"; as: "tv" | "controller" | null }
  /**
   * A television has just shown this event: its dice lie still, its wheel has
   * stopped, its card is on screen. The phones may tell it from now on.
   */
  | { type: "shown"; seq: number }
  /** Whoever plays, or holds the remote, has read this event: on to the next. */
  | { type: "skip"; seq: number }
  /**
   * A television plays the piece that started then, by the clock of the server,
   * this many milliseconds behind everybody else, or before them when negative.
   * The phones in front of it play theirs at the same place.
   */
  | { type: "music"; startsAt: number; late: number }
  | { type: "ping"; t: number }
  | { type: "debug-info" };

/** `seat` is null for a screen, and for someone who waits for a place. */
export type RoomCredentials = {
  roomCode: string;
  seat: Seat | null;
  token: string;
  /** This device only shows the room: it has no place and asks for none. */
  screen?: true;
  /** This device was added to a place its player already had. */
  linked?: true;
};
export type LobbySeat = {
  seat: Seat;
  name: string;
  control: "human" | "bot" | null;
  /** Only bots carry an individual level; missing fields use room config. */
  botDifficulty?: BotDifficulty;
  /** This player's figurine, different from everyone else's; null if empty. */
  pawn: PawnId | null;
  online: boolean;
  /** A local player shares this seat's device and screen. */
  controller: Seat | null;
  /**
   * Only sent while true, during a match: this person is gone, so the leader
   * may give their place to someone else. The room alone decides it.
   */
  absent?: boolean;
  /**
   * Only sent above zero, on a device's own seat: how many decisions in a row
   * this connected device let run out. Any sign of life clears it, and the
   * device asks for one from the first.
   */
  missed?: number;
  /** Only sent above one: how many connected devices play this seat. */
  devices?: number;
  /**
   * Only sent while true: this player has a device in TV display and no other
   * one to answer with, so the TV display takes their answers too. It leaves
   * them otherwise to the phone or computer they hold. A device that let a
   * decision run out does not count until somebody touches it: a phone whose
   * battery died looks connected for a long time. Nor does a connection that
   * has not sent its first `sync`.
   */
  tvOnly?: true;
};
/** A screen without a place that shows the room, such as a television. */
export type LobbyScreen = {
  id: string;
  online: boolean;
  /** Only sent while true: at the door of a locked room, until let in. */
  asks?: true;
};
/**
 * Someone without a place: they joined during a match, found every place
 * taken, or wait for the leader to admit them into a locked room.
 */
export type LobbyMember = {
  id: string;
  name: string;
  approved: boolean;
  online: boolean;
  /** The bot's or absent player's place this person asks the leader for. */
  wants: Seat | null;
};
export type LobbyState = {
  roomCode: string;
  /** The room leader's seat. The leader can hand the role to another person. */
  hostSeat: Seat;
  /** A locked room holds new arrivals until the leader admits them. */
  locked: boolean;
  /**
   * Only sent while true, in a locked room: its leader is filmed with Streamer
   * on, so nobody's screen shows the code unasked.
   */
  streamer?: true;
  waiting: LobbyMember[];
  /** Only sent when the room has some. */
  screens?: LobbyScreen[];
  /**
   * Only sent while true: a connected screen the room let in, or a player's device in TV
   * display, shows the table to the people around it.
   */
  tv?: true;
  /**
   * Only sent while true: a television and a phone without a board are both
   * here, and hear each other's `shown`, `skip` and `music`.
   */
  inStep?: true;
  status: "lobby" | "playing" | "finished";
  config: RoomConfig;
  readonly boardRule: BoardRule;
  readonly economyRule: EconomyRule;
  readonly hotelPurchaseRule: "staged-hotels" | "legacy-lap";
  readonly sellBackPercent: 50 | 100;
  /** Omitted by older servers; those rooms end a forced sale at zero cash. */
  readonly sellBeyondDebt?: boolean;
  /** Omitted by older servers; there the bank makes up an unpayable debt. */
  readonly debtLimitedToAssets?: boolean;
  readonly worldTourRule: WorldTourRule;
  readonly fourResortRent: boolean;
  readonly buildAfterBuyout: boolean;
  /** Omitted by older servers; those rooms retain their original Chance deck. */
  readonly escapeCard?: boolean;
  readonly chanceRule: ChanceRule;
  /** Omitted by older servers; those rooms keep the three-lap Power Cut. */
  readonly powerCutLaps?: 1 | 3;
  /** Omitted by older servers; there a Shield stops one attack and no buyout. */
  readonly shieldRule?: ShieldRule;
  /** Omitted by older servers; there a card without a target pays nothing. */
  readonly unusableCardPay?: boolean;
  /** Omitted by older servers; those rooms pay a flat salary on every crossing. */
  readonly startLandingBonus?: boolean;
  /** Omitted by older servers; a landing on Start gives no extra roll there. */
  readonly startExtraRoll?: boolean;
  /** Omitted by older servers; existing rooms keep their recorded shuffled order. */
  readonly turnOrderRule?: "clockwise" | "shuffled";
  /** Omitted by older servers; existing rooms keep their original festival draw. */
  readonly festivalDistribution?: "spread" | "random";
  /** Omitted by older servers; those rooms retain their economy's festival rule. */
  readonly resortFestivals?: boolean;
  /** One entry per place: eight, or four in rooms opened before eight existed. */
  seats: LobbySeat[];
};
export type RandomnessStatus = {
  status: "committed" | "waiting" | "error" | "resolved";
  commitment?: DiceCommitment;
  proof?: DiceProof;
  message?: string;
};
export type ServerMessage =
  | {
      type: "welcome";
      protocolVersion: number;
      roomDebugVersion?: number;
      /** Omitted by older servers, which refuse `step` and what goes with it. */
      stepVersion?: number;
      /**
       * A seated device has a seat; a waiting member, or a screen, has an id
       * instead. `linked` marks a device added to a place its player had.
       */
      you: {
        seat: Seat | null;
        member: string | null;
        screen?: string;
        linked?: true;
      };
      seq: number;
      snapshot: PublicState | null;
      lobby: LobbyState;
      randomness: RandomnessStatus | null;
    }
  | {
      type: "events";
      fromSeq: number;
      toSeq: number;
      events: readonly GameEvent[];
      proofs?: { seq: number; proof: DiceProof }[];
    }
  | { type: "ack"; id: string }
  /** Answers `link-device`, to the device that asked and nobody else. */
  | { type: "link"; id: string; seat: Seat; key: string; expiresAt: number }
  | { type: "reject"; id: string; reason: string; message?: string }
  | { type: "lobby"; lobby: LobbyState }
  | { type: "considering"; seat: Seat; tile: number | null }
  /** Passed on as sent, only to the devices that said `step`. */
  | { type: "shown"; seq: number }
  | { type: "skip"; seq: number }
  /** Passed on as sent, only to the phones that said `step`. */
  | { type: "music"; startsAt: number; late: number }
  | { type: "presence"; seat: Seat; status: "online" | "away" | "bot" }
  | ({ type: "randomness" } & RandomnessStatus)
  | { type: "pong"; t: number; serverNow: number }
  | { type: "room-diagnostics"; value: RoomDiagnostics };
