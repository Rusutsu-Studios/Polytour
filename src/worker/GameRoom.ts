import { DurableObject } from "cloudflare:workers";
import {
  assignPawns,
  BOT_TIMING,
  CHANCE_AMOUNTS,
  ECONOMY,
  type PawnId,
  SEAT_PLACES,
  SEATS,
  savedPawn,
  TABLE_ORDER,
} from "../shared/board/index.js";
import type {
  Action,
  BotDifficulty,
  GameEvent,
  GameState,
  Seat,
  SeatInfo,
} from "../shared/engine/index.js";
import {
  animationBudget,
  applyAction,
  applyTimeout,
  botAction,
  botDecisionAt,
  changeControl,
  createGame,
  decisionOpensAt,
  expirePauseVote,
  isLegalAction,
  legalActions,
  pauseUnattended,
  resumeUnattended,
  toPublic,
} from "../shared/engine/index.js";
import type {
  ClientMessage,
  LobbyState,
  RoomConfig,
  RoomCredentials,
  ServerMessage,
} from "../shared/protocol/index.js";
import {
  ClientMessageSchema,
  LINK_LIFETIME,
  LONGEST_MATCH_MINUTES,
  MAX_LINKED_DEVICES,
  MAX_SCREENS,
  MISSED_DECISIONS_LIMIT,
  NOT_ADMITTED_CODE,
  OPENED_ELSEWHERE_CODE,
  PROTOCOL_VERSION,
  REMOVED_REASON,
  RoomConfigSchema,
  SEAT_GIVEN_CODE,
  STEP_VERSION,
  UNLINKED_REASON,
} from "../shared/protocol/index.js";
import { afterReading, isRead } from "../shared/protocol/read-events.js";
import {
  DEBUG_PING_REQUEST,
  DEBUG_PING_RESPONSE,
  ROOM_DEBUG_VERSION,
  type RoomDiagnostics,
} from "../shared/protocol/room-diagnostics.js";
import type { WorkerDiagnostics } from "../shared/protocol/worker-diagnostics.js";
import type { DiceCommitment, DiceProof } from "../shared/randomness/types.js";
import { randomBotName } from "./bot-names.js";
import { createEngineContext } from "./chance-randomness.js";
import {
  type Allowances,
  allowChange,
  allowSoloPause,
} from "./change-allowance.js";
import { prepareDice, resolveDice } from "./randomness.js";
import {
  CURRENT_STATE_VERSION,
  migrateSavedState,
  renameChanceCardsInEvent,
} from "./state-migrations.js";
import { workerDiagnostics } from "./worker-diagnostics.js";

type RoomMeta = { roomCode: string; config: RoomConfig; createdAt: number };
type StoredSeat = {
  seat: Seat;
  name: string;
  control: "human" | "bot";
  token_hash: string | null;
  botDifficulty?: BotDifficulty;
  /** The figurine this player chose, or the one a match started with. */
  pawn?: PawnId;
};
type StoredMember = {
  id: string;
  name: string;
  token_hash: string;
  approved: number;
  joined_at: number;
};
/** A television: it shows the room and never plays. */
type StoredScreen = { id: string; token_hash: string; joined_at: number };
/** A device added to a place its player already had, usually their phone. */
type StoredDevice = StoredScreen & { seat: Seat };
/** Decisions in a row a connected device let run out, and over how long. */
type Missed = {
  count: number;
  /** When the first of them opened, or the last sign of life if that is later. */
  since: number;
  /** When the last of them ran out. */
  last: number;
};
/** How late a television plays the piece that started then. */
type MusicPlace = { startsAt: number; late: number };
type Attachment = {
  /** The device's own seat; null while its person waits for a place. */
  seat: Seat | null;
  /** The waiting member id, until that person takes a place. */
  member?: string | null;
  /** The id of a screen without a place. */
  screen?: string | null;
  /** The id of a device added to this seat; null for the one it came with. */
  device?: string | null;
  /** This device shows the TV display, and leaves the answers to the others. */
  tv?: boolean;
  /** It let its player's last decision run out, and nobody has touched it since. */
  silent?: boolean;
  /** A television that tells what it has shown, or a phone that waits for it. */
  step?: "tv" | "controller";
  /** The last event of this match it told, or heard, as shown; or told as skipped. */
  told?: { shown?: number; skip?: number };
  /** On a television: how late its music is, for the phones that come after. */
  music?: MusicPlace;
  synced: boolean;
  departing?: boolean;
  /** Who plays in the place this device had: its first message hears so. */
  replacedBy?: string;
  /** Why the leader sent this person away: their first message hears so. */
  removed?: string;
  invalid: number;
  tokens: number;
  rateAt: number;
  /** The last sign of life, first the connection itself. Older sockets lack it. */
  presentAt?: number;
  workerDiagnostics?: WorkerDiagnostics;
};
type StepDevice = {
  socket: WebSocket;
  as: "tv" | "controller";
  music?: MusicPlace;
};
type PendingDice = {
  commitment: DiceCommitment;
  seat: Seat;
  action: Action | null;
  intentId: string | null;
  atSeq: number;
};
/**
 * One row holds every event of one action, as `{command?,events}` under the
 * sequence of the last one: the command comes first, for `commandUsed`. A match
 * begun before that also holds rows of one bare event each.
 */
type EventRow = { seq: number; json: string; proof: string | null };
/** Closes the devices of someone who left the room. */
const LEFT_REASON = "Left room";
/** People who can wait at once for a place, an approval or the next game. */
const MAX_WAITING = 8;
/** The last people the leader sent away, who may only hear it on returning. */
const MAX_REMOVED = 32;
/** A lobby, or a lobby the leader brought back, expires after two hours. */
const LOBBY_LIFETIME = 7_200_000;
/**
 * How long a device may stay disconnected before the room plays without it. A
 * match that everybody left waits paused, and goes on by itself within that time.
 */
const RECONNECT_GRACE = 60_000;
/**
 * A match goes on by itself this often without a move in between. Then it waits
 * for a tap, so a page that reloads without end stops writing pauses.
 */
const SELF_RESUMES = 5;
/** Someone who waits for a place has this long to open their connection. */
const ARRIVAL_GRACE = 10_000;
/** A change of display tells the whole room, so it counts as several messages. */
const DISPLAY_COST = 5;
/** A paused match, or one without an end in sight, waits this long for players. */
const ABANDONED_LIFETIME = 7 * 86_400_000;
/** An alarm closer than this moves to its timer rather than ring for nothing. */
const ALARM_AT_HAND = 1_000;
/** How often one connection, or one person, may have past events sent again. */
const REPLAY_INTERVAL = 5_000;
/** A television this many answers behind has more to show than one card. */
const HURRY_ANSWERS = 4;
/**
 * The id of an answer is looked for in this many actions. An older answer is
 * refused for its sequence, like any answer that comes twice.
 */
const COMMAND_LOOKBACK = 16;
/** The last dice proof is looked for in this many events, not in all of them. */
const PROOF_LOOKBACK = 200;
/**
 * 2-3 are original production rooms; 5 combines the board and reference rules;
 * 6 lets World Tour reach the traveller's own properties as well as free ones;
 * 7 restricts initial festivals to cities;
 * 8 pays four resorts double the third's rent and lets a buyout be built on;
 * 9 adds the saved Island Escape card;
 * 10 reworks the Chance deck (see ChanceRule);
 * 11 selects a random starter, then follows the fixed clockwise seats;
 * 12 spreads initial festivals across sides and country groups;
 * 13 pays 1.5x salary for a clockwise landing exactly on Start;
 * 14 lets a seller who has settled their debt keep selling;
 * 15 opens eight places instead of four, shortens a Power Cut to one lap and
 *    lets a player who stops on Start roll again;
 * 16 pays a creditor no more than what the bankrupt player was worth;
 * 17 makes a Shield stop every attack and buyout for three laps of the owner, and
 *    pays the drawer of a helpful card that has nothing to act on.
 */
const RULES_VERSION = 17;
/** Rooms opened before version 15 keep the four places they were created with. */
function placesOf(version: number | null): readonly Seat[] {
  return version !== null && version >= 15 ? SEATS : SEATS.slice(0, 4);
}
function frozenRules(version: number | null) {
  if (
    version !== 2 &&
    version !== 3 &&
    version !== 4 &&
    version !== 5 &&
    version !== 6 &&
    version !== 7 &&
    version !== 8 &&
    version !== 9 &&
    version !== 10 &&
    version !== 11 &&
    version !== 12 &&
    version !== 13 &&
    version !== 14 &&
    version !== 15 &&
    version !== 16 &&
    version !== 17
  )
    throw new Error("Unsupported saved rules version");
  return {
    boardRule: version >= 5 ? ("country" as const) : ("legacy" as const),
    economyRule: version >= 4 ? ("reference" as const) : ("prototype" as const),
    hotelPurchaseRule:
      version === 2 ? ("legacy-lap" as const) : ("staged-hotels" as const),
    sellBackPercent: version >= 4 ? (100 as const) : (50 as const),
    sellBeyondDebt: version >= 14,
    debtLimitedToAssets: version >= 16,
    worldTourRule:
      version >= 6 ? ("free-and-own" as const) : ("free-first" as const),
    fourResortRent: version >= 8,
    buildAfterBuyout: version >= 8,
    chanceRule: version >= 10 ? ("reworked" as const) : ("original" as const),
    resortFestivals: version >= 4 && version < 7,
    escapeCard: version >= 9,
    turnOrderRule:
      version >= 11 ? ("clockwise" as const) : ("shuffled" as const),
    festivalDistribution:
      version >= 12 ? ("spread" as const) : ("random" as const),
    startLandingBonus: version >= 13,
    startExtraRoll: version >= 15,
    powerCutLaps:
      version >= 15
        ? CHANCE_AMOUNTS.powerCutLaps
        : CHANCE_AMOUNTS.originalPowerCutLaps,
    shieldRule: version >= 17 ? ("laps" as const) : ("one-attack" as const),
    unusableCardPay: version >= 17,
  };
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
const newToken = () => randomHex(32);
/** The public id of a waiting member, a screen or an added device. */
const newMemberId = () => randomHex(8);
/** Works once and only for a few minutes: short enough for a QR code. */
const newLinkKey = () => randomHex(16);
/**
 * New settings stop at one day. A room saved with a longer match keeps it while
 * its leader changes something else.
 */
function withinADay(config: RoomConfig, saved?: RoomConfig): RoomConfig {
  const minutes = config.timeLimitMinutes;
  return minutes === null ||
    minutes <= LONGEST_MATCH_MINUTES ||
    minutes === saved?.timeLimitMinutes
    ? config
    : { ...config, timeLimitMinutes: LONGEST_MATCH_MINUTES };
}
async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/** The events of one row, each under its own sequence, and the dice receipt. */
function readEvents({ seq, json, proof }: EventRow) {
  const saved = JSON.parse(renameChanceCardsInEvent(json)) as
    | GameEvent
    | { events: GameEvent[] };
  const events = "events" in saved ? saved.events : [saved];
  const first = seq - events.length + 1;
  return {
    events: events.map((event, index) => ({ seq: first + index, event })),
    proofs: proof
      ? [
          {
            seq: first + events.findIndex(({ type }) => type === "DiceRolled"),
            proof: JSON.parse(proof) as DiceProof,
          },
        ]
      : [],
  };
}

export class GameRoom extends DurableObject<Env> {
  private deletingRoom = false;
  private schemaReady = false;
  /** When each person last had events sent again. Only worth a few seconds. */
  private readonly replayedAt = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair(DEBUG_PING_REQUEST, DEBUG_PING_RESPONSE),
    );
    ctx.blockConcurrencyWhile(async () => {
      // Looking up an unknown room must not allocate persistent tables.
      this.schemaReady =
        this.ctx.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='meta'",
          )
          .toArray().length > 0;
      if (this.schemaReady) this.createPeopleTables();
    });
  }

  /**
   * Waiting members, local players, screens and added devices. Rooms saved
   * before these tables existed gain them when they wake; IF NOT EXISTS makes that a no-op later.
   */
  private createPeopleTables(): void {
    // People waiting for a place: an approval, the next game, or the seat of a
    // bot or of a player who is gone.
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL, approved INTEGER NOT NULL, joined_at INTEGER NOT NULL) WITHOUT ROWID",
    );
    // A local player shares the controller seat's device and token.
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS local_seats (seat INTEGER PRIMARY KEY, controller INTEGER NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS screens (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, joined_at INTEGER NOT NULL) WITHOUT ROWID",
    );
    // The device a player came with keeps its token in `seats`; these are the
    // ones they added, and the last code each place asked for to add one.
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, seat INTEGER NOT NULL, token_hash TEXT NOT NULL, joined_at INTEGER NOT NULL) WITHOUT ROWID",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS links (seat INTEGER PRIMARY KEY, key_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, device TEXT)",
    );
  }

  /**
   * A table with a text key keeps an index beside its rows, and every insertion is
   * billed for both. WITHOUT ROWID makes them one; a room saved before keeps the
   * tables it has. `meta` needs its rowid: it is the order of the last departures.
   */
  private initializeSchema(): void {
    if (this.schemaReady) return;
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS seats (seat INTEGER PRIMARY KEY, name TEXT NOT NULL, control TEXT NOT NULL, token_hash TEXT, bot_difficulty TEXT, pawn TEXT)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), seq INTEGER NOT NULL, json TEXT NOT NULL)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS timers (kind TEXT PRIMARY KEY, fire_at INTEGER NOT NULL) WITHOUT ROWID",
    );
    this.createMatchTables();
    this.createPeopleTables();
    this.schemaReady = true;
  }
  /** The two tables that grow with a match: each match starts with empty ones. */
  private createMatchTables(): void {
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS events (seq INTEGER PRIMARY KEY, json TEXT NOT NULL, proof TEXT)",
    );
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS commands (seat INTEGER NOT NULL, id TEXT NOT NULL, PRIMARY KEY(seat,id)) WITHOUT ROWID",
    );
  }

  private openSockets(): WebSocket[] {
    return this.ctx
      .getWebSockets()
      .filter((socket) => socket.readyState === WebSocket.OPEN);
  }
  /**
   * Sockets are found through their attachments rather than tags: a waiting
   * member's socket stays open when that person takes a place.
   */
  private socketsWhere(test: (attachment: Attachment) => boolean): WebSocket[] {
    return this.openSockets().filter((socket) => {
      const attachment = socket.deserializeAttachment() as Attachment | null;
      return attachment !== null && test(attachment);
    });
  }
  /** Sockets of the device that owns this seat, directly or as a local player. */
  private seatSockets(seat: Seat): WebSocket[] {
    const controller = this.controllerOf(seat);
    return this.socketsWhere((attachment) => attachment.seat === controller);
  }
  private memberSockets(id: string): WebSocket[] {
    return this.socketsWhere((attachment) => attachment.member === id);
  }
  private screenSockets(id: string): WebSocket[] {
    return this.socketsWhere((attachment) => attachment.screen === id);
  }
  /** One of the devices of a player; null names the one they came with. */
  private deviceSockets(seat: Seat, device: string | null): WebSocket[] {
    return this.socketsWhere(
      (attachment) =>
        attachment.seat === seat && (attachment.device ?? null) === device,
    );
  }
  /** An unattended match must not run: spectators alone do not keep it going. */
  private seatedSockets(): WebSocket[] {
    return this.socketsWhere((attachment) => attachment.seat !== null);
  }

  private setTimer(kind: string, fireAt: number): void {
    // A primary-key REPLACE deletes and reinserts even an unchanged timer.
    this.ctx.storage.sql.exec(
      "INSERT INTO timers(kind,fire_at) VALUES(?,?) ON CONFLICT(kind) DO UPDATE SET fire_at=excluded.fire_at WHERE timers.fire_at<>excluded.fire_at",
      kind,
      fireAt,
    );
  }

  private readMeta<T>(key: string): T | null {
    if (!this.schemaReady) return null;
    const row = this.ctx.storage.sql
      .exec<{ v: string }>("SELECT v FROM meta WHERE k=?", key)
      .toArray()[0];
    return row ? (JSON.parse(row.v) as T) : null;
  }
  private writeMeta(key: string, value: unknown): void {
    // A REPLACE would delete and reinsert the row, and count as both.
    this.ctx.storage.sql.exec(
      "INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v",
      key,
      JSON.stringify(value),
    );
  }
  private readState(): { state: GameState; seq: number } | null {
    if (!this.schemaReady) return null;
    const row = this.ctx.storage.sql
      .exec<{ seq: number; json: string }>(
        "SELECT seq,json FROM state WHERE id=1",
      )
      .toArray()[0];
    if (!row && this.readMeta("room") === null) return null;
    const rulesVersion = this.readMeta<number>("rulesVersion");
    const frozen = frozenRules(rulesVersion);
    // A deploy restarts every room mid-game, so this build has to read what the
    // previous one wrote: climb the saved shape to CURRENT_STATE_VERSION, and
    // refuse a shape no ladder reaches rather than hand the engine something it
    // does not understand. docs/ARCHITECTURE.md -> Deploys and games in progress.
    const migrated = migrateSavedState(
      row ? (JSON.parse(row.json) as unknown) : null,
      this.readMeta<number>("stateVersion") ?? Number.NaN,
    );
    if (migrated.changed) {
      // Persist the climbed state before any caller broadcasts from it.
      this.ctx.storage.transactionSync(() => {
        if (row)
          this.ctx.storage.sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify(migrated.state),
          );
        this.writeMeta("stateVersion", CURRENT_STATE_VERSION);
      });
    }
    if (!row) return null;
    const state = migrated.state as GameState;
    const hotelRule = state.config.hotelPurchaseRule;
    const economy = state.config.economyRule;
    const prototypeEconomy = economy === undefined || economy === "prototype";
    const board = state.config.boardRule;
    const sale = state.config.sellBackPercent;
    const extraSales = state.config.sellBeyondDebt;
    const limitedDebt = state.config.debtLimitedToAssets;
    const tour = state.config.worldTourRule;
    const fourResorts = state.config.fourResortRent;
    const buyoutBuild = state.config.buildAfterBuyout;
    const festivals = state.config.resortFestivals;
    const escapeCard = state.config.escapeCard;
    const chances = state.config.chanceRule;
    const turnOrder = state.config.turnOrderRule;
    const festivalDistribution = state.config.festivalDistribution;
    const startBonus = state.config.startLandingBonus;
    const startRoll = state.config.startExtraRoll;
    const powerCut = state.config.powerCutLaps;
    const shields = state.config.shieldRule;
    const unusableCard = state.config.unusableCardPay;
    if (
      // Saves through version 16 keep the Shield that stops one attack, and pay
      // nothing for a card without a target.
      (rulesVersion !== null &&
        ((shields !== frozen.shieldRule &&
          (rulesVersion >= 17 || shields !== undefined)) ||
          (unusableCard !== frozen.unusableCardPay &&
            (rulesVersion >= 17 || unusableCard !== undefined)))) ||
      // Saves through version 15 pay a creditor in full.
      (rulesVersion !== null &&
        limitedDebt !== frozen.debtLimitedToAssets &&
        (rulesVersion >= 16 || limitedDebt !== undefined)) ||
      // Saves through version 14 keep their three-lap Power Cut and never roll
      // again after a landing on Start.
      (rulesVersion !== null &&
        ((startRoll !== frozen.startExtraRoll &&
          (rulesVersion >= 15 || startRoll !== undefined)) ||
          (powerCut !== frozen.powerCutLaps &&
            (rulesVersion >= 15 || powerCut !== undefined)))) ||
      // Saves through version 13 end a forced sale at zero cash.
      (rulesVersion !== null &&
        extraSales !== frozen.sellBeyondDebt &&
        (rulesVersion >= 14 || extraSales !== undefined)) ||
      // Saves through version 12 retain their flat salary.
      (rulesVersion !== null &&
        startBonus !== frozen.startLandingBonus &&
        (rulesVersion >= 13 || startBonus !== undefined)) ||
      // Older saves may omit the selector; their recorded festivals stay intact.
      (rulesVersion !== null &&
        festivalDistribution !== frozen.festivalDistribution &&
        (rulesVersion >= 12 || festivalDistribution !== undefined)) ||
      // Older matches retain their stored order; version 11 requires its selector.
      (rulesVersion !== null &&
        rulesVersion >= 11 &&
        turnOrder !== frozen.turnOrderRule) ||
      // Older decks have no Escape card, including unmarked saved matches.
      (rulesVersion !== null &&
        escapeCard !== frozen.escapeCard &&
        (rulesVersion >= 9 || escapeCard !== undefined)) ||
      // Saves made before rules version 10 carry no Chance marker.
      (rulesVersion !== null &&
        chances !== frozen.chanceRule &&
        (rulesVersion >= 10 || chances !== undefined)) ||
      // Version-7 matches require the marker; older unmarked saves keep their rules.
      (rulesVersion !== null &&
        festivals !== frozen.resortFestivals &&
        (rulesVersion >= 7 || festivals !== undefined)) ||
      // Saves made before rules version 6 carry no World Tour marker.
      (rulesVersion !== null &&
        tour !== frozen.worldTourRule &&
        (rulesVersion >= 6 || tour !== undefined)) ||
      // Saves made before rules version 8 carry neither marker.
      (rulesVersion !== null &&
        ((fourResorts !== frozen.fourResortRent &&
          (rulesVersion >= 8 || fourResorts !== undefined)) ||
          (buyoutBuild !== frozen.buildAfterBuyout &&
            (rulesVersion >= 8 || buyoutBuild !== undefined)))) ||
      (rulesVersion !== null &&
        rulesVersion >= 4 &&
        (hotelRule !== frozen.hotelPurchaseRule ||
          economy !== frozen.economyRule ||
          board !== frozen.boardRule ||
          sale !== frozen.sellBackPercent)) ||
      (rulesVersion !== null &&
        rulesVersion <= 3 &&
        ((board !== undefined && board !== "legacy") ||
          (sale !== undefined && sale !== 50))) ||
      (rulesVersion === 3 &&
        (hotelRule !== "staged-hotels" || !prototypeEconomy)) ||
      (rulesVersion === 2 &&
        ((hotelRule !== undefined && hotelRule !== "legacy-lap") ||
          !prototypeEconomy))
    ) {
      throw new Error(
        "Saved match rules do not match its frozen rules version",
      );
    }
    return { seq: row.seq, state };
  }
  private seats(): StoredSeat[] {
    if (!this.schemaReady) return [];
    return this.ctx.storage.sql
      .exec<
        Omit<StoredSeat, "botDifficulty" | "pawn"> & {
          bot_difficulty?: BotDifficulty | null;
          pawn?: string | null;
        }
      >("SELECT * FROM seats ORDER BY seat")
      .toArray()
      .map(({ bot_difficulty, pawn: saved, ...seat }) => {
        const pawn = saved ? savedPawn(saved) : undefined;
        return {
          ...seat,
          ...(bot_difficulty ? { botDifficulty: bot_difficulty } : {}),
          ...(pawn ? { pawn } : {}),
        };
      });
  }
  /** Add optional columns only when a lobby changes or starts, never on lookup. */
  private ensureSeatColumns(): void {
    const columns = this.ctx.storage.sql
      .exec<{ name: string }>("PRAGMA table_info(seats)")
      .toArray();
    if (!columns.some((column) => column.name === "bot_difficulty"))
      this.ctx.storage.sql.exec(
        "ALTER TABLE seats ADD COLUMN bot_difficulty TEXT",
      );
    if (!columns.some((column) => column.name === "pawn"))
      this.ctx.storage.sql.exec("ALTER TABLE seats ADD COLUMN pawn TEXT");
  }
  private members(): StoredMember[] {
    if (!this.schemaReady) return [];
    return this.ctx.storage.sql
      .exec<StoredMember>(
        "SELECT id,name,token_hash,approved,joined_at FROM members ORDER BY joined_at,id",
      )
      .toArray();
  }
  private screens(): StoredScreen[] {
    if (!this.schemaReady) return [];
    return this.ctx.storage.sql
      .exec<StoredScreen>(
        "SELECT id,token_hash,joined_at FROM screens ORDER BY joined_at,id",
      )
      .toArray();
  }
  private devices(): StoredDevice[] {
    if (!this.schemaReady) return [];
    return this.ctx.storage.sql
      .exec<StoredDevice>(
        "SELECT id,seat,token_hash,joined_at FROM devices ORDER BY joined_at,id",
      )
      .toArray();
  }
  /** The place goes to someone else: nothing its player added stays. */
  private forgetDevices(seat: Seat): void {
    this.ctx.storage.sql.exec("DELETE FROM devices WHERE seat=?", seat);
    this.ctx.storage.sql.exec("DELETE FROM links WHERE seat=?", seat);
  }
  /** A member's row and any request for a place go together. */
  private forgetMember(id: string): void {
    this.ctx.storage.sql.exec("DELETE FROM members WHERE id=?", id);
    this.ctx.storage.sql.exec(
      "DELETE FROM meta WHERE k IN (?,?)",
      `claim:${id}`,
      `arriving:${id}`,
    );
  }
  /**
   * Someone the leader sends away may be offline: their next connection hears
   * why. Coming back with the code gives them a new token, which this ignores.
   */
  private rememberRemoval(tokenHash: string, reason: string): void {
    this.writeMeta(`removed:${tokenHash}`, reason);
    this.ctx.storage.sql.exec(
      "DELETE FROM meta WHERE k LIKE 'removed:%' AND rowid NOT IN (SELECT rowid FROM meta WHERE k LIKE 'removed:%' ORDER BY rowid DESC LIMIT ?)",
      MAX_REMOVED,
    );
  }
  /** The place a waiting person asks for, while it can still change hands. */
  private claimOf(id: string, saved: { state: GameState } | null): Seat | null {
    const claim = this.readMeta<Seat>(`claim:${id}`);
    return claim !== null && this.seatRefusal(claim, saved) === null
      ? claim
      : null;
  }
  /**
   * Why a place of the running match cannot go to someone else, or null when
   * it can: a server bot's place, or the place of a person who is gone. The
   * room alone decides that, at the very moment of the change.
   */
  private seatRefusal(
    seat: Seat,
    saved: { state: GameState } | null,
  ): "not-a-bot" | "player-present" | null {
    const player =
      saved?.state.status === "active"
        ? saved.state.players.find((candidate) => candidate.seat === seat)
        : undefined;
    if (!player || player.bankrupt) return "not-a-bot";
    if (player.control === "bot") return null;
    return this.deviceGone(seat) ? null : "player-present";
  }
  /**
   * Nobody is behind the device that plays this seat: it stayed disconnected
   * through its whole grace, or it let its last decisions run out for as long
   * without a single sign of life. Reconnecting settles both.
   */
  private deviceGone(seat: Seat): boolean {
    const missed = this.missedDecisions(seat);
    return (
      (missed.count >= MISSED_DECISIONS_LIMIT &&
        missed.last - missed.since >= RECONNECT_GRACE) ||
      (this.readMeta<boolean>(`takeover:${seat}`) === true &&
        !this.seatSockets(seat).length)
    );
  }
  /** Counted per device: people sharing a screen show up together. */
  private missedDecisions(seat: Seat): Missed {
    const missed = this.readMeta<Missed | number>(
      `missed:${this.controllerOf(seat)}`,
    );
    // A count stored without its times, by an earlier version, starts over.
    return typeof missed === "object" && missed
      ? missed
      : { count: 0, since: 0, last: 0 };
  }
  private countMissedDecision(state: GameState): void {
    const pending = state.pending;
    if (!pending || this.deviceGone(pending.seat)) return;
    // A disconnected device has its own grace instead, and one that came back or
    // moved after the time ran out is there.
    const presentAt = Math.max(
      ...this.seatSockets(pending.seat).map(
        (socket) =>
          (socket.deserializeAttachment() as Attachment).presentAt ?? 0,
      ),
    );
    if (presentAt < 0 || presentAt >= pending.deadline) return;
    const missed = this.missedDecisions(pending.seat);
    this.writeMeta(`missed:${this.controllerOf(pending.seat)}`, {
      count: missed.count + 1,
      since: missed.count
        ? missed.since
        : Math.max(presentAt, decisionOpensAt(state) ?? 0),
      last: Date.now(),
    } satisfies Missed);
    // A phone whose battery died looks connected for a long time. Its player
    // may still have a television in front of them, which answers from now on.
    for (const socket of this.seatSockets(pending.seat)) {
      const attachment = socket.deserializeAttachment() as Attachment;
      if (!attachment.tv && !attachment.silent)
        socket.serializeAttachment({ ...attachment, silent: true });
    }
    this.passLeadership();
    this.broadcast({ type: "lobby", lobby: this.lobby() });
  }
  /**
   * The person behind this device is there: they keep every place it holds,
   * and requests for those places end. True when the room has news to send.
   */
  private markPresent(own: Seat): boolean {
    const seats = this.controlledSeats(own);
    const stored = this.ctx.storage.sql
      .exec<{ k: string }>(
        "SELECT k FROM meta WHERE k=? OR k LIKE 'takeover:%'",
        `missed:${own}`,
      )
      .toArray()
      .map(({ k }) => k)
      .filter(
        (k) =>
          k === `missed:${own}` ||
          seats.some((seat) => k === `takeover:${seat}`),
      );
    if (!stored.length) return false;
    for (const key of stored)
      this.ctx.storage.sql.exec("DELETE FROM meta WHERE k=?", key);
    for (const seat of seats) this.dropClaims(seat);
    return true;
  }
  /** Nobody can ask for this place any more. */
  private dropClaims(seat: Seat): void {
    this.ctx.storage.sql.exec(
      "DELETE FROM meta WHERE k LIKE 'claim:%' AND v=?",
      JSON.stringify(seat),
    );
  }
  /**
   * A match never waits for a leader who is gone. The role goes clockwise to
   * the next person who is there with their own device, and stays with them. If
   * nobody is, it moves when somebody comes back. A lobby has its own rules.
   */
  private passLeadership(): boolean {
    if (!this.readState()) return false;
    const host = this.hostSeat();
    const seats = this.seats();
    const leads = (seat: Seat) =>
      seats.some(
        (entry) =>
          entry.seat === seat &&
          entry.control === "human" &&
          entry.token_hash !== null,
      );
    if (leads(host) && !this.deviceGone(host)) return false;
    const from = TABLE_ORDER.indexOf(host);
    const next = [
      ...TABLE_ORDER.slice(from + 1),
      ...TABLE_ORDER.slice(0, from),
    ].find(
      (seat) =>
        leads(seat) &&
        this.seatSockets(seat).length > 0 &&
        !this.deviceGone(seat),
    );
    if (next === undefined) return false;
    this.writeMeta("host", next);
    return true;
  }
  private localSeats(): { seat: Seat; controller: Seat }[] {
    if (!this.schemaReady) return [];
    return this.ctx.storage.sql
      .exec<{ seat: Seat; controller: Seat }>(
        "SELECT seat,controller FROM local_seats ORDER BY seat",
      )
      .toArray();
  }
  private controllerOf(seat: Seat): Seat {
    return (
      this.localSeats().find((entry) => entry.seat === seat)?.controller ?? seat
    );
  }
  /** The seats a device acts for: its own, then the local players it added. */
  private controlledSeats(seat: Seat): Seat[] {
    return [
      seat,
      ...this.localSeats()
        .filter((entry) => entry.controller === seat)
        .map((entry) => entry.seat),
    ];
  }
  /** Rooms created before leaders existed keep their creator, seat 0. */
  private hostSeat(): Seat {
    return this.readMeta<Seat>("host") ?? 0;
  }
  /**
   * In the lobby everyone stays where they sit, with open places between them.
   * A match needs its four corners first: when it starts, people and bots from
   * the last four places take the corners nobody chose. Nobody else moves, and
   * everyone keeps the figurine they had, chosen or not.
   */
  private fillCorners(): void {
    const seats = this.seats();
    const beside = seats.filter((entry) => SEAT_PLACES[entry.seat].rank > 0);
    const corners = SEATS.filter(
      (seat) =>
        SEAT_PLACES[seat].rank === 0 &&
        !seats.some((entry) => entry.seat === seat),
    );
    const moved = new Map<Seat, Seat>();
    for (const [index, corner] of corners.entries())
      if (beside[index]) moved.set(beside[index].seat, corner);
    if (!moved.size) return;
    const placeOf = (seat: Seat) => moved.get(seat) ?? seat;
    const locals = this.localSeats();
    const host = placeOf(this.hostSeat());
    this.ensureSeatColumns();
    this.ctx.storage.transactionSync(() => {
      for (const [seat, pawn] of assignPawns(seats))
        this.ctx.storage.sql.exec(
          "UPDATE seats SET pawn=? WHERE seat=?",
          pawn,
          seat,
        );
      for (const [seat, corner] of moved) {
        this.ctx.storage.sql.exec(
          "UPDATE seats SET seat=? WHERE seat=?",
          corner,
          seat,
        );
        this.ctx.storage.sql.exec(
          "UPDATE commands SET seat=? WHERE seat=?",
          corner,
          seat,
        );
        // A QR code on a screen still leads to its player once they moved.
        this.forgetDevices(corner);
        this.ctx.storage.sql.exec(
          "UPDATE devices SET seat=? WHERE seat=?",
          corner,
          seat,
        );
        this.ctx.storage.sql.exec(
          "UPDATE links SET seat=? WHERE seat=?",
          corner,
          seat,
        );
      }
      this.ctx.storage.sql.exec("DELETE FROM local_seats");
      for (const local of locals)
        this.ctx.storage.sql.exec(
          "INSERT INTO local_seats(seat,controller) VALUES(?,?)",
          placeOf(local.seat),
          placeOf(local.controller),
        );
      this.writeMeta("host", host);
    });
    const shifted: { socket: WebSocket; attachment: Attachment }[] = [];
    for (const socket of this.openSockets()) {
      const attachment = socket.deserializeAttachment() as Attachment | null;
      if (!attachment || attachment.departing || attachment.seat === null)
        continue;
      if (!moved.has(attachment.seat)) continue;
      attachment.seat = placeOf(attachment.seat);
      socket.serializeAttachment(attachment);
      shifted.push({ socket, attachment });
    }
    // All attachments must be updated before a welcome reports lobby presence.
    for (const { socket, attachment } of shifted)
      if (attachment.synced) this.welcome(socket, attachment, null);
  }
  private places(): readonly Seat[] {
    return placesOf(this.readMeta<number>("rulesVersion"));
  }
  /** A person arriving takes an open place, or a bot's once the room is full. */
  private freeSeat(): Seat | undefined {
    const seats = this.seats();
    return (
      this.places().find(
        (seat) => !seats.some((entry) => entry.seat === seat),
      ) ?? seats.find((entry) => entry.control === "bot")?.seat
    );
  }

  /** A television creates a room without a name, and without taking a place. */
  async init(
    roomCode: string,
    name: string | null,
    config: RoomConfig,
    bots = 0,
  ): Promise<RoomCredentials | null> {
    if (this.deletingRoom) return null;
    const token = newToken();
    const tokenHash = await hashToken(token);
    if (this.readMeta("room")) return null;
    const hadSchema = this.schemaReady;
    try {
      this.ctx.storage.transactionSync(() => {
        this.initializeSchema();
        this.writeMeta("room", {
          roomCode,
          config: withinADay(RoomConfigSchema.parse(config)),
          createdAt: Date.now(),
        } satisfies RoomMeta);
        this.writeMeta("stateVersion", CURRENT_STATE_VERSION);
        this.writeMeta("rulesVersion", RULES_VERSION);
        if (name === null) this.storeScreen(tokenHash, Date.now());
        else
          this.ctx.storage.sql.exec(
            "INSERT INTO seats(seat,name,control,token_hash) VALUES(0,?,'human',?)",
            name,
            tokenHash,
          );
        const names = name === null ? [] : [name];
        for (const seat of SEATS.slice(1, 1 + Math.max(0, bots))) {
          const botName = randomBotName(names);
          names.push(botName);
          this.ctx.storage.sql.exec(
            "INSERT INTO seats(seat,name,control,token_hash) VALUES(?,?,'bot',NULL)",
            seat,
            botName,
          );
        }
        this.ctx.storage.sql.exec(
          "INSERT INTO timers(kind,fire_at) VALUES('cleanup',?)",
          Date.now() + LOBBY_LIFETIME,
        );
      });
    } catch (error) {
      this.schemaReady = hadSchema;
      throw error;
    }
    await this.scheduleAlarm();
    return name === null
      ? { roomCode, seat: null, token, screen: true }
      : { roomCode, seat: 0, token };
  }

  private storeScreen(tokenHash: string, now: number): string {
    const id = newMemberId();
    this.ctx.storage.sql.exec(
      "INSERT INTO screens(id,token_hash,joined_at) VALUES(?,?,?)",
      id,
      tokenHash,
      now,
    );
    return id;
  }
  private forgetScreen(id: string): void {
    this.ctx.storage.sql.exec("DELETE FROM screens WHERE id=?", id);
    this.ctx.storage.sql.exec("DELETE FROM meta WHERE k=?", `asking:${id}`);
  }
  /** Until the leader lets it in, a screen shows nothing of the table. */
  private asksToShow(id: string): boolean {
    return this.readMeta<boolean>(`asking:${id}`) === true;
  }
  /** Somebody with a device of their own sits here, and can run the room. */
  private hasLeader(): boolean {
    return this.seats().some(
      (entry) => entry.control === "human" && entry.token_hash !== null,
    );
  }
  /**
   * A television, or any screen people look at together, shows the room from now
   * on. It sees what a waiting member sees and can never play or decide. A locked
   * room lists it, and the leader lets it in like anybody else.
   */
  async addScreen(
    /** What this screen kept from the last time it showed the room. */
    kept?: string,
  ): Promise<RoomCredentials | { error: string }> {
    const token = newToken();
    const tokenHash = await hashToken(token);
    const keptHash = kept === undefined ? null : await hashToken(kept);
    const room = this.readMeta<RoomMeta>("room");
    if (this.deletingRoom || !room) return { error: "room-not-found" };
    // Back from a power cut: it is the same television, already let in.
    if (
      kept !== undefined &&
      this.screens().some((screen) => screen.token_hash === keptHash)
    )
      return { roomCode: room.roomCode, seat: null, token: kept, screen: true };
    const asks = this.readMeta<boolean>("locked") === true && this.hasLeader();
    const now = Date.now();
    const screens = this.screens();
    // A television that was turned off gives way to the next one. One that only
    // asks never takes the place of one the leader let in.
    const gone =
      screens.length < MAX_SCREENS
        ? undefined
        : screens.find(
            (screen) =>
              screen.joined_at <= now - ARRIVAL_GRACE &&
              !this.screenSockets(screen.id).length &&
              (!asks || this.asksToShow(screen.id)),
          );
    if (screens.length >= MAX_SCREENS && !gone)
      return { error: "too-many-screens" };
    this.ctx.storage.transactionSync(() => {
      if (gone) {
        this.forgetScreen(gone.id);
        this.rememberRemoval(gone.token_hash, REMOVED_REASON);
      }
      const id = this.storeScreen(tokenHash, now);
      if (asks) this.writeMeta(`asking:${id}`, true);
    });
    this.broadcast({ type: "lobby", lobby: this.lobby() });
    return { roomCode: room.roomCode, seat: null, token, screen: true };
  }

  /**
   * Whoever holds the code a player's device just showed is that player, on one
   * more device. The code serves until that device has connected: an answer lost
   * on the way, or a page closed too soon, only takes another scan.
   *
   * `waiting` is a place in line this browser already had here, given up now: the
   * same person would otherwise sit down twice in the next lobby.
   */
  async linkDevice(
    key: string,
    waiting?: string,
  ): Promise<RoomCredentials | { error: string }> {
    const token = newToken();
    const [tokenHash, keyHash, waitingHash] = await Promise.all([
      hashToken(token),
      hashToken(key),
      waiting === undefined ? null : hashToken(waiting),
    ]);
    const room = this.readMeta<RoomMeta>("room");
    if (this.deletingRoom || !room) return { error: "room-not-found" };
    const now = Date.now();
    const link = this.ctx.storage.sql
      .exec<{ seat: Seat; device: string | null }>(
        "SELECT seat,device FROM links WHERE key_hash=? AND expires_at>?",
        keyHash,
        now,
      )
      .toArray()[0];
    const entry = this.seats().find(
      (candidate) =>
        candidate.seat === link?.seat && candidate.control === "human",
    );
    if (!link || !entry) return { error: "link-expired" };
    const seat = link.seat;
    const local = this.localSeats().some((each) => each.seat === seat);
    const devices = this.devices().filter((device) => device.seat === seat);
    // Whoever shares a screen has no other device yet: one that is listed never
    // came, like the one this very code already added.
    const unused = devices.filter(
      (device) => local || device.id === link.device,
    );
    const added = devices.filter((device) => !unused.includes(device));
    const gone =
      added.length < MAX_LINKED_DEVICES
        ? undefined
        : added.find(
            (device) =>
              device.joined_at <= now - ARRIVAL_GRACE &&
              !this.deviceSockets(seat, device.id).length,
          );
    if (added.length >= MAX_LINKED_DEVICES && !gone)
      return { error: "too-many-devices" };
    const member =
      waitingHash === null
        ? undefined
        : this.members().find(
            (candidate) => candidate.token_hash === waitingHash,
          );
    const id = newMemberId();
    this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      for (const device of gone ? [...unused, gone] : unused) {
        sql.exec("DELETE FROM devices WHERE id=?", device.id);
        this.rememberRemoval(device.token_hash, UNLINKED_REASON);
      }
      sql.exec(
        "INSERT INTO devices(id,seat,token_hash,joined_at) VALUES(?,?,?,?)",
        id,
        seat,
        tokenHash,
        now,
      );
      sql.exec("UPDATE links SET device=? WHERE seat=?", id, seat);
      if (member) {
        this.forgetMember(member.id);
        this.rememberRemoval(member.token_hash, LEFT_REASON);
      }
    });
    if (member) {
      this.dismiss(
        this.connectionsOf((attachment) => attachment.member === member.id),
        1008,
        LEFT_REASON,
      );
      this.broadcast({ type: "lobby", lobby: this.lobby() });
    }
    return { roomCode: room.roomCode, seat, token, linked: true };
  }
  /**
   * An added device connects: its code has served. Someone who shared a screen
   * leaves it only now, and plays, connects and disconnects with a device of
   * their own. Until then that screen could still answer for them.
   */
  private arriveOnDevice(seat: Seat, device: StoredDevice): boolean {
    const sql = this.ctx.storage.sql;
    if (!this.localSeats().some((each) => each.seat === seat)) {
      sql.exec("DELETE FROM links WHERE device=?", device.id);
      return false;
    }
    this.ctx.storage.transactionSync(() => {
      sql.exec(
        "UPDATE seats SET token_hash=? WHERE seat=?",
        device.token_hash,
        seat,
      );
      sql.exec("DELETE FROM local_seats WHERE seat=?", seat);
      this.forgetDevices(seat);
      // They are there after all, whatever the screen they shared let run out.
      this.dropClaims(seat);
    });
    return true;
  }

  /** Shows its player, and nobody else, a code that adds one device. */
  private async offerLink(
    socket: WebSocket,
    id: string,
    seat: Seat,
  ): Promise<void> {
    const key = newLinkKey();
    const keyHash = await hashToken(key);
    // Meanwhile the start of a match may have moved this device, or its player
    // may have disconnected it.
    const asking = socket.deserializeAttachment() as Attachment | null;
    const own = asking?.departing ? null : asking?.seat;
    if (own == null || this.deletingRoom)
      return this.reject(socket, id, "not-seated");
    if (!this.controlledSeats(own).includes(seat))
      return this.reject(socket, id, "not-your-seat");
    const allowances = this.allowances(
      this.seats().find((entry) => entry.seat === own)?.token_hash,
      own === this.hostSeat(),
    );
    if (!allowances) return this.reject(socket, id, "rate-limited");
    const expiresAt = Date.now() + LINK_LIFETIME;
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        "INSERT INTO links(seat,key_hash,expires_at) VALUES(?,?,?) ON CONFLICT(seat) DO UPDATE SET key_hash=excluded.key_hash,expires_at=excluded.expires_at,device=NULL",
        seat,
        keyHash,
        expiresAt,
      );
      this.writeMeta("allowances", allowances);
    });
    this.send(socket, { type: "link", id, seat, key, expiresAt });
    this.send(socket, { type: "ack", id });
  }

  /**
   * A player puts one of their devices away for good while another one is there:
   * the place stays theirs. When it is the device they came with, the other takes
   * over all it was for, players who shared its screen included.
   */
  private releaseDevice(
    seat: Seat,
    device: StoredDevice | undefined,
    tokenHash: string,
    others: readonly WebSocket[],
  ): void {
    const next = device
      ? undefined
      : this.devices().find((candidate) =>
          others.some(
            (socket) =>
              (socket.deserializeAttachment() as Attachment).device ===
              candidate.id,
          ),
        );
    this.ctx.storage.transactionSync(() => {
      const leaving = device ?? next;
      if (next)
        this.ctx.storage.sql.exec(
          "UPDATE seats SET token_hash=? WHERE seat=?",
          next.token_hash,
          seat,
        );
      if (leaving)
        this.ctx.storage.sql.exec("DELETE FROM devices WHERE id=?", leaving.id);
      // Nor does a code it may still show let anyone in.
      for (const place of this.controlledSeats(seat))
        this.ctx.storage.sql.exec("DELETE FROM links WHERE seat=?", place);
      // Another tab of the same device may sleep: it hears it when it wakes.
      this.rememberRemoval(tokenHash, LEFT_REASON);
    });
    const heirs = next ? this.deviceSockets(seat, next.id) : [];
    for (const socket of heirs)
      socket.serializeAttachment({
        ...(socket.deserializeAttachment() as Attachment),
        device: null,
      });
    this.broadcast({ type: "lobby", lobby: this.lobby() });
    // It was a device added to a place, and is now the one that has it.
    for (const socket of heirs) {
      const attachment = socket.deserializeAttachment() as Attachment;
      if (attachment.synced) this.welcome(socket, attachment, null);
    }
  }

  /**
   * An open lobby seats a newcomer at once, in an empty place or instead of a
   * bot when none is left. A locked room or a match holds them in the waiting
   * list instead: locked rooms until the leader admits them, matches until the
   * next lobby or until the leader hands them the place they ask for. A lock
   * without a leader stops nobody: whoever comes first leads the room.
   */
  async join(name: string): Promise<RoomCredentials | { error: string }> {
    if (this.deletingRoom) return { error: "room-not-found" };
    const token = newToken();
    const tokenHash = await hashToken(token);
    const room = this.readMeta<RoomMeta>("room");
    if (!room) return { error: "room-not-found" };
    const playing = this.readState() !== null;
    const needsLeader = !this.hasLeader();
    const locked = this.readMeta<boolean>("locked") === true && !needsLeader;
    // In a lobby where people hold every place, none could ever open up. During
    // a match any of them can go, and leave a place to the person who waits.
    const seat = this.freeSeat();
    if (seat === undefined && !playing) return { error: "room-full" };
    if (seat !== undefined && !playing && !locked) {
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO seats(seat,name,control,token_hash) VALUES(?,?,'human',?)",
          seat,
          name,
          tokenHash,
        );
        if (needsLeader) this.writeMeta("host", seat);
      });
      this.broadcast({ type: "lobby", lobby: this.lobby() });
      return { roomCode: room.roomCode, seat, token };
    }
    const members = this.members();
    const now = Date.now();
    // Someone who asked for a place and never opened the room gives way.
    const missing =
      members.length < MAX_WAITING
        ? undefined
        : members.find(
            (member) =>
              member.joined_at <= now - ARRIVAL_GRACE &&
              this.readMeta<boolean>(`arriving:${member.id}`) === true,
          );
    if (members.length >= MAX_WAITING && !missing)
      return { error: "room-full" };
    const id = newMemberId();
    this.ctx.storage.transactionSync(() => {
      if (missing) this.forgetMember(missing.id);
      this.ctx.storage.sql.exec(
        "INSERT INTO members(id,name,token_hash,approved,joined_at) VALUES(?,?,?,?,?)",
        id,
        name,
        tokenHash,
        locked ? 0 : 1,
        now,
      );
      // Until their first connection. Members saved without it had one.
      this.writeMeta(`arriving:${id}`, true);
    });
    this.broadcast({ type: "lobby", lobby: this.lobby() });
    return { roomCode: room.roomCode, seat: null, token };
  }

  /** Every socket, closing ones too, whose attachment fits. */
  private connectionsOf(test: (attachment: Attachment) => boolean) {
    // Promotion changes attachments but leaves connection-time tags unchanged.
    return this.ctx.getWebSockets().filter((socket) => {
      const attachment = socket.deserializeAttachment() as Attachment | null;
      return attachment !== null && test(attachment);
    });
  }
  private dismiss(
    connections: readonly WebSocket[],
    code: number,
    reason: string,
  ): void {
    for (const socket of connections) {
      const attachment = socket.deserializeAttachment() as Attachment;
      // Late callbacks must not mark a new occupant of the seat as absent.
      socket.serializeAttachment({ ...attachment, departing: true });
      socket.close(code, reason);
    }
  }
  /** Empties lobby places, with everything the room kept about them. */
  private releaseSeats(seats: readonly Seat[]): void {
    const sql = this.ctx.storage.sql;
    for (const seat of seats) {
      sql.exec("DELETE FROM seats WHERE seat=?", seat);
      sql.exec("DELETE FROM local_seats WHERE seat=?", seat);
      sql.exec("DELETE FROM commands WHERE seat=?", seat);
      this.forgetDevices(seat);
      sql.exec("DELETE FROM timers WHERE kind=?", `grace:${seat}`);
      sql.exec(
        "DELETE FROM meta WHERE k IN (?,?)",
        `takeover:${seat}`,
        `missed:${seat}`,
      );
    }
  }

  /** The player a capability belongs to, and which of their devices has it. */
  private playerOf(tokenHash: string): {
    entry: StoredSeat | undefined;
    device: StoredDevice | undefined;
  } {
    const device = this.devices().find(
      (candidate) => candidate.token_hash === tokenHash,
    );
    return {
      device,
      entry: this.seats().find(
        (candidate) =>
          candidate.control === "human" &&
          (device
            ? candidate.seat === device.seat
            : candidate.token_hash === tokenHash),
      ),
    };
  }
  /**
   * An explicit departure releases lobby places; a dropped socket does not. In a
   * running match the player may still come back: `seatKept` tells them so.
   */
  async leave(
    token: string,
  ): Promise<
    | { ok: true; seatKept: boolean }
    | { error: "room-not-found" | "unauthorized" }
  > {
    const tokenHash = await hashToken(token);
    if (this.deletingRoom || !this.readMeta("room"))
      return { error: "room-not-found" };
    const screen = this.screens().find(
      (candidate) => candidate.token_hash === tokenHash,
    );
    if (screen) {
      const connections = this.connectionsOf(
        (attachment) => attachment.screen === screen.id,
      );
      this.ctx.storage.transactionSync(() => this.forgetScreen(screen.id));
      this.dismiss(connections, 1008, LEFT_REASON);
      this.broadcast({ type: "lobby", lobby: this.lobby() });
      return { ok: true, seatKept: false };
    }
    const { entry, device } = this.playerOf(tokenHash);
    const member = entry
      ? undefined
      : this.members().find((candidate) => candidate.token_hash === tokenHash);
    if (!entry && !member) return { error: "unauthorized" };
    if (device && this.localSeats().some(({ seat }) => seat === device.seat)) {
      // It never connected: its player still shares somebody's screen.
      this.ctx.storage.sql.exec("DELETE FROM devices WHERE id=?", device.id);
      return { ok: true, seatKept: false };
    }
    const saved = this.readState();
    const others = entry
      ? this.socketsWhere(
          (attachment) =>
            attachment.seat === entry.seat &&
            (attachment.device ?? null) !== (device?.id ?? null),
        )
      : [];
    if (entry && others.length) {
      this.dismiss(
        this.connectionsOf(
          (attachment) =>
            attachment.seat === entry.seat &&
            (attachment.device ?? null) === (device?.id ?? null),
        ),
        1008,
        LEFT_REASON,
      );
      // The other device may be a phone in a pocket: whoever quits a match can
      // come back to it from the very device they quit it on.
      const seatKept = saved?.state.status === "active";
      if (seatKept) this.broadcast({ type: "lobby", lobby: this.lobby() });
      else this.releaseDevice(entry.seat, device, tokenHash, others);
      return { ok: true, seatKept };
    }
    const connections = this.connectionsOf((attachment) =>
      entry ? attachment.seat === entry.seat : attachment.member === member?.id,
    );
    const seats = entry ? this.controlledSeats(entry.seat) : [];
    if (member) {
      this.ctx.storage.transactionSync(() => this.forgetMember(member.id));
    } else if (!saved) {
      const humans = this.seats().filter(
        (candidate) =>
          !seats.includes(candidate.seat) &&
          candidate.control === "human" &&
          candidate.token_hash !== null,
      );
      const nextHost =
        humans.find(
          (candidate) => this.seatSockets(candidate.seat).length > 0,
        ) ?? humans[0];
      this.ctx.storage.transactionSync(() => {
        // Their other devices and tabs may sleep: they hear it when they wake.
        for (const other of [...this.seats(), ...this.devices()])
          if (seats.includes(other.seat) && other.token_hash !== null)
            this.rememberRemoval(other.token_hash, LEFT_REASON);
        this.releaseSeats(seats);
        if (seats.includes(this.hostSeat()))
          this.writeMeta("host", nextHost?.seat ?? 0);
        // A locked room cannot wait for approval from a leader who has left.
        if (!nextHost) {
          this.writeMeta("locked", false);
          this.writeMeta("streamer", false);
          this.admitEveryone();
        }
      });
    } else {
      this.startGrace(saved.state, seats);
    }
    this.dismiss(connections, 1008, LEFT_REASON);
    if (!saved) this.seatWaitingMembers();
    this.broadcast({ type: "lobby", lobby: this.lobby() });
    if (entry && saved) {
      for (const seat of seats)
        this.broadcast({ type: "presence", seat, status: "away" });
      await this.updateTimers();
    }
    return {
      ok: true,
      seatKept: entry !== undefined && saved?.state.status === "active",
    };
  }

  /**
   * The room plays for a device that stays away longer than this. After the
   * match only the leader matters: somebody has to open the next lobby.
   */
  private startGrace(state: GameState, seats: readonly Seat[]): void {
    for (const seat of seats)
      if (state.status === "active" || seat === this.hostSeat())
        this.ctx.storage.sql.exec(
          "INSERT OR IGNORE INTO timers(kind,fire_at) VALUES(?,?)",
          `grace:${seat}`,
          Date.now() + RECONNECT_GRACE,
        );
  }
  /**
   * A restart can drop every connection without a close callback. Players who
   * have none, and no takeover yet, get the grace that callback would start.
   */
  private startMissingGrace(state: GameState): void {
    this.startGrace(
      state,
      this.seats()
        .filter(
          ({ seat, control }) =>
            control === "human" &&
            !this.seatSockets(seat).length &&
            this.readMeta<boolean>(`takeover:${seat}`) !== true,
        )
        .map(({ seat }) => seat),
    );
  }

  private lobby(): LobbyState {
    const room = this.readMeta<RoomMeta>("room");
    if (!room) throw new Error("Room has not been initialized");
    const seats = this.seats();
    const locals = this.localSeats();
    const saved = this.readState();
    const pawns = assignPawns(seats);
    const connected = this.openSockets().flatMap((socket) => {
      const attachment = socket.deserializeAttachment() as Attachment | null;
      return attachment ? [attachment] : [];
    });
    const screens = this.screens().map(({ id }) => ({
      id,
      online: connected.some((attachment) => attachment.screen === id),
      ...(this.asksToShow(id) ? { asks: true as const } : {}),
    }));
    return {
      roomCode: room.roomCode,
      hostSeat: this.hostSeat(),
      locked: this.readMeta<boolean>("locked") === true,
      ...(this.readMeta<boolean>("streamer") === true
        ? { streamer: true as const }
        : {}),
      waiting: this.members().map((member) => ({
        id: member.id,
        name: member.name,
        approved: member.approved === 1,
        online: this.memberSockets(member.id).length > 0,
        wants: this.claimOf(member.id, saved),
      })),
      ...(screens.length ? { screens } : {}),
      ...(connected.some(({ tv }) => tv) ||
      screens.some(({ online, asks }) => online && !asks)
        ? { tv: true as const }
        : {}),
      ...(this.stepSockets().length ? { inStep: true as const } : {}),
      status: !saved
        ? "lobby"
        : saved.state.status === "finished"
          ? "finished"
          : "playing",
      config: {
        ...room.config,
        botDifficulty: room.config.botDifficulty ?? "medium",
      },
      ...frozenRules(this.readMeta<number>("rulesVersion")),
      seats: this.places().map((seat) => {
        const entry = seats.find((candidate) => candidate.seat === seat);
        const controller =
          locals.find((local) => local.seat === seat)?.controller ?? null;
        const absent =
          entry?.control === "human" && this.seatRefusal(seat, saved) === null;
        const missed =
          saved && entry?.control === "human" && controller === null
            ? this.missedDecisions(seat).count
            : 0;
        const playing = connected.filter(
          (attachment) => attachment.seat === (controller ?? seat),
        );
        const devices = new Set(playing.map(({ device }) => device ?? null))
          .size;
        // A page that reloads can leave a connection behind that never asks for
        // the room: nobody answers there.
        const answering = playing.filter(({ synced }) => synced);
        return {
          seat,
          name: entry?.name ?? "Place libre",
          control: entry?.control ?? null,
          ...(entry?.control === "bot"
            ? {
                botDifficulty:
                  entry.botDifficulty ?? room.config.botDifficulty ?? "medium",
              }
            : {}),
          pawn: pawns.get(seat) ?? null,
          online: playing.length > 0,
          controller,
          ...(absent ? { absent } : {}),
          ...(missed ? { missed } : {}),
          ...(controller === null && devices > 1 ? { devices } : {}),
          ...(answering.some(({ tv }) => tv) &&
          answering.every(({ tv, silent }) => tv || silent)
            ? { tvOnly: true as const }
            : {}),
        };
      }),
    };
  }

  /**
   * In a lobby, admitted people who are present take open places, then bots'
   * places. Their sockets stay open and are welcomed again in their new seat.
   */
  private seatWaitingMembers(): boolean {
    if (this.readState()) return false;
    let seated = false;
    for (const member of this.members()) {
      if (member.approved !== 1 || !this.memberSockets(member.id).length)
        continue;
      const seat = this.freeSeat();
      if (seat === undefined) break;
      const needsLeader = !this.hasLeader();
      this.ctx.storage.transactionSync(() => {
        this.ctx.storage.sql.exec(
          "INSERT OR REPLACE INTO seats(seat,name,control,token_hash) VALUES(?,?,'human',?)",
          seat,
          member.name,
          member.token_hash,
        );
        this.forgetMember(member.id);
        if (needsLeader) this.writeMeta("host", seat);
      });
      this.promote(member.id, seat);
      seated = true;
    }
    return seated;
  }
  private promote(member: string, seat: Seat): void {
    for (const socket of this.memberSockets(member)) {
      const attachment = socket.deserializeAttachment() as Attachment;
      attachment.seat = seat;
      attachment.member = null;
      socket.serializeAttachment(attachment);
      if (attachment.synced) this.welcome(socket, attachment, null);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/health"))
      return Response.json({ kind: "game-room", status: "ok" });
    const upgrade =
      request.headers.get("Upgrade")?.toLowerCase() === "websocket";
    if (this.deletingRoom || !this.readMeta("room"))
      // A connection gets the same answer for an unknown room and token.
      return upgrade
        ? Response.json({ error: "unauthorized" }, { status: 401 })
        : Response.json({ error: "room-not-found" }, { status: 404 });
    try {
      this.readState();
    } catch {
      return Response.json(
        { error: "incompatible-saved-match" },
        { status: 409 },
      );
    }
    if (!upgrade) {
      // Who is inside is for the people in the room; they get it on connecting.
      const { status, locked } = this.lobby();
      return Response.json(
        { status, locked },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (request.headers.get("Origin") !== url.origin)
      return Response.json({ error: "origin-rejected" }, { status: 403 });
    const token = request.headers
      .get("Sec-WebSocket-Protocol")
      ?.split(",")
      .map((part) => part.trim())
      .find((part) => part.startsWith("seat."))
      ?.slice(5);
    if (!token || !/^[a-f0-9]{64}$/.test(token))
      return Response.json({ error: "unauthorized" }, { status: 401 });
    const tokenHash = await hashToken(token);
    const player = this.playerOf(tokenHash);
    const { entry } = player;
    const settled =
      entry !== undefined &&
      player.device !== undefined &&
      this.arriveOnDevice(entry.seat, player.device);
    const device = settled ? undefined : player.device;
    const member = entry
      ? undefined
      : this.members().find((candidate) => candidate.token_hash === tokenHash);
    const screen =
      entry || member
        ? undefined
        : this.screens().find(
            (candidate) => candidate.token_hash === tokenHash,
          );
    if (!entry && !member && !screen) {
      const replacedBy = this.readMeta<string>(`replaced:${tokenHash}`);
      if (replacedBy !== null)
        return this.tellGone(`replaced:${tokenHash}`, { replacedBy });
      const removed = this.readMeta<string>(`removed:${tokenHash}`);
      if (removed !== null)
        return this.tellGone(`removed:${tokenHash}`, { removed });
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    const existing = entry
      ? this.deviceSockets(entry.seat, device?.id ?? null)
      : screen
        ? this.screenSockets(screen.id)
        : this.memberSockets(member?.id ?? "");
    this.makeRoom(existing);
    if (member)
      this.ctx.storage.sql.exec(
        "DELETE FROM meta WHERE k=?",
        `arriving:${member.id}`,
      );
    const pair = new WebSocketPair();
    // Tags name the socket at connection time for inspection only. A waiting
    // member's socket can take a seat later, so the room reads attachments.
    this.ctx.acceptWebSocket(pair[1], [
      entry
        ? `seat:${entry.seat}`
        : screen
          ? `screen:${screen.id}`
          : `member:${member?.id}`,
    ]);
    pair[1].serializeAttachment({
      seat: entry?.seat ?? null,
      member: member?.id ?? null,
      screen: screen?.id ?? null,
      device: device?.id ?? null,
      synced: false,
      invalid: 0,
      tokens: 40,
      rateAt: Date.now(),
      presentAt: Date.now(),
      workerDiagnostics: workerDiagnostics(request),
    } satisfies Attachment);
    // The device is back for its own seat and every local player on it.
    if (entry) {
      for (const seat of this.controlledSeats(entry.seat))
        this.ctx.storage.sql.exec(
          "DELETE FROM timers WHERE kind=?",
          `grace:${seat}`,
        );
      this.markPresent(entry.seat);
      // They left the screen they shared, which shows a player less from now on.
      if (settled) this.broadcast({ type: "lobby", lobby: this.lobby() });
    }
    // A screen or a spectator may be the first one back after a restart.
    await this.updateTimers();
    return new Response(null, {
      status: 101,
      webSocket: pair[0],
      headers: { "Sec-WebSocket-Protocol": "polytour" },
    });
  }

  /**
   * One device has at most two connections, and the newest always gets in: a
   * network that dropped can leave dead ones behind for a while. One that never
   * asked for the room gives way first, then the one silent for the longest.
   */
  private makeRoom(existing: readonly WebSocket[]): void {
    const quietest = existing
      .map((socket) => ({
        socket,
        attachment: socket.deserializeAttachment() as Attachment,
      }))
      .sort(
        (a, b) =>
          Number(a.attachment.synced) - Number(b.attachment.synced) ||
          a.attachment.rateAt - b.attachment.rateAt,
      );
    for (const { socket, attachment } of quietest.slice(
      0,
      Math.max(0, existing.length - 1),
    )) {
      socket.serializeAttachment({ ...attachment, departing: true });
      socket.close(OPENED_ELSEWHERE_CODE, "Opened elsewhere");
    }
  }

  /**
   * Browsers hide the status of a refused upgrade, so a player whose place was
   * given away, or whom the leader sent away, gets a socket that only says so.
   * It closes on the first message: a close sent along with the upgrade can
   * overtake it, and the browser then never hears the reason.
   */
  private tellGone(
    tag: string,
    news: Pick<Attachment, "replacedBy" | "removed">,
  ): Response {
    if (this.ctx.getWebSockets(tag).length >= 2)
      return Response.json({ error: "too-many-connections" }, { status: 429 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [tag]);
    pair[1].serializeAttachment({
      seat: null,
      synced: false,
      departing: true,
      ...news,
      invalid: 0,
      tokens: 0,
      rateAt: Date.now(),
    } satisfies Attachment);
    return new Response(null, {
      status: 101,
      webSocket: pair[0],
      headers: { "Sec-WebSocket-Protocol": "polytour" },
    });
  }

  private send(socket: WebSocket, message: ServerMessage): void {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      /* Persisted state remains recoverable after a dropped socket. */
    }
  }
  private broadcast(message: ServerMessage): void {
    for (const socket of this.openSockets()) {
      const attachment = socket.deserializeAttachment() as Attachment | null;
      if (attachment?.synced) this.send(socket, message);
    }
  }
  /**
   * Passes on what the deciding player looks at. Only a space they may really
   * choose goes out, so nobody can be misled; anything else is just dropped.
   */
  private consider(
    from: WebSocket,
    attachment: Attachment,
    message: Extract<ClientMessage, { type: "consider" }>,
    state: GameState | null,
  ): void {
    const seat = message.seat ?? attachment.seat;
    if (
      attachment.seat === null ||
      seat === null ||
      state?.pending?.seat !== seat ||
      !this.controlledSeats(attachment.seat).includes(seat) ||
      (message.tile !== null &&
        !legalActions(state, seat).some(
          (action) => "tile" in action && action.tile === message.tile,
        ))
    )
      return;
    for (const socket of this.openSockets()) {
      const other = socket.deserializeAttachment() as Attachment | null;
      if (socket !== from && other?.synced)
        this.send(socket, { type: "considering", seat, tile: message.tile });
    }
  }
  private stepDevices(): StepDevice[] {
    return this.openSockets().flatMap((socket) => {
      const other = socket.deserializeAttachment() as Attachment | null;
      return other?.synced && other.step
        ? [{ socket, as: other.step, music: other.music }]
        : [];
    });
  }
  /**
   * The devices that keep in step: televisions, and phones without a board in
   * front of them. None unless both are here, so that nothing is said to nobody.
   */
  private stepSockets(): StepDevice[] {
    const devices = this.stepDevices();
    return (["tv", "controller"] as const).every((as) =>
      devices.some((device) => device.as === as),
    )
      ? devices
      : [];
  }
  /**
   * Passes on what a television has shown, or what somebody has read there. It
   * names an event of this match, and each connection tells an event only once.
   * It is worth a moment: nothing is stored, and nobody answers. Returns whether
   * the others heard it.
   */
  private passOn(
    from: WebSocket,
    attachment: Attachment,
    { type, seq }: Extract<ClientMessage, { type: "shown" | "skip" }>,
  ): boolean {
    const devices = this.stepSockets();
    if (!devices.length || seq <= (attachment.told?.[type] ?? 0)) return false;
    if (type === "shown") {
      const last = this.ctx.storage.sql
        .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
        .toArray()[0];
      if (!last || seq > last.seq) return false;
    } else if (
      // Nobody has read what no television has shown.
      !devices.some(({ socket }) => {
        const other = socket.deserializeAttachment() as Attachment | null;
        return (other?.told?.shown ?? 0) >= seq;
      })
    )
      return false;
    attachment.told = { ...attachment.told, [type]: seq };
    from.serializeAttachment(attachment);
    for (const { socket } of devices) {
      if (socket === from) continue;
      this.send(socket, { type, seq });
      if (type === "shown") this.noteShown(socket, seq);
    }
    return true;
  }
  /**
   * Whoever heard that an event is on screen knows it as well as the television
   * that told it, which may leave in the middle of it.
   */
  private noteShown(socket: WebSocket, seq: number): void {
    const other = socket.deserializeAttachment() as Attachment;
    other.told = {
      ...other.told,
      shown: Math.max(seq, other.told?.shown ?? 0),
    };
    socket.serializeAttachment(other);
  }
  /**
   * The phones play their music along with a television. When there are several,
   * the first one that tells of a piece leads for that piece: phones that follow
   * each in turn would jump back and forth. Only its attachment keeps the word,
   * for the phones that come later.
   */
  private passMusic(
    from: WebSocket,
    attachment: Attachment,
    { startsAt, late }: MusicPlace,
  ): void {
    const devices = this.stepDevices();
    const { music, screen, seat, device } = attachment;
    if (music?.startsAt === startsAt && music.late === late) return;
    const others = devices.flatMap(({ socket, music }) =>
      music && socket !== from
        ? [{ socket, its: socket.deserializeAttachment() as Attachment }]
        : [],
    );
    // A connection that the network lost still counts as open for a while: what
    // this same television told there is not the word of another one.
    if (
      others.some(
        ({ its }) =>
          its.music?.startsAt === startsAt &&
          (its.screen !== screen || its.seat !== seat || its.device !== device),
      )
    )
      return;
    // One word at a time: what another one told of is over.
    for (const { socket, its } of others)
      socket.serializeAttachment({ ...its, music: undefined });
    attachment.music = { startsAt, late };
    from.serializeAttachment(attachment);
    for (const { socket, as } of devices)
      if (as === "controller")
        this.send(socket, { type: "music", startsAt, late });
  }
  /**
   * A bot waits until everybody has seen what opens its decision, so it answers
   * as much sooner as they read faster. Only when nobody has a board of their
   * own, on which the same card is still open. The engine decides nothing by it.
   */
  private async hurryBot(
    saved: { state: GameState; seq: number },
    seq: number,
  ): Promise<void> {
    const opensAt = decisionOpensAt(saved.state);
    const answersAt = botDecisionAt(saved.state);
    if (opensAt === null || answersAt === null) return;
    const boards = this.openSockets().some((socket) => {
      const other = socket.deserializeAttachment() as Attachment | null;
      return other?.synced === true && other.step === undefined;
    });
    if (boards) return;
    // A television further behind than that catches up by itself.
    const events = this.eventsFrom(seq, HURRY_ANSWERS);
    const [read, ...left] = events;
    if (events.at(-1)?.seq !== saved.seq || !isRead(read.event)) return;
    const at =
      Date.now() +
      afterReading(read.event) +
      animationBudget(left.map(({ event }) => event)) +
      (answersAt - opensAt);
    // Only a bot that already waits has this timer.
    const moved = this.ctx.storage.sql.exec(
      "UPDATE timers SET fire_at=? WHERE kind='bot' AND fire_at>?",
      at,
      at,
    ).rowsWritten;
    if (moved) await this.scheduleAlarm();
  }
  /** The saved events from this one on, over this many answers of the room. */
  private eventsFrom(seq: number, answers: number) {
    return this.ctx.storage.sql
      .exec<EventRow>(
        "SELECT seq,json,NULL AS proof FROM events WHERE seq>=? ORDER BY seq LIMIT ?",
        seq,
        answers,
      )
      .toArray()
      .flatMap((row) => readEvents(row).events)
      .filter((entry) => entry.seq >= seq);
  }
  /** The others only hear it when the first one arrives, or the last one goes. */
  private changeStep(
    socket: WebSocket,
    attachment: Attachment,
    as: "tv" | "controller" | null,
  ): void {
    const television = attachment.screen
      ? !this.asksToShow(attachment.screen)
      : attachment.tv === true;
    if (
      (attachment.step ?? null) === as ||
      (as === "tv" && !television) ||
      (as === "controller" && (television || attachment.screen))
    )
      return;
    const before = this.stepSockets().length > 0;
    attachment.step = as ?? undefined;
    // It tells its place again: its music stopped while nobody looked at it.
    attachment.music = undefined;
    socket.serializeAttachment(attachment);
    if (before !== this.stepSockets().length > 0) {
      attachment.tokens -= DISPLAY_COST;
      socket.serializeAttachment(attachment);
      this.broadcast({ type: "lobby", lobby: this.lobby() });
    }
    if (as === "controller") {
      const music = this.stepDevices().find((device) => device.music)?.music;
      if (music) this.send(socket, { type: "music", ...music });
    }
    // A phone that showed the board until now, or its only television: it would
    // wait in vain for what was told in the meantime.
    const shown = Math.max(
      0,
      ...this.stepSockets().map(({ socket: each }) => {
        const other = each.deserializeAttachment() as Attachment;
        return other.told?.shown ?? 0;
      }),
    );
    if (!as || !shown) return;
    this.send(socket, { type: "shown", seq: shown });
    this.noteShown(socket, shown);
  }
  private reject(
    socket: WebSocket,
    id: string,
    reason: string,
    message?: string,
  ): void {
    this.send(socket, { type: "reject", id, reason, message });
  }

  private roomDiagnostics(attachment: Attachment): RoomDiagnostics {
    const peers = new Map<Seat, RoomDiagnostics["peers"][number]>();
    const ownPoint = attachment.workerDiagnostics?.cloudflare;
    if (attachment.seat !== null)
      peers.set(attachment.seat, {
        seat: attachment.seat,
        colo: ownPoint?.colo ?? null,
        location: ownPoint?.location ?? null,
        region: ownPoint?.region ?? null,
      });
    // Players see each other's entry points. Someone without a place has none
    // to show, and sees only their own route.
    for (const socket of attachment.seat === null ? [] : this.openSockets()) {
      const peer = socket.deserializeAttachment() as Attachment | null;
      if (!peer?.synced || peer.seat === null || peers.has(peer.seat)) continue;
      const point = peer.workerDiagnostics?.cloudflare;
      peers.set(peer.seat, {
        seat: peer.seat,
        colo: point?.colo ?? null,
        location: point?.location ?? null,
        region: point?.region ?? null,
      });
    }
    const jurisdiction = this.ctx.id.jurisdiction;
    return {
      worker: attachment.workerDiagnostics ?? {
        worker: "polytour",
        hostname: "Unknown",
        runtime: "unknown",
        cloudflare: null,
      },
      room: {
        className: "GameRoom",
        storage: "sqlite",
        location: null,
        jurisdiction:
          jurisdiction === "eu" || jurisdiction === "fedramp"
            ? jurisdiction
            : null,
      },
      peers: [...peers.values()].sort((left, right) => left.seat - right.seat),
    };
  }

  async webSocketMessage(
    socket: WebSocket,
    frame: string | ArrayBuffer,
  ): Promise<void> {
    if (
      this.deletingRoom ||
      !this.schemaReady ||
      socket.readyState !== WebSocket.OPEN
    )
      return socket.close(1000, "Room expired");
    const attachment = socket.deserializeAttachment() as Attachment | null;
    if (!attachment) return socket.close(1008, "Session missing");
    if (attachment.replacedBy !== undefined)
      return socket.close(SEAT_GIVEN_CODE, attachment.replacedBy);
    if (attachment.removed !== undefined)
      return socket.close(NOT_ADMITTED_CODE, attachment.removed);
    if (attachment.departing) return socket.close(1008, LEFT_REASON);
    const now = Date.now();
    attachment.tokens =
      Math.min(40, attachment.tokens + (now - attachment.rateAt) * 0.02) - 1;
    attachment.rateAt = now;
    if (attachment.tokens < 0) return socket.close(1008, "Message limit");
    let parsed: ReturnType<typeof ClientMessageSchema.safeParse>;
    try {
      if (
        typeof frame !== "string" ||
        new TextEncoder().encode(frame).byteLength > 4096
      )
        throw new Error("Invalid frame");
      parsed = ClientMessageSchema.safeParse(JSON.parse(frame));
    } catch {
      parsed = ClientMessageSchema.safeParse(null);
    }
    if (!parsed.success) {
      attachment.invalid += 1;
      socket.serializeAttachment(attachment);
      if (attachment.invalid >= 3) socket.close(1008, "Invalid messages");
      else if (attachment.synced) this.reject(socket, "invalid", "malformed");
      return;
    }
    const message = parsed.data as ClientMessage;
    socket.serializeAttachment(attachment);
    // Clock sync needs only connection identity, not a full SQLite state read.
    if (message.type === "ping") {
      if (attachment.synced)
        this.send(socket, { type: "pong", t: message.t, serverNow: now });
      return;
    }
    // Authenticated attachments are sufficient; diagnostics never read game SQL.
    if (message.type === "debug-info") {
      if (attachment.synced)
        this.send(socket, {
          type: "room-diagnostics",
          value: this.roomDiagnostics(attachment),
        });
      return;
    }
    // A television says this by itself, about once a roll: it is no sign of
    // life, and the state of the match has nothing to do with it.
    if (message.type === "shown") {
      if (attachment.synced && attachment.step === "tv")
        this.passOn(socket, attachment, message);
      return;
    }
    if (message.type === "music") {
      if (attachment.synced && attachment.step === "tv")
        this.passMusic(socket, attachment, message);
      return;
    }
    let saved: { state: GameState; seq: number } | null;
    try {
      // A lobby has frozen versions before its first game state is written.
      saved = this.readState();
    } catch {
      return this.reject(
        socket,
        "id" in message ? message.id : message.type,
        "incompatible-saved-match",
      );
    }
    if (message.type === "sync")
      return this.sync(socket, attachment, message.lastSeq);
    if (!attachment.synced) return;
    if (message.type === "display") {
      if (attachment.seat === null || (attachment.tv === true) === message.tv)
        return;
      attachment.tokens -= DISPLAY_COST;
      attachment.tv = message.tv;
      // It says next what it does for the others in this display.
      attachment.step = undefined;
      socket.serializeAttachment(attachment);
      this.broadcast({ type: "lobby", lobby: this.lobby() });
      return;
    }
    if (message.type === "step") {
      this.changeStep(socket, attachment, message.as);
      return;
    }
    // Whatever a person does here proves they are there, even a refused choice.
    // Syncs and pings do not: an abandoned screen sends those by itself.
    if (
      attachment.seat !== null &&
      (message.type !== "consider" || message.tile !== null)
    ) {
      const awake = attachment.silent === true;
      attachment.presentAt = now;
      attachment.silent = false;
      socket.serializeAttachment(attachment);
      if (this.markPresent(attachment.seat) || awake) {
        this.passLeadership();
        this.broadcast({ type: "lobby", lobby: this.lobby() });
      }
    }
    if (message.type === "here") return;
    if (message.type === "consider")
      return this.consider(socket, attachment, message, saved?.state ?? null);
    if (message.type === "skip") {
      // Whoever only watches waits like everybody else.
      if (
        attachment.step &&
        (attachment.seat !== null || attachment.screen) &&
        this.passOn(socket, attachment, message) &&
        saved
      )
        await this.hurryBot(saved, message.seq);
      return;
    }
    if (message.type === "lobby")
      return this.handleLobby(socket, attachment, message);
    if (attachment.seat === null)
      return this.reject(socket, message.id, "not-seated");
    // A device acts for its own seat, or names one of its local players.
    const seat = message.seat ?? attachment.seat;
    if (!this.controlledSeats(attachment.seat).includes(seat))
      return this.reject(socket, message.id, "not-your-seat");
    if (!saved) return this.reject(socket, message.id, "game-not-started");
    // Play goes on while people agree on a pause: a move they had not seen yet
    // changes nothing about what they ask or answer.
    const outOfPlay =
      message.action.type === "RequestPause" ||
      message.action.type === "VotePause";
    if (outOfPlay ? message.atSeq > saved.seq : message.atSeq !== saved.seq)
      return this.reject(socket, message.id, "stale");
    if (
      saved.state.status === "active" &&
      saved.state.pause?.kind !== "paused" &&
      saved.state.matchDeadline !== null &&
      now >= saved.state.matchDeadline
    ) {
      const ended = applyTimeout(saved.state, createEngineContext(now));
      this.persist(ended.state, ended.events, undefined, undefined, true);
      await this.scheduleAlarm();
      return this.reject(socket, message.id, "game-over");
    }
    if (this.readMeta("pendingDice"))
      return this.reject(socket, message.id, "randomness-pending");
    if (this.commandUsed(seat, message.id))
      return this.reject(socket, message.id, "duplicate");
    const pauseAction = outOfPlay || message.action.type === "ResumeGame";
    if (!pauseAction && saved.state.pause?.kind === "paused")
      return this.reject(socket, message.id, "game-paused");
    // Input handling can precede a delayed alarm. Starting a pause cannot freeze
    // an already spent decision; apply its default before accepting that request.
    if (
      saved.state.pause?.kind !== "paused" &&
      saved.state.pending &&
      now >= saved.state.pending.deadline
    ) {
      if (message.action.type === "RequestPause") {
        await this.expireDecision(saved);
        return this.reject(socket, message.id, "stale");
      }
      if (!pauseAction)
        return this.reject(socket, message.id, "decision-expired");
    }
    if (
      !pauseAction &&
      !isLegalAction(toPublic(saved.state), seat, message.action)
    )
      return this.reject(
        socket,
        message.id,
        saved.state.activeSeat !== seat ? "not-your-turn" : "illegal-action",
      );
    if (message.action.type === "Roll") {
      await this.beginDice(seat, message.action, message.id, saved.seq);
      this.send(socket, { type: "ack", id: message.id });
      return;
    }
    // Grace takeover is metadata only: disconnected humans still vote.
    const pauseSeats = saved.state.players
      .filter((player) => player.control === "human" && !player.bankrupt)
      .map((player) => player.seat);
    // A vote has its own cooldown. Someone alone needs none until they open and
    // close the menu without end; resuming is never refused.
    const solo =
      message.action.type === "RequestPause" && pauseSeats.length === 1;
    const allowances = solo
      ? allowSoloPause(this.readMeta<Allowances>("allowances"), now)
      : null;
    if (solo && !allowances)
      return this.reject(socket, message.id, "rate-limited");
    const result = applyAction(saved.state, seat, message.action, {
      ...createEngineContext(now),
      pauseSeats,
    });
    if (!result.ok)
      return this.reject(
        socket,
        message.id,
        result.error.code,
        result.error.message,
      );
    this.persist(
      result.state,
      result.events,
      { seat, id: message.id },
      undefined,
      false,
      allowances ? () => this.writeMeta("allowances", allowances) : undefined,
    );
    // Everybody has just agreed to this break: it says nothing about who is there.
    if (
      result.state.pause?.kind === "paused" &&
      saved.state.pause?.kind !== "paused" &&
      this.ctx.storage.sql.exec("DELETE FROM meta WHERE k LIKE 'missed:%'")
        .rowsWritten > 0
    )
      this.broadcast({ type: "lobby", lobby: this.lobby() });
    this.send(socket, { type: "ack", id: message.id });
    await this.scheduleAlarm();
  }

  private async sync(
    socket: WebSocket,
    attachment: Attachment,
    lastSeq: number | null,
  ): Promise<void> {
    const arriving = !attachment.synced;
    // Before the welcome: their screen never shows a pause that ends with it.
    const resumed =
      arriving && attachment.seat !== null && this.resumeFor(attachment.seat);
    // An admitted person coming back to an open lobby place takes it now.
    let current = attachment;
    const seated = Boolean(current.member) && this.seatWaitingMembers();
    if (seated) current = socket.deserializeAttachment() as Attachment;
    // The first person back in a match takes the lead from a leader who is gone.
    const led = this.passLeadership();
    this.welcome(socket, current, lastSeq);
    // Asking for the state again is no news for the others.
    if (arriving || seated || led)
      this.broadcast({ type: "lobby", lobby: this.lobby() });
    if (current.seat !== null && (arriving || seated))
      for (const seat of this.controlledSeats(current.seat))
        this.broadcast({ type: "presence", seat, status: "online" });
    if (resumed) await this.scheduleAlarm();
  }

  private welcome(
    socket: WebSocket,
    attachment: Attachment,
    lastSeq: number | null,
  ): void {
    const saved = this.readState();
    const seq = saved?.seq ?? 0;
    const replay =
      saved !== null &&
      lastSeq !== null &&
      lastSeq <= seq &&
      seq - lastSeq <= 500 &&
      (lastSeq === seq || this.mayReplay(attachment));
    const pending = this.readMeta<PendingDice>("pendingDice");
    const lastProof = this.ctx.storage.sql
      .exec<{ proof: string }>(
        "SELECT proof FROM events WHERE seq>? AND proof IS NOT NULL ORDER BY seq DESC LIMIT 1",
        seq - PROOF_LOOKBACK,
      )
      .toArray()[0];
    this.send(socket, {
      type: "welcome",
      protocolVersion: PROTOCOL_VERSION,
      roomDebugVersion: ROOM_DEBUG_VERSION,
      stepVersion: STEP_VERSION,
      you: {
        seat: attachment.seat,
        member: attachment.member ?? null,
        ...(attachment.screen != null ? { screen: attachment.screen } : {}),
        ...(attachment.device != null ? { linked: true as const } : {}),
      },
      seq,
      snapshot: saved && !replay ? toPublic(saved.state) : null,
      lobby: this.lobby(),
      randomness: pending
        ? { status: "waiting", commitment: pending.commitment }
        : lastProof
          ? {
              status: "resolved",
              proof: JSON.parse(lastProof.proof) as DiceProof,
            }
          : null,
    });
    attachment.synced = true;
    // The events of the next match are counted from one again.
    attachment.told = undefined;
    socket.serializeAttachment(attachment);
    if (replay && lastSeq !== null && lastSeq < seq) {
      const rows = this.ctx.storage.sql
        .exec<EventRow>(
          "SELECT seq,json,proof FROM events WHERE seq>? ORDER BY seq",
          lastSeq,
        )
        .toArray()
        .map(readEvents);
      // The first row may begin with events this device already has.
      const missed = (entry: { seq: number }) => entry.seq > lastSeq;
      this.send(socket, {
        type: "events",
        fromSeq: lastSeq + 1,
        toSeq: seq,
        events: rows.flatMap(({ events }) =>
          events.filter(missed).map(({ event }) => event),
        ),
        proofs: rows.flatMap(({ proofs }) => proofs.filter(missed)),
      });
    }
  }

  /**
   * Sending events again reads each of them. One person gets that every few
   * seconds, whatever the number of connections; a snapshot answers in between.
   */
  private mayReplay(attachment: Attachment): boolean {
    const person =
      attachment.screen ??
      attachment.member ??
      `${attachment.seat}:${attachment.device ?? ""}`;
    const now = Date.now();
    for (const [other, at] of this.replayedAt)
      if (now - at >= REPLAY_INTERVAL) this.replayedAt.delete(other);
    if (this.replayedAt.has(person)) return false;
    this.replayedAt.set(person, now);
    return true;
  }

  private commandUsed(seat: Seat, id: string): boolean {
    const { sql } = this.ctx.storage;
    return (
      sql
        .exec("SELECT id FROM commands WHERE seat=? AND id=?", seat, id)
        .toArray().length > 0 ||
      sql
        .exec(
          "SELECT seq FROM (SELECT seq,json FROM events ORDER BY seq DESC LIMIT ?) WHERE instr(json,?)=1",
          COMMAND_LOOKBACK,
          `{"command":${JSON.stringify(`${seat}:${id}`)},`,
        )
        .toArray().length > 0
    );
  }
  /** For what leaves no events, or no sequence that refuses it a second time. */
  private rememberCommand(seat: Seat, id: string): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO commands(seat,id) VALUES(?,?)",
      seat,
      id,
    );
  }

  /** The door is open to all: whoever stood at it is in. */
  private admitEveryone(): void {
    this.ctx.storage.sql.exec("UPDATE members SET approved=1 WHERE approved=0");
    this.ctx.storage.sql.exec("DELETE FROM meta WHERE k LIKE 'asking:%'");
  }

  /**
   * A screen that is being filmed may close the door behind itself, never open
   * it: only the leader does that, from their own device.
   */
  private closeFromScreen(
    attachment: Attachment,
    message: Extract<ClientMessage, { type: "lobby" }>,
  ): boolean {
    if (
      attachment.screen == null ||
      message.op.type !== "lock" ||
      !message.op.locked ||
      message.op.streamer !== undefined ||
      this.asksToShow(attachment.screen)
    )
      return false;
    if (this.readMeta<boolean>("locked") !== true) {
      this.writeMeta("locked", true);
      this.broadcast({ type: "lobby", lobby: this.lobby() });
    }
    return true;
  }

  /**
   * Room operations. The leader runs the room; any seated device may also add
   * a player who shares its screen, and remove that player again.
   */
  private async handleLobby(
    socket: WebSocket,
    attachment: Attachment,
    message: Extract<ClientMessage, { type: "lobby" }>,
  ): Promise<void> {
    const seat = attachment.seat;
    if (message.op.type === "claim-seat")
      return this.claimSeat(socket, attachment, message.id, message.op.seat);
    if (seat === null && this.closeFromScreen(attachment, message))
      return this.send(socket, { type: "ack", id: message.id });
    if (seat === null) return this.reject(socket, message.id, "not-seated");
    if (message.op.type === "link-device")
      return this.offerLink(socket, message.id, message.op.seat);
    if (this.commandUsed(seat, message.id))
      return this.reject(socket, message.id, "duplicate");
    const room = this.readMeta<RoomMeta>("room");
    if (!room) return this.reject(socket, message.id, "room-not-found");
    const op = message.op as Exclude<
      typeof message.op,
      { type: "claim-seat" | "link-device" }
    >;
    const saved = this.readState();
    const leader = seat === this.hostSeat();
    const own = this.seats().find((entry) => entry.seat === seat);
    const allowances = this.allowances(own?.token_hash, leader);
    // Nothing below writes before `done`, so a refused operation costs nothing.
    if (!allowances) return this.reject(socket, message.id, "rate-limited");
    const done = (writes: () => void) => {
      this.ctx.storage.transactionSync(() => {
        writes();
        this.writeMeta("allowances", allowances);
        this.rememberCommand(seat, message.id);
      });
    };
    // The room already is as asked: nothing to store or to tell the others.
    const unchanged = () => this.send(socket, { type: "ack", id: message.id });
    // The new lobby goes out before the ack, so a screen that waited for its
    // answer already shows the result when its controls unlock.
    const finish = () => {
      this.broadcast({ type: "lobby", lobby: this.lobby() });
      this.send(socket, { type: "ack", id: message.id });
    };
    if (op.type === "add-local" || op.type === "remove-local") {
      if (saved) return this.reject(socket, message.id, "game-already-started");
      const entry = this.seats().find(
        (candidate) => candidate.seat === op.seat,
      );
      if (op.type === "add-local") {
        if (entry) return this.reject(socket, message.id, "seat-taken");
        if (!this.places().includes(op.seat))
          return this.reject(socket, message.id, "unknown-seat");
        done(() => {
          this.ctx.storage.sql.exec(
            "INSERT INTO seats(seat,name,control,token_hash) VALUES(?,?,'human',NULL)",
            op.seat,
            op.name,
          );
          this.ctx.storage.sql.exec(
            "INSERT OR REPLACE INTO local_seats(seat,controller) VALUES(?,?)",
            op.seat,
            seat,
          );
        });
        return finish();
      }
      const local = this.localSeats().find((entry) => entry.seat === op.seat);
      if (!local) return this.reject(socket, message.id, "not-local");
      if (local.controller !== seat && !leader)
        return this.reject(socket, message.id, "host-only");
      done(() => {
        this.ctx.storage.sql.exec("DELETE FROM seats WHERE seat=?", op.seat);
        this.ctx.storage.sql.exec(
          "DELETE FROM local_seats WHERE seat=?",
          op.seat,
        );
        this.ctx.storage.sql.exec("DELETE FROM commands WHERE seat=?", op.seat);
        this.forgetDevices(op.seat);
      });
      this.seatWaitingMembers();
      return finish();
    }
    if (op.type === "unlink-devices") {
      // One that is on its way to a local player goes too, like their codes.
      const places = this.controlledSeats(seat);
      const others = this.devices().filter(
        (device) =>
          places.includes(device.seat) && device.id !== attachment.device,
      );
      done(() => {
        // A device that goes may have asked for a code for a local player too.
        for (const place of places)
          this.ctx.storage.sql.exec("DELETE FROM links WHERE seat=?", place);
        for (const device of others) {
          this.ctx.storage.sql.exec(
            "DELETE FROM devices WHERE id=?",
            device.id,
          );
          this.rememberRemoval(device.token_hash, UNLINKED_REASON);
        }
      });
      this.dismiss(
        this.connectionsOf((candidate) =>
          others.some((device) => device.id === candidate.device),
        ),
        NOT_ADMITTED_CODE,
        UNLINKED_REASON,
      );
      return finish();
    }
    if (op.type === "choose-pawn") {
      if (saved) return this.reject(socket, message.id, "game-already-started");
      const seats = this.seats();
      const target = seats.find((entry) => entry.seat === op.seat);
      // Each device dresses its own players, and the leader the bots as well.
      if (
        !this.controlledSeats(seat).includes(op.seat) &&
        !(leader && target?.control === "bot")
      )
        return this.reject(socket, message.id, "not-your-seat");
      const pawns = assignPawns(seats);
      // Bots give their figurine up; a person's stays theirs, chosen or not.
      if (
        seats.some(
          (entry) =>
            entry.seat !== op.seat &&
            entry.control === "human" &&
            pawns.get(entry.seat) === op.pawn,
        )
      )
        return this.reject(socket, message.id, "pawn-taken");
      if (target?.pawn === op.pawn) return unchanged();
      const dressed = new Map([[op.seat, op.pawn]]);
      // A bot swaps with the bot that had this one, and the others keep theirs.
      const given = pawns.get(op.seat);
      if (target?.control === "bot" && given)
        for (const { seat: other, control } of seats) {
          const shown = pawns.get(other);
          if (control === "bot" && other !== op.seat && shown)
            dressed.set(other, shown === op.pawn ? given : shown);
        }
      done(() => {
        this.ensureSeatColumns();
        for (const [index, pawn] of dressed)
          this.ctx.storage.sql.exec(
            "UPDATE seats SET pawn=? WHERE seat=?",
            pawn,
            index,
          );
      });
      return finish();
    }
    if (!leader) return this.reject(socket, message.id, "host-only");
    switch (op.type) {
      case "transfer-host": {
        // The role goes to another person with their own device.
        const target = this.seats().find(
          (candidate) => candidate.seat === op.seat,
        );
        if (
          op.seat === seat ||
          target?.control !== "human" ||
          target.token_hash === null ||
          // Only a lobby waits for its leader: a match, and above all its
          // results, need somebody who is there now.
          (saved &&
            (this.deviceGone(op.seat) || !this.seatSockets(op.seat).length))
        )
          return this.reject(socket, message.id, "not-transferable");
        done(() => this.writeMeta("host", op.seat));
        return finish();
      }
      case "remove-player": {
        // Someone with their own device. Bots and local players have their own
        // operations, and a match ends in the lobby before anybody goes.
        if (saved)
          return this.reject(socket, message.id, "game-already-started");
        const target = this.seats().find(
          (candidate) => candidate.seat === op.seat,
        );
        if (
          op.seat === seat ||
          target?.control !== "human" ||
          target.token_hash === null
        )
          return this.reject(socket, message.id, "not-removable");
        const connections = this.connectionsOf(
          (candidate) => candidate.seat === op.seat,
        );
        const seats = this.controlledSeats(op.seat);
        done(() => {
          for (const entry of [...this.seats(), ...this.devices()])
            if (seats.includes(entry.seat) && entry.token_hash !== null)
              this.rememberRemoval(entry.token_hash, REMOVED_REASON);
          this.releaseSeats(seats);
          // They still have the code: from now on the leader lets people in.
          this.writeMeta("locked", true);
        });
        this.dismiss(connections, NOT_ADMITTED_CODE, REMOVED_REASON);
        this.seatWaitingMembers();
        return finish();
      }
      case "lock": {
        const filmed = this.readMeta<boolean>("streamer") === true;
        // An open door means that nobody films: the code is no secret there.
        const streamer = op.locked && (op.streamer ?? filmed);
        if (
          op.locked === (this.readMeta<boolean>("locked") === true) &&
          streamer === filmed
        )
          return unchanged();
        done(() => {
          this.writeMeta("locked", op.locked);
          this.writeMeta("streamer", streamer);
          // Opening the door admits everyone who was waiting at it.
          if (!op.locked) this.admitEveryone();
        });
        this.seatWaitingMembers();
        return finish();
      }
      case "admit":
      case "deny": {
        const member = this.members().find((entry) => entry.id === op.member);
        // A screen at the door is let in the same way, and refused like any other
        // screen: with remove-screen.
        if (!member && op.type === "admit") {
          const screen = this.screens().find((entry) => entry.id === op.member);
          if (screen) {
            if (!this.asksToShow(screen.id)) return unchanged();
            done(() =>
              this.ctx.storage.sql.exec(
                "DELETE FROM meta WHERE k=?",
                `asking:${screen.id}`,
              ),
            );
            return finish();
          }
        }
        if (!member) return this.reject(socket, message.id, "member-not-found");
        if (op.type === "admit") {
          if (member.approved === 1) return unchanged();
          done(() =>
            this.ctx.storage.sql.exec(
              "UPDATE members SET approved=1 WHERE id=?",
              op.member,
            ),
          );
          this.seatWaitingMembers();
          return finish();
        }
        const sockets = this.memberSockets(op.member);
        const reason = "Not admitted";
        done(() => {
          this.forgetMember(op.member);
          this.rememberRemoval(member.token_hash, reason);
        });
        for (const turnedAway of sockets)
          turnedAway.close(NOT_ADMITTED_CODE, reason);
        return finish();
      }
      case "remove-screen": {
        const screen = this.screens().find((entry) => entry.id === op.screen);
        if (!screen) return this.reject(socket, message.id, "screen-not-found");
        const connections = this.connectionsOf(
          (candidate) => candidate.screen === screen.id,
        );
        done(() => {
          this.forgetScreen(screen.id);
          this.rememberRemoval(screen.token_hash, REMOVED_REASON);
        });
        this.dismiss(connections, NOT_ADMITTED_CODE, REMOVED_REASON);
        return finish();
      }
      case "decline-claim":
        if (!this.members().some((entry) => entry.id === op.member))
          return this.reject(socket, message.id, "member-not-found");
        if (this.readMeta(`claim:${op.member}`) === null) return unchanged();
        done(() =>
          this.ctx.storage.sql.exec(
            "DELETE FROM meta WHERE k=?",
            `claim:${op.member}`,
          ),
        );
        return finish();
      case "replace-bot":
      case "replace-bot-local":
        return this.replaceBot(socket, seat, message.id, op, allowances);
      case "return-to-lobby":
        if (!saved) return this.reject(socket, message.id, "game-not-started");
        return this.returnToLobby(socket, seat, message.id, allowances);
      case "start":
      case "settings":
      case "add-bot":
      case "remove-bot":
      case "bot-difficulty":
        break;
      default: {
        const unknown: never = op;
        return unknown;
      }
    }
    if (saved) return this.reject(socket, message.id, "game-already-started");
    if (op.type === "settings") {
      const config = withinADay(op.config, room.config);
      if (
        Object.entries(config).every(
          ([key, value]) => room.config[key as keyof RoomConfig] === value,
        )
      )
        return unchanged();
      done(() => this.writeMeta("room", { ...room, config }));
      return finish();
    }
    if (op.type === "bot-difficulty") {
      const bot = this.seats().find((entry) => entry.seat === op.seat);
      if (bot?.control !== "bot")
        return this.reject(socket, message.id, "not-a-bot");
      if (bot.botDifficulty === op.difficulty) return unchanged();
      done(() => {
        this.ensureSeatColumns();
        this.ctx.storage.sql.exec(
          "UPDATE seats SET bot_difficulty=? WHERE seat=?",
          op.difficulty,
          op.seat,
        );
      });
      return finish();
    }
    if (op.type === "add-bot" || op.type === "remove-bot") {
      const target = op.seat;
      const entry = this.seats().find((candidate) => candidate.seat === target);
      if (op.type === "add-bot" && entry)
        return this.reject(socket, message.id, "seat-taken");
      if (op.type === "add-bot" && !this.places().includes(target))
        return this.reject(socket, message.id, "unknown-seat");
      if (op.type === "remove-bot" && entry?.control !== "bot")
        return this.reject(socket, message.id, "not-a-bot");
      const adding = op.type === "add-bot";
      const names = this.seats().map((candidate) => candidate.name);
      done(() => {
        if (adding)
          this.ctx.storage.sql.exec(
            "INSERT INTO seats(seat,name,control,token_hash) VALUES(?,?,'bot',NULL)",
            target,
            randomBotName(names),
          );
        else {
          this.ctx.storage.sql.exec(
            "DELETE FROM seats WHERE seat=? AND control='bot'",
            target,
          );
          this.ctx.storage.sql.exec(
            "DELETE FROM commands WHERE seat=?",
            target,
          );
        }
      });
      if (!adding) this.seatWaitingMembers();
      return finish();
    }
    const fillBots = op.fillBots;
    if (!fillBots && this.seats().length < ECONOMY.minimumPlayers)
      return this.reject(
        socket,
        message.id,
        "players-required",
        `A game needs ${ECONOMY.minimumPlayers} to ${ECONOMY.maximumPlayers} players`,
      );
    this.fillCorners();
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    // Seats keep this number (colour and corner) in the match. Bots complete a
    // small table to the standard four, never to all eight places.
    const seats = this.seats();
    let missing = fillBots
      ? Math.max(0, ECONOMY.standardPlayers - seats.length)
      : 0;
    const names = seats.map((entry) => entry.name);
    const allSeats: SeatInfo[] = this.places().flatMap((index) => {
      const entry = seats.find((candidate) => candidate.seat === index);
      if (!entry && missing === 0) return [];
      if (!entry) {
        missing -= 1;
        names.push(randomBotName(names));
      }
      return [
        {
          playerId: `seat-${index}`,
          name: entry?.name ?? names[names.length - 1],
          control: entry?.control ?? "bot",
          seat: index,
          ...(entry?.control !== "human"
            ? {
                botDifficulty:
                  entry?.botDifficulty ?? room.config.botDifficulty ?? "medium",
              }
            : {}),
        },
      ];
    });
    const startedAt = Date.now();
    const rulesVersion = this.readMeta<number>("rulesVersion");
    const result = createGame(
      {
        ...room.config,
        gameId: room.roomCode,
        ...frozenRules(rulesVersion),
      },
      allSeats,
      seed,
      createEngineContext(startedAt),
    );
    this.ctx.storage.transactionSync(() => {
      this.ensureSeatColumns();
      for (const entry of allSeats)
        if (!seats.some((candidate) => candidate.seat === entry.seat))
          this.ctx.storage.sql.exec(
            "INSERT INTO seats(seat,name,control,token_hash,bot_difficulty) VALUES(?,?,'bot',NULL,?)",
            entry.seat,
            entry.name,
            entry.botDifficulty ?? "medium",
          );
        else if (entry.control === "bot")
          this.ctx.storage.sql.exec(
            "UPDATE seats SET bot_difficulty=? WHERE seat=?",
            entry.botDifficulty ?? "medium",
            entry.seat,
          );
      // Nobody's figurine changes during a match, whoever takes a place.
      for (const [index, pawn] of assignPawns(this.seats()))
        this.ctx.storage.sql.exec(
          "UPDATE seats SET pawn=? WHERE seat=?",
          pawn,
          index,
        );
      // A human can leave while the room is still a lobby. Lobby disconnects
      // need no alarm, but starting that room must give every absent human the
      // same reconnect grace as a player who disconnects during the match.
      for (const entry of seats)
        if (entry.control === "human" && !this.seatSockets(entry.seat).length)
          this.ctx.storage.sql.exec(
            "INSERT OR IGNORE INTO timers(kind,fire_at) VALUES(?,?)",
            `grace:${entry.seat}`,
            startedAt + RECONNECT_GRACE,
          );
      this.ctx.storage.sql.exec("DELETE FROM timers WHERE kind='cleanup'");
    });
    // The leader sent this, and may just have moved to a corner.
    this.persist(
      result.state,
      result.events,
      undefined,
      undefined,
      false,
      () => {
        this.writeMeta("allowances", allowances);
        this.rememberCommand(this.hostSeat(), message.id);
      },
    );
    this.send(socket, { type: "ack", id: message.id });
    await this.scheduleAlarm();
  }

  /**
   * What is left for this device and the room after one more stored change, or
   * null when it has to wait. A device keeps its count in any place it takes.
   */
  private allowances(
    tokenHash: string | null | undefined,
    leads: boolean,
  ): Allowances | null {
    return allowChange(
      this.readMeta<Allowances>("allowances"),
      (tokenHash ?? "").slice(0, 12),
      leads,
      Date.now(),
    );
  }

  /**
   * Someone watching the match asks for the place of a bot or of a player who
   * is gone, changes their mind or withdraws. It only records a wish: the
   * leader still hands the place over.
   */
  private async claimSeat(
    socket: WebSocket,
    attachment: Attachment,
    id: string,
    seat: Seat | null,
  ): Promise<void> {
    if (attachment.seat !== null)
      return this.reject(socket, id, "already-seated");
    const member = this.members().find(
      (entry) => entry.id === attachment.member,
    );
    if (!member) return this.reject(socket, id, "not-seated");
    const allowances = this.allowances(member.token_hash, false);
    if (!allowances) return this.reject(socket, id, "rate-limited");
    if (seat !== null) {
      if (member.approved !== 1) return this.reject(socket, id, "not-admitted");
      const saved = this.readState();
      if (!saved) return this.reject(socket, id, "game-not-started");
      if (saved.state.status !== "active")
        return this.reject(socket, id, "game-over");
      const refusal = this.seatRefusal(seat, saved);
      if (refusal) return this.reject(socket, id, refusal);
    }
    const claim = `claim:${member.id}`;
    // Asking twice for the same place changes nothing for anyone.
    if (this.readMeta<Seat>(claim) === seat)
      return this.send(socket, { type: "ack", id });
    this.ctx.storage.transactionSync(() => {
      if (seat === null)
        this.ctx.storage.sql.exec("DELETE FROM meta WHERE k=?", claim);
      else this.writeMeta(claim, seat);
      this.writeMeta("allowances", allowances);
    });
    this.broadcast({ type: "lobby", lobby: this.lobby() });
    this.send(socket, { type: "ack", id });
  }

  /**
   * During a match the leader hands the place of a server bot, or of a player
   * who is gone, to someone waiting or to a friend beside them who shares the
   * leader's screen. The engine records the change, so the seat keeps its
   * money, cities and turn.
   */
  private async replaceBot(
    socket: WebSocket,
    seat: Seat,
    id: string,
    op: { member: string; seat: Seat } | { name: string; seat: Seat },
    allowances: Allowances,
  ): Promise<void> {
    const saved = this.readState();
    if (!saved) return this.reject(socket, id, "game-not-started");
    // A vote counts the people it asked, so nobody joins them halfway. An
    // accepted pause is the calm moment to let a friend in.
    if (saved.state.pause?.kind === "vote")
      return this.reject(socket, id, "pause-in-progress");
    if (this.readMeta("pendingDice"))
      return this.reject(socket, id, "randomness-pending");
    const member =
      "member" in op
        ? this.members().find((entry) => entry.id === op.member)
        : null;
    if (member !== null && member?.approved !== 1)
      return this.reject(socket, id, "member-not-found");
    // Nothing below awaits before the change is stored, so a player who comes
    // back is either seen here and keeps their place, or arrives after it.
    const refusal = this.seatRefusal(op.seat, saved);
    if (refusal) return this.reject(socket, id, refusal);
    const former = this.seats().find((entry) => entry.seat === op.seat);
    const name = "name" in op ? op.name : (member?.name ?? "");
    const result = changeControl(
      saved.state,
      op.seat,
      "human",
      Date.now(),
      name,
    );
    if (!result.ok) return this.reject(socket, id, result.error.code);
    let state = result.state;
    const events = [...result.events];
    // People who shared the screen of a player who is gone have no device any
    // more. Bots play for them, and friends can replace those bots too.
    const orphans = this.localSeats()
      .filter((entry) => entry.controller === op.seat)
      .map((entry) => entry.seat);
    for (const orphan of orphans) {
      const left = changeControl(state, orphan, "bot", Date.now());
      if (!left.ok) continue;
      state = left.state;
      events.push(...left.events);
    }
    const present = member === null || this.memberSockets(member.id).length > 0;
    const formerDevice =
      former?.token_hash != null
        ? this.socketsWhere((attachment) => attachment.seat === op.seat)
        : [];
    this.persist(state, events, undefined, undefined, false, () => {
      this.ensureSeatColumns();
      this.writeMeta("allowances", allowances);
      this.rememberCommand(seat, id);
      for (const { seat: place, token_hash } of [
        former,
        ...this.devices(),
      ].filter((entry) => entry !== undefined))
        if (place === op.seat && token_hash)
          this.writeMeta(`replaced:${token_hash}`, name);
      this.ctx.storage.sql.exec(
        "UPDATE seats SET name=?,control='human',token_hash=?,bot_difficulty=NULL WHERE seat=?",
        name,
        member?.token_hash ?? null,
        op.seat,
      );
      for (const orphan of orphans)
        this.ctx.storage.sql.exec(
          "UPDATE seats SET control='bot' WHERE seat=?",
          orphan,
        );
      for (const changed of [op.seat, ...orphans]) {
        this.forgetDevices(changed);
        this.ctx.storage.sql.exec(
          "DELETE FROM local_seats WHERE seat=?",
          changed,
        );
        this.ctx.storage.sql.exec(
          "DELETE FROM timers WHERE kind=?",
          `grace:${changed}`,
        );
        this.ctx.storage.sql.exec(
          "DELETE FROM meta WHERE k IN (?,?)",
          `takeover:${changed}`,
          `missed:${changed}`,
        );
      }
      // Nobody else can take this place any more.
      this.dropClaims(op.seat);
      if (member) this.forgetMember(member.id);
      else
        this.ctx.storage.sql.exec(
          "INSERT INTO local_seats(seat,controller) VALUES(?,?)",
          op.seat,
          seat,
        );
      // Someone who stepped away gets the usual reconnect grace.
      if (!present)
        this.ctx.storage.sql.exec(
          "INSERT INTO timers(kind,fire_at) VALUES(?,?)",
          `grace:${op.seat}`,
          Date.now() + RECONNECT_GRACE,
        );
    });
    // The screen of a player who never answered learns who plays there now.
    for (const old of formerDevice) {
      const attachment = old.deserializeAttachment() as Attachment;
      old.serializeAttachment({ ...attachment, seat: null, departing: true });
      old.close(SEAT_GIVEN_CODE, name);
    }
    if (member) this.promote(member.id, op.seat);
    this.broadcast({ type: "lobby", lobby: this.lobby() });
    this.send(socket, { type: "ack", id });
    if (present)
      this.broadcast({ type: "presence", seat: op.seat, status: "online" });
    await this.scheduleAlarm();
  }

  /**
   * The leader ends the match (or leaves its results) and brings everyone
   * back to the lobby: the same places, bots and settings, and a free place
   * for each admitted person who waited. A match in progress is discarded.
   */
  private async returnToLobby(
    socket: WebSocket,
    seat: Seat,
    id: string,
    allowances: Allowances,
  ): Promise<void> {
    this.ctx.storage.transactionSync(() => {
      this.writeMeta("allowances", allowances);
      this.ctx.storage.sql.exec("DELETE FROM state");
      // A DELETE is billed for each row it removes, a whole match here.
      this.ctx.storage.sql.exec("DROP TABLE events");
      this.ctx.storage.sql.exec("DROP TABLE commands");
      this.createMatchTables();
      this.ctx.storage.sql.exec("DELETE FROM timers");
      this.ctx.storage.sql.exec(
        "DELETE FROM meta WHERE k='pendingDice' OR k LIKE 'takeover:%' OR k LIKE 'missed:%' OR k LIKE 'claim:%'",
      );
      this.ctx.storage.sql.exec(
        "INSERT INTO timers(kind,fire_at) VALUES('cleanup',?)",
        Date.now() + LOBBY_LIFETIME,
      );
      this.rememberCommand(seat, id);
    });
    this.seatWaitingMembers();
    this.send(socket, { type: "ack", id });
    // A welcome without a snapshot sends every screen back to the lobby.
    for (const open of this.openSockets()) {
      const attachment = open.deserializeAttachment() as Attachment | null;
      if (attachment?.synced) this.welcome(open, attachment, null);
    }
    this.broadcast({ type: "lobby", lobby: this.lobby() });
    await this.scheduleAlarm();
  }

  private persist(
    state: GameState,
    events: readonly GameEvent[],
    /** The answer that caused this, kept with its events. */
    command?: { seat: Seat; id: string },
    proof?: DiceProof,
    clearDice = false,
    /** Room rows that must change together with this state, before timers. */
    writes?: () => void,
  ): void {
    const fromSeq = (this.readState()?.seq ?? 0) + 1;
    const toSeq = fromSeq + events.length - 1;
    const proofIndex = events.findIndex((event) => event.type === "DiceRolled");
    this.ctx.storage.transactionSync(() => {
      writes?.();
      this.ctx.storage.sql.exec(
        "INSERT OR REPLACE INTO state(id,seq,json) VALUES(1,?,?)",
        toSeq,
        JSON.stringify(state),
      );
      if (events.length)
        this.ctx.storage.sql.exec(
          "INSERT INTO events(seq,json,proof) VALUES(?,?,?)",
          toSeq,
          JSON.stringify({
            command: command && `${command.seat}:${command.id}`,
            events,
          }),
          proof && proofIndex >= 0 ? JSON.stringify(proof) : null,
        );
      else if (command) this.rememberCommand(command.seat, command.id);
      if (clearDice) {
        this.ctx.storage.sql.exec("DELETE FROM meta WHERE k='pendingDice'");
        this.ctx.storage.sql.exec("DELETE FROM timers WHERE kind='randomness'");
      }
      this.refreshTimers(state, true);
    });
    // The start may move people and add bots. Screens take the places and the
    // figurines from the lobby, so they need it before they show the match.
    if (events.some((event) => event.type === "GameCreated"))
      this.broadcast({ type: "lobby", lobby: this.lobby() });
    if (events.length)
      this.broadcast({
        type: "events",
        fromSeq,
        toSeq,
        events,
        proofs:
          proof && proofIndex >= 0
            ? [{ seq: fromSeq + proofIndex, proof }]
            : undefined,
      });
    if (state.status === "finished")
      this.broadcast({ type: "lobby", lobby: this.lobby() });
  }

  private async beginDice(
    seat: Seat,
    action: Action | null,
    intentId: string | null,
    atSeq: number,
  ): Promise<void> {
    const room = this.readMeta<RoomMeta>("room");
    if (!room) return;
    const commitment = prepareDice(
      room.config.randomnessMode,
      { roomCode: room.roomCode, seq: atSeq, seat },
      Date.now(),
    );
    const pending: PendingDice = { commitment, seat, action, intentId, atSeq };
    if (commitment.mode === "secure") return this.rollNow(pending);
    this.commitDice(pending);
    this.broadcast({ type: "randomness", status: "committed", commitment });
    await this.scheduleAlarm();
  }

  /** Stores a roll whose dice are still to come. */
  private commitDice(pending: PendingDice): void {
    this.ctx.storage.transactionSync(() => {
      this.writeMeta("pendingDice", pending);
      if (pending.intentId)
        this.rememberCommand(pending.seat, pending.intentId);
      this.ctx.storage.sql.exec(
        "DELETE FROM timers WHERE kind IN ('bot','decision','pause-vote')",
      );
      this.ctx.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('randomness',?)",
        pending.commitment.availableAt,
      );
    });
  }

  /**
   * The server's own dice wait for nothing: the roll, its proof and its command
   * are stored once, and sent once with the events. Only a roll that fails is
   * stored as a commitment, which the alarm tries again.
   */
  private async rollNow(pending: PendingDice): Promise<void> {
    try {
      const result = await resolveDice(pending.commitment);
      const saved = this.readState();
      if (saved?.seq === pending.atSeq)
        this.applyRoll(saved.state, pending, result, false);
      await this.scheduleAlarm();
    } catch {
      const saved = this.readState();
      // Whatever fails once the roll is stored must not roll a second time.
      if (saved?.seq !== pending.atSeq || saved.state.status !== "active")
        return;
      this.commitDice(pending);
      await this.retryDice(pending.commitment);
    }
  }

  /** Plays a roll with its dice. False when the match was over before it. */
  private applyRoll(
    state: GameState,
    { seat, action, intentId }: PendingDice,
    { dice, proof }: Awaited<ReturnType<typeof resolveDice>>,
    /** The command of a stored commitment is remembered already. */
    committed: boolean,
  ): boolean {
    const command = intentId && !committed ? { seat, id: intentId } : undefined;
    const now = Date.now();
    if (state.matchDeadline !== null && now >= state.matchDeadline) {
      const ended = applyTimeout(state, createEngineContext(now));
      this.persist(ended.state, ended.events, command, undefined, true);
      this.broadcast({ type: "lobby", lobby: this.lobby() });
      return false;
    }
    const context = createEngineContext(now, dice);
    const applied = action
      ? applyAction(state, seat, action, context)
      : { ok: true as const, ...applyTimeout(state, context) };
    if (!applied.ok) throw new Error(applied.error.message);
    // A vote may expire while a legacy beacon is pending. Keep its committed
    // sequence stable until the roll resolves, then clear the vote in this batch.
    const expiredVote = expirePauseVote(applied.state, now);
    // No commitment may outlive the sequence it was made for: it could never be
    // played, and every answer would wait for it.
    this.persist(
      expiredVote.state,
      [...applied.events, ...expiredVote.events],
      command,
      proof,
      true,
    );
    return true;
  }

  private async finishDice(): Promise<void> {
    const pending = this.readMeta<PendingDice>("pendingDice");
    if (!pending) return;
    try {
      const result = await resolveDice(pending.commitment);
      const currentPending = this.readMeta<PendingDice>("pendingDice");
      if (
        !currentPending ||
        JSON.stringify(currentPending.commitment) !==
          JSON.stringify(pending.commitment)
      )
        return;
      const saved = this.readState();
      if (!saved || saved.seq !== pending.atSeq)
        throw new Error("State moved after dice commitment");
      if (
        saved.state.status !== "active" ||
        saved.state.pause?.kind === "paused"
      )
        return;
      if (this.applyRoll(saved.state, pending, result, true))
        this.broadcast({
          type: "randomness",
          status: "resolved",
          proof: result.proof,
        });
      // Everybody may have left while the beacon was on its way.
      await this.updateTimers();
    } catch {
      if (
        !this.readMeta("pendingDice") ||
        this.readState()?.state.status !== "active"
      )
        return;
      await this.retryDice(pending.commitment);
    }
  }

  /** Tries a stored commitment again soon, or once somebody is back. */
  private async retryDice(commitment: DiceCommitment): Promise<void> {
    if (this.seatedSockets().length === 0) {
      await this.updateTimers();
      return;
    }
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('randomness',?)",
      Date.now() + 5000,
    );
    this.broadcast({
      type: "randomness",
      status: "error",
      commitment,
      message:
        commitment.mode === "drand"
          ? "Le tirage vérifiable est indisponible. La même balise sera réessayée, sans modifier les dés."
          : "Le tirage serveur est indisponible. Le serveur réessaie automatiquement.",
    });
    await this.scheduleAlarm();
  }

  private refreshTimers(
    state = this.readState()?.state ?? null,
    resetBot = false,
  ): void {
    if (!this.schemaReady) return;
    const paused = state?.pause?.kind === "paused";
    if (state?.status === "active" && !paused && state.matchDeadline !== null)
      this.setTimer("match-end", state.matchDeadline);
    else this.ctx.storage.sql.exec("DELETE FROM timers WHERE kind='match-end'");
    // Results still wait for a leader, so only their grace outlives the match.
    if (state?.status !== "active")
      this.ctx.storage.sql.exec(
        "DELETE FROM timers WHERE kind LIKE 'grace:%' AND kind<>?",
        state ? `grace:${this.hostSeat()}` : "",
      );
    if (state?.status === "finished")
      this.ctx.storage.sql.exec(
        "INSERT OR IGNORE INTO timers(kind,fire_at) VALUES('cleanup',?)",
        Date.now() + 600_000,
      );
    // Its own end cleans up a timed match. A paused one, whose clock stands
    // still, and one without a near end wait a week for their players, then go.
    const now = Date.now();
    if (
      state?.status === "active" &&
      this.seatedSockets().length === 0 &&
      (paused ||
        state.matchDeadline === null ||
        state.matchDeadline > now + ABANDONED_LIFETIME)
    )
      this.ctx.storage.sql.exec(
        "INSERT OR IGNORE INTO timers(kind,fire_at) VALUES('abandoned',?)",
        now + ABANDONED_LIFETIME,
      );
    else this.ctx.storage.sql.exec("DELETE FROM timers WHERE kind='abandoned'");
    // An abandoned game must not become an unattended bot simulation.
    // Keep its state, grace timers and real-time end intact; reconnect restores
    // the remaining timers without extending any engine deadline.
    const pendingDice = this.readMeta<PendingDice>("pendingDice");
    if (
      state?.status === "active" &&
      state.pause?.kind === "vote" &&
      !pendingDice
    )
      this.setTimer("pause-vote", state.pause.deadline);
    else
      this.ctx.storage.sql.exec("DELETE FROM timers WHERE kind='pause-vote'");
    if (
      state?.status !== "active" ||
      paused ||
      this.seatedSockets().length === 0
    ) {
      this.ctx.storage.sql.exec(
        "DELETE FROM timers WHERE kind IN ('bot','decision','randomness')",
      );
      return;
    }
    if (pendingDice) {
      this.ctx.storage.sql.exec(
        "DELETE FROM timers WHERE kind IN ('bot','decision')",
      );
      this.ctx.storage.sql.exec(
        "INSERT OR IGNORE INTO timers(kind,fire_at) VALUES('randomness',?)",
        pendingDice.commitment.availableAt,
      );
    } else if (state.pending) {
      this.ctx.storage.sql.exec("DELETE FROM timers WHERE kind='randomness'");
      const seat = state.pending.seat;
      const bot =
        this.seats().find((entry) => entry.seat === seat)?.control === "bot" ||
        this.readMeta<boolean>(`takeover:${seat}`) === true;
      this.ctx.storage.sql.exec(
        "DELETE FROM timers WHERE kind=?",
        bot ? "decision" : "bot",
      );
      // A bot waits for the animations that opened its decision, so players
      // can follow its turn. After a wake-up, nothing is left to watch.
      const botAt = Math.max(
        botDecisionAt(state) ?? 0,
        Date.now() + (resetBot ? 0 : BOT_TIMING.resume),
      );
      if (bot && !resetBot)
        this.ctx.storage.sql.exec(
          "INSERT OR IGNORE INTO timers(kind,fire_at) VALUES('bot',?)",
          botAt,
        );
      else
        this.setTimer(
          bot ? "bot" : "decision",
          bot ? botAt : state.pending.deadline,
        );
    } else {
      this.ctx.storage.sql.exec(
        "DELETE FROM timers WHERE kind IN ('bot','decision','randomness')",
      );
    }
  }
  /** What follows from who is here now: each grace, a pause, then the timers. */
  private followPlayers(): void {
    const state = this.readState()?.state;
    if (state) this.startMissingGrace(state);
    this.pauseEmptyRoom();
    this.refreshTimers();
  }
  private async updateTimers(): Promise<void> {
    this.followPlayers();
    await this.scheduleAlarm();
  }
  /**
   * No player is connected any more, on purpose or not: the match waits for
   * them at once, paused at the moment the last one went.
   */
  private pauseEmptyRoom(): void {
    // A committed roll keeps its place in the sequence of events.
    if (
      this.seatedSockets().length ||
      this.readMeta<PendingDice>("pendingDice")
    )
      return;
    const saved = this.readState();
    if (!saved || saved.state.pause?.kind === "paused") return;
    // Each departure starts a grace, so the last to end tells when it was. It is
    // only long ago in a match saved before the room paused at once.
    const row = this.ctx.storage.sql
      .exec<{ last: number | null }>(
        "SELECT MAX(fire_at) AS last FROM timers WHERE kind LIKE 'grace:%'",
      )
      .toArray()[0];
    const paused = pauseUnattended(
      saved.state,
      row?.last ? row.last - RECONNECT_GRACE : Date.now(),
    );
    if (paused.events.length) this.persist(paused.state, paused.events);
  }
  /**
   * A reload, a phone that locks, another network or a deploy takes seconds. The
   * match that paused meanwhile goes on by itself for the first player back; one
   * that waited longer asks them first.
   */
  private resumeFor(seat: Seat): boolean {
    const saved = this.readState();
    const pause = saved?.state.pause;
    const now = Date.now();
    if (
      !saved ||
      pause?.kind !== "paused" ||
      !pause.unattended ||
      now - pause.startedAt >= RECONNECT_GRACE ||
      this.onlyPausedLately()
    )
      return false;
    const resumed = resumeUnattended(saved.state, seat, now);
    if (!resumed.events.length) return false;
    this.persist(resumed.state, resumed.events);
    return true;
  }
  /** Nothing but pauses and returns in the last rows of the match. */
  private onlyPausedLately(): boolean {
    const rows = 2 * SELF_RESUMES + 1;
    return (
      this.ctx.storage.sql
        .exec(
          `SELECT seq FROM (SELECT seq,json FROM events ORDER BY seq DESC LIMIT ?)
           WHERE instr(json,'"type":"PauseChanged"') OR instr(json,'"type":"GameResumed"')`,
          rows,
        )
        .toArray().length === rows
    );
  }
  /**
   * The room has one alarm for all its timers. It never rings after the first of
   * them, but it may ring before: each move of an alarm is billed as a written
   * row, and people answer long before their deadline. An alarm that comes early
   * finds nothing due, changes nothing and is set to the first timer then.
   */
  private async scheduleAlarm(): Promise<void> {
    if (!this.schemaReady) return;
    const row = this.ctx.storage.sql
      .exec<{ next: number | null }>("SELECT MIN(fire_at) AS next FROM timers")
      .toArray()[0];
    if (row?.next !== null && row?.next !== undefined) {
      const now = Date.now();
      const next = Math.max(now + 1, row.next);
      const alarm = await this.ctx.storage.getAlarm();
      // Left alone, one set in the middle of alarm() for a timer that was still
      // due would ring again at once. One in the past belongs to an alarm() that
      // is late, or that failed and is tried again only a few times.
      if (
        alarm !== next &&
        (alarm === null || alarm > next || alarm < now + ALARM_AT_HAND)
      )
        await this.ctx.storage.setAlarm(next);
    } else if ((await this.ctx.storage.getAlarm()) !== null)
      await this.ctx.storage.deleteAlarm();
  }

  async alarm(): Promise<void> {
    if (this.deletingRoom || !this.schemaReady) return;
    // Old deployments and restarts can leave move/retry timers behind in rooms
    // with no audience. Cancel them on their first wake rather than execute a move.
    this.followPlayers();
    const due = this.ctx.storage.sql
      .exec<{ kind: string; fire_at: number }>(
        "SELECT kind,fire_at FROM timers WHERE fire_at<=? ORDER BY CASE kind WHEN 'cleanup' THEN 0 WHEN 'abandoned' THEN 0 WHEN 'match-end' THEN 1 ELSE 2 END,fire_at",
        Date.now(),
      )
      .toArray();
    for (const timer of due) {
      // Processing an earlier timer or an interleaving reconnect may replace
      // later work. Never apply that stale copy to a newly started decision.
      const currentTimer = this.ctx.storage.sql
        .exec<{ fire_at: number }>(
          "SELECT fire_at FROM timers WHERE kind=?",
          timer.kind,
        )
        .toArray()[0];
      if (!currentTimer || currentTimer.fire_at !== timer.fire_at) continue;
      if (timer.kind === "randomness") {
        // Keep the durable retry entry while the relay request is in flight.
        // finishDice removes it on success or reschedules the same commitment.
        await this.finishDice();
        continue;
      }
      this.ctx.storage.sql.exec("DELETE FROM timers WHERE kind=?", timer.kind);
      if (timer.kind === "cleanup" || timer.kind === "abandoned") {
        this.deletingRoom = true;
        for (const socket of this.ctx.getWebSockets())
          socket.close(1000, "Room expired");
        await this.ctx.storage.deleteAll();
        // Keep expired and unknown rooms storage-free, including after eviction.
        this.schemaReady = false;
        this.deletingRoom = false;
        return;
      }
      if (timer.kind === "match-end") {
        const saved = this.readState();
        if (
          saved?.state.status === "active" &&
          saved.state.pause?.kind !== "paused"
        ) {
          const result = applyTimeout(
            saved.state,
            createEngineContext(Date.now()),
          );
          this.persist(result.state, result.events, undefined, undefined, true);
          this.broadcast({ type: "lobby", lobby: this.lobby() });
        }
        await this.scheduleAlarm();
        continue;
      }
      if (timer.kind.startsWith("grace:")) {
        const seat = Number(timer.kind.slice(6)) as Seat;
        if (!this.seatSockets(seat).length) {
          this.writeMeta(`takeover:${seat}`, true);
          this.broadcast({ type: "presence", seat, status: "bot" });
          this.passLeadership();
          this.broadcast({ type: "lobby", lobby: this.lobby() });
        }
        await this.updateTimers();
        continue;
      }
      const saved = this.readState();
      if (
        saved?.state.status !== "active" ||
        saved.state.pause?.kind === "paused" ||
        this.readMeta("pendingDice")
      )
        continue;
      if (timer.kind === "pause-vote") {
        const result = expirePauseVote(saved.state, Date.now());
        this.persist(result.state, result.events);
        await this.scheduleAlarm();
      } else if (timer.kind === "bot") {
        const seat = saved.state.pending?.seat ?? saved.state.activeSeat;
        const action = botAction(toPublic(saved.state), seat);
        if (action.type === "Roll")
          await this.beginDice(seat, action, null, saved.seq);
        else {
          const result = applyAction(
            saved.state,
            seat,
            action,
            createEngineContext(Date.now()),
          );
          if (result.ok) {
            this.persist(result.state, result.events);
            await this.scheduleAlarm();
          } else await this.updateTimers();
        }
      } else if (timer.kind === "decision") {
        await this.expireDecision(saved);
      }
    }
    await this.scheduleAlarm();
  }

  /** Resolves an expired human choice through the same path as its alarm. */
  private async expireDecision(saved: {
    state: GameState;
    seq: number;
  }): Promise<void> {
    const kind = saved.state.pending?.kind;
    this.countMissedDecision(saved.state);
    if (kind === "roll" || kind === "island" || kind === "travel")
      await this.beginDice(
        saved.state.pending?.seat ?? saved.state.activeSeat,
        null,
        null,
        saved.seq,
      );
    else {
      const result = applyTimeout(saved.state, createEngineContext(Date.now()));
      this.persist(result.state, result.events);
      await this.scheduleAlarm();
    }
  }

  async webSocketClose(socket: WebSocket): Promise<void> {
    // Complete the handshake explicitly as well as on runtimes with auto-reply.
    socket.close(1000, "Connection closed");
    const attachment = socket.deserializeAttachment() as Attachment | null;
    if (
      this.deletingRoom ||
      !attachment ||
      attachment.departing ||
      !this.readMeta("room")
    )
      return;
    const own = attachment.seat;
    if (own === null) {
      // The lobby lists the people who wait, and the screens.
      this.broadcast({ type: "lobby", lobby: this.lobby() });
      return;
    }
    // The last television, or the last phone in front of it: nobody waits for
    // the other any more.
    const partsWays =
      attachment.step !== undefined && this.stepSockets().length === 0;
    const others = this.socketsWhere(
      (candidate) => candidate.seat === own,
    ).filter((candidate) => candidate !== socket);
    if (others.length) {
      // Their phone went to sleep, or one of two windows closed: what is left
      // may be a TV display, which then takes their answers again.
      const shown = ({ device, tv, silent }: Attachment) =>
        `${device ?? ""} ${tv === true} ${silent === true}`;
      if (
        partsWays ||
        others.some(
          (candidate) =>
            shown(candidate.deserializeAttachment() as Attachment) !==
            shown(attachment),
        )
      )
        this.broadcast({ type: "lobby", lobby: this.lobby() });
      return;
    }
    const saved = this.readState();
    const seats = this.controlledSeats(own);
    for (const seat of seats)
      this.broadcast({ type: "presence", seat, status: "away" });
    // Nor is the table on a television any more, which presence does not say.
    if (attachment.tv || partsWays)
      this.broadcast({ type: "lobby", lobby: this.lobby() });
    if (!saved) return;
    // Local players leave with the device they share.
    this.startGrace(saved.state, seats);
    await this.updateTimers();
  }
  async webSocketError(socket: WebSocket): Promise<void> {
    socket.close(1011, "Connection error");
    await this.webSocketClose(socket);
  }
}
