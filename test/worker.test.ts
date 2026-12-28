import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOT_POLICY } from "../src/shared/board/bot-policy.js";
import {
  BOT_TIMING,
  DECISION_TIMING,
  getBoard,
  isCityTile,
  isResortTile,
  TABLE_ORDER,
} from "../src/shared/board/index.js";
import type {
  GameConfig,
  GameEvent,
  GameState,
  PublicState,
  Seat,
} from "../src/shared/engine/index.js";
import {
  applyEvent,
  botDecisionAt,
  CHANCE_CARDS,
  decisionWindow,
  propertyRefund,
  propertyRent,
  toPublic,
} from "../src/shared/engine/index.js";
import type {
  LobbyState,
  RoomCredentials,
  ServerMessage,
} from "../src/shared/protocol/index.js";
import { ClientMessageSchema } from "../src/shared/protocol/index.js";
import { BOT_NAMES } from "../src/worker/bot-names.js";

const origin = "https://example.test";
const activeSockets: WebSocket[] = [];
class Inbox {
  readonly socket: WebSocket;
  readonly messages: ServerMessage[] = [];
  readonly received: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as ServerMessage;
      this.messages.push(message);
      this.received.push(message);
      for (const wake of this.waiters.splice(0)) wake();
    });
    socket.accept();
    activeSockets.push(socket);
  }
  send(value: unknown): void {
    this.socket.send(JSON.stringify(value));
  }
  async next<T extends ServerMessage["type"]>(
    type: T,
  ): Promise<Extract<ServerMessage, { type: T }>> {
    for (;;) {
      const index = this.messages.findIndex((message) => message.type === type);
      if (index >= 0)
        return this.messages.splice(index, 1)[0] as Extract<
          ServerMessage,
          { type: T }
        >;
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }
}
function createRoom(body: Record<string, unknown>): Promise<Response> {
  return exports.default.fetch(
    new Request(`${origin}/api/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify(body),
    }),
  );
}
async function create(
  mode?: "secure" | "drand",
  bots?: number,
): Promise<RoomCredentials & { seat: Seat }> {
  const response = await createRoom({
    name: "Alex",
    ...(mode === undefined ? {} : { config: { randomnessMode: mode } }),
    ...(bots === undefined ? {} : { bots }),
  });
  expect(response.status).toBe(201);
  const credentials = await response.json<RoomCredentials>();
  if (credentials.seat === null) throw new Error("Creator seat expected");
  return { ...credentials, seat: credentials.seat };
}
/** The room's own view: over HTTP it only tells its phase and its lock. */
function lobbyOf(code: string): Promise<LobbyState> {
  return runInDurableObject(env.GAME_ROOM.getByName(code), (instance) =>
    (instance as unknown as { lobby(): LobbyState }).lobby(),
  );
}
/** The empty end of an eight-place lobby, as [name, control or controller]. */
const openPlaces = (count: number) =>
  Array.from({ length: count }, () => ["Place libre", null]);
/** Bots sit down with a name drawn at random. */
const botName = expect.stringMatching(new RegExp(`^(${BOT_NAMES.join("|")})$`));
/** Resolves with "ack" or the rejection reason for one room message. */
async function answer(inbox: Inbox, id: string): Promise<string> {
  for (;;) {
    const reply = inbox.messages.find(
      (message) =>
        (message.type === "ack" || message.type === "reject") &&
        message.id === id,
    );
    if (reply) {
      inbox.messages.splice(inbox.messages.indexOf(reply), 1);
      return reply.type === "reject" ? reply.reason : "ack";
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
function roomOp(
  inbox: Inbox,
  id: string,
  op: Record<string, unknown>,
): Promise<string> {
  inbox.send({ type: "lobby", id, op });
  return answer(inbox, id);
}
async function eventsWith(
  inbox: Inbox,
  type: GameEvent["type"],
): Promise<Extract<ServerMessage, { type: "events" }>> {
  for (;;) {
    const message = await inbox.next("events");
    if (message.events.some((event) => event.type === type)) return message;
  }
}
async function join(code: string, name: string): Promise<RoomCredentials> {
  const response = await exports.default.fetch(
    new Request(`${origin}/api/rooms/${code}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ name }),
    }),
  );
  expect(response.status).toBe(200);
  return response.json<RoomCredentials>();
}
async function leave(credentials: RoomCredentials): Promise<Response> {
  return exports.default.fetch(
    new Request(`${origin}/api/rooms/${credentials.roomCode}/leave`, {
      method: "POST",
      headers: { Origin: origin, Authorization: `Bearer ${credentials.token}` },
    }),
  );
}
async function joinSeated(
  code: string,
  name: string,
): Promise<RoomCredentials & { seat: Seat }> {
  const credentials = await join(code, name);
  if (credentials.seat === null) throw new Error("Seated player expected");
  return { ...credentials, seat: credentials.seat };
}
function waitForClose(inbox: Inbox): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) =>
    inbox.socket.addEventListener(
      "close",
      (event) => resolve({ code: event.code, reason: event.reason }),
      { once: true },
    ),
  );
}
const reach = ({ roomCode, token }: RoomCredentials) =>
  exports.default.fetch(
    new Request(`${origin}/ws/room/${roomCode}`, {
      headers: {
        Upgrade: "websocket",
        Origin: origin,
        "Sec-WebSocket-Protocol": `polytour, seat.${token}`,
      },
    }),
  );
async function expectNoLeave(credentials: RoomCredentials): Promise<void> {
  const repeated = await leave(credentials);
  expect(repeated.status).toBe(401);
  expect(await repeated.json()).toEqual({ error: "unauthorized" });
}
async function expectRevoked(credentials: RoomCredentials): Promise<void> {
  await expectNoLeave(credentials);
  const reconnect = await reach(credentials);
  expect(reconnect.status).toBe(401);
  expect(await reconnect.json()).toEqual({ error: "unauthorized" });
}
/**
 * A browser cannot read a refused upgrade: a device that sleeps while its player
 * leaves hears why it is out, and nothing else of the room.
 */
async function expectLeft(credentials: RoomCredentials): Promise<void> {
  await expectNoLeave(credentials);
  const { webSocket } = await reach(credentials);
  if (!webSocket) throw new Error("Socket expected");
  const inbox = new Inbox(webSocket);
  const closed = waitForClose(inbox);
  // Like for anyone sent away, the answer comes with the device's first message.
  inbox.send({ type: "sync", lastSeq: null });
  expect(await closed).toEqual({ code: 4003, reason: "Left room" });
  expect(inbox.messages).toEqual([]);
}
async function connect(
  credentials: RoomCredentials,
  lastSeq: number | null = null,
): Promise<Inbox> {
  const response = await exports.default.fetch(
    new Request(`${origin}/ws/room/${credentials.roomCode}`, {
      headers: {
        Upgrade: "websocket",
        Origin: origin,
        "Sec-WebSocket-Protocol": `polytour, seat.${credentials.token}`,
      },
    }),
  );
  expect(response.status).toBe(101);
  if (!response.webSocket) throw new Error("WebSocket expected");
  const inbox = new Inbox(response.webSocket);
  inbox.send({ type: "sync", lastSeq });
  return inbox;
}
async function startFour(): Promise<{
  credentials: RoomCredentials[];
  inboxes: Inbox[];
  state: PublicState;
  seq: number;
}> {
  const host = await create();
  const credentials = [
    host,
    await join(host.roomCode, "Bo"),
    await join(host.roomCode, "Cam"),
    await join(host.roomCode, "Dee"),
  ];
  const inboxes = await Promise.all(
    credentials.map((credential) => connect(credential)),
  );
  await Promise.all(inboxes.map((inbox) => inbox.next("welcome")));
  inboxes[0].send({
    type: "lobby",
    id: "start",
    op: { type: "start", fillBots: false },
  });
  const events = await inboxes[0].next("events");
  const created = events.events.find((event) => event.type === "GameCreated");
  if (created?.type !== "GameCreated") throw new Error("GameCreated expected");
  const state = events.events.reduce(applyEvent, created.state);
  await Promise.all(inboxes.slice(1).map((inbox) => inbox.next("events")));
  return { credentials, inboxes, state, seq: events.toSeq };
}
/** What a room keeps of a roll whose dice did not come yet. */
function readRoll(stub: DurableObjectStub) {
  return runInDurableObject(stub, async (_instance, durableState) => {
    const { sql } = durableState.storage;
    const pending = sql
      .exec<{ v: string }>("SELECT v FROM meta WHERE k='pendingDice'")
      .toArray()[0];
    const timers = sql
      .exec<{ kind: string; fire_at: number }>(
        "SELECT kind,fire_at FROM timers",
      )
      .toArray();
    return {
      seq: sql
        .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
        .toArray()[0].seq,
      pending: pending ? (JSON.parse(pending.v) as unknown) : null,
      retryAt:
        timers.find((timer) => timer.kind === "randomness")?.fire_at ?? null,
      timers: timers.map((timer) => timer.kind),
      alarm: await durableState.storage.getAlarm(),
    };
  });
}
/** Rooms saved through rules version 16 carry neither of these markers. */
function beforeVersion17(config: GameConfig): GameConfig {
  const { shieldRule: _shield, unusableCardPay: _pay, ...older } = config;
  return older;
}
/** Rooms saved through rules version 15 carry no marker for a limited debt. */
function beforeVersion16(config: GameConfig): GameConfig {
  const { debtLimitedToAssets: _debt, ...older } = beforeVersion17(config);
  return older;
}
/** Rooms saved through rules version 14 carry neither of these markers. */
function beforeVersion15(config: GameConfig): GameConfig {
  const {
    startExtraRoll: _roll,
    powerCutLaps: _laps,
    ...older
  } = beforeVersion16(config);
  return older;
}
/** A saved room whose active player owes 1 and must sell some of `owned`. */
async function startSale(version: number, owned: readonly number[]) {
  const game = await startFour();
  const active = game.state.activeSeat;
  const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
  await runInDurableObject(stub, (_instance, durableState) => {
    const sql = durableState.storage.sql;
    const saved = JSON.parse(
      sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0].json,
    ) as GameState;
    const { sellBeyondDebt: _extraSales, ...oldConfig } = beforeVersion15(
      saved.config,
    );
    sql.exec("UPDATE meta SET v=? WHERE k='rulesVersion'", String(version));
    sql.exec(
      "UPDATE state SET json=? WHERE id=1",
      JSON.stringify({
        ...saved,
        config: version === 14 ? beforeVersion15(saved.config) : oldConfig,
        phase: "resolve",
        players: saved.players.map((player) =>
          player.seat === active
            ? { ...player, cash: -1, properties: owned }
            : player,
        ),
        properties: saved.properties.map((property) =>
          owned.includes(property.tile)
            ? { ...property, owner: active }
            : property,
        ),
        pending: {
          kind: "sell",
          seat: active,
          targets: owned,
          creditor: null,
          deadline: Date.now() + 120_000,
        },
        resolutionQueue: [{ kind: "finish" }],
      }),
    );
  });
  await evictDurableObject(stub);
  return { game, active, stub };
}
async function closeInbox(inbox: Inbox): Promise<void> {
  const closed = new Promise<void>((resolve) =>
    inbox.socket.addEventListener("close", () => resolve(), { once: true }),
  );
  inbox.socket.close(1000);
  await closed;
}
beforeEach(() => {
  // Edge throttling is covered in worker-api.test.ts; room fixtures share no quota.
  vi.spyOn(env.ROOM_CREATION_RATE_LIMIT, "limit").mockResolvedValue({
    success: true,
  });
});
afterEach(() => {
  for (const socket of activeSockets.splice(0)) socket.close(1000);
  vi.restoreAllMocks();
});

describe("Authoritative private rooms", () => {
  it("accepts exact duration and decision settings and starts with the chosen deadline", async () => {
    const response = await createRoom({
      name: "Alex",
      config: { timeLimitMinutes: 200, decisionSeconds: 37 },
      bots: 1,
    });
    expect(response.status).toBe(201);
    const host = await response.json<RoomCredentials>();
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby.config).toMatchObject({
      timeLimitMinutes: 200,
      decisionSeconds: 37,
    });
    expect(
      await roomOp(inbox, "start-exact", { type: "start", fillBots: false }),
    ).toBe("ack");
    const events = await eventsWith(inbox, "GameCreated");
    const created = events.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.config.decisionSeconds).toBe(37);
    expect(created.state.matchDeadline).toBe(
      created.state.startedAt + 200 * 60_000,
    );
  });
  it("persists unlimited settings across reconnect, schedules only decision timers and broadcasts an alarm roll", async () => {
    const response = await createRoom({
      name: "Alex",
      config: { timeLimitMinutes: null },
    });
    expect(response.status).toBe(201);
    const host = await response.json<RoomCredentials>();
    const guest = await join(host.roomCode, "Bo");
    const inbox = await connect(host);
    const guestInbox = await connect(guest);
    expect(
      (await inbox.next("welcome")).lobby.config.timeLimitMinutes,
    ).toBeNull();
    await guestInbox.next("welcome");
    expect(
      await roomOp(inbox, "start-unlimited", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    const created = await eventsWith(inbox, "GameCreated");
    const initial = created.events.find(
      (event) => event.type === "GameCreated",
    );
    if (initial?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(initial.state.config.timeLimitMinutes).toBeNull();
    expect(initial.state.matchDeadline).toBeNull();
    await eventsWith(guestInbox, "GameCreated");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const timers = await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql
        .exec<{ kind: string }>("SELECT kind FROM timers")
        .toArray(),
    );
    expect(timers).toEqual([{ kind: "decision" }]);
    await closeInbox(inbox);
    const reconnected = await connect(host, created.toSeq);
    const welcome = await reconnected.next("welcome");
    expect(welcome.lobby.config.timeLimitMinutes).toBeNull();
    const snapshot = await connect(host);
    expect((await snapshot.next("welcome")).snapshot?.matchDeadline).toBeNull();
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const state = JSON.parse(row.json) as GameState;
      if (!state.pending) throw new Error("Decision expected");
      const deadline = Date.now() - 1;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...state, pending: { ...state.pending, deadline } }),
      );
      sql.exec("UPDATE timers SET fire_at=? WHERE kind='decision'", deadline);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const rolled = await eventsWith(reconnected, "DiceRolled");
    const broadcast = await eventsWith(guestInbox, "DiceRolled");
    expect(broadcast).toEqual(rolled);
    expect(rolled.events.some((event) => event.type === "GameOver")).toBe(
      false,
    );
  });
  it("pauses abandoned matches with their deadlines intact, and keeps them so after eviction", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await Promise.all(game.inboxes.map(closeInbox));
    const dormant = await runInDurableObject(
      stub,
      (_instance, durableState) => {
        const sql = durableState.storage.sql;
        return {
          sockets: durableState.getWebSockets().length,
          state: sql
            .exec<{ seq: number; json: string }>(
              "SELECT seq,json FROM state WHERE id=1",
            )
            .toArray()[0],
          timers: sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers ORDER BY kind",
            )
            .toArray(),
        };
      },
    );
    expect(dormant.sockets).toBe(0);
    // One pause was stored, and no move.
    const pausedSeq = game.seq + 1;
    expect(dormant.state.seq).toBe(pausedSeq);
    expect(dormant.timers.map((timer) => timer.kind)).toEqual([
      "abandoned",
      "grace:0",
      "grace:1",
      "grace:2",
      "grace:3",
    ]);
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind LIKE 'grace:%'",
        Date.now() - 1,
      );
      durableState.storage.sql.exec(
        "UPDATE state SET json=json_set(json,'$.pause.startedAt',?)",
        Date.now() - 60_001,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const sleeping = await runInDurableObject(
      stub,
      async (_instance, durableState) => ({
        timers: durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers",
          )
          .toArray(),
        alarm: await durableState.storage.getAlarm(),
        seq: durableState.storage.sql
          .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
          .toArray()[0].seq,
      }),
    );
    expect(sleeping.timers.map((timer) => timer.kind)).toEqual(["abandoned"]);
    expect(sleeping.alarm).toBe(sleeping.timers[0].fire_at);
    expect(sleeping.seq).toBe(pausedSeq);
    // An old deployment may leave a due bot timer in an already abandoned room.
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "INSERT INTO timers(kind,fire_at) VALUES('bot',?)",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
            .toArray()[0].seq,
      ),
    ).toBe(pausedSeq);
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[0]);
    const welcome = await resumed.next("welcome");
    expect(welcome.seq).toBe(pausedSeq);
    expect(welcome.snapshot?.pause).toMatchObject({ unattended: true });
    expect(welcome.snapshot?.matchDeadline).toBe(game.state.matchDeadline);
    expect(welcome.snapshot?.pending?.deadline).toBe(
      game.state.pending?.deadline,
    );
    expect(
      await runInDurableObject(stub, (_instance, durableState) => ({
        turnTimers: durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind IN ('decision','bot')")
          .toArray().length,
        takeover: durableState.storage.sql
          .exec("SELECT v FROM meta WHERE k='takeover:0'")
          .toArray().length,
      })),
    ).toEqual({ turnTimers: 0, takeover: 0 });
  });

  it("expires an abandoned match once without replaying two hours of bot moves", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    // A restart drops everybody without telling the room, so it did not pause.
    await evictDurableObject(stub, { webSockets: "close" });
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...saved, matchDeadline: Date.now() - 1 }),
      );
      sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('randomness',?)",
        Date.now() - 1,
      );
      sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('bot',?)",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const ended = await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      return {
        state: JSON.parse(row.json) as GameState,
        events: sql
          .exec<{ json: string }>(
            "SELECT json FROM events WHERE seq>? ORDER BY seq",
            game.seq,
          )
          .toArray()
          .flatMap(
            (row) =>
              (JSON.parse(row.json) as { events: { type: string }[] }).events,
          ),
        timers: sql
          .exec<{ kind: string }>("SELECT kind FROM timers ORDER BY kind")
          .toArray()
          .map((timer) => timer.kind),
      };
    });
    expect(ended.state.status).toBe("finished");
    expect(
      ended.events.filter((event) => event.type === "GameOver"),
    ).toHaveLength(1);
    expect(ended.events.some((event) => event.type === "DiceRolled")).toBe(
      false,
    );
    expect(ended.timers).not.toContain("bot");
    expect(ended.timers).not.toContain("decision");
    expect(ended.timers).not.toContain("randomness");
    const resumed = await connect(game.credentials[0]);
    expect((await resumed.next("welcome")).snapshot?.result?.kind).toBe(
      "time-limit",
    );
  });

  it("leaves no application tables after room cleanup and ignores close callbacks", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const closed = new Promise<void>((resolve) =>
      inbox.socket.addEventListener("close", () => resolve(), { once: true }),
    );
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='cleanup'",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await closed;
    const missing = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}`),
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "room-not-found" });
    const missingJoin = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Late" }),
      }),
    );
    expect(missingJoin.status).toBe(404);
    expect(await missingJoin.json()).toEqual({ error: "room-not-found" });
    const tables = () =>
      runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('meta','seats','state','events','timers','commands')",
          )
          .toArray(),
      );
    expect(await tables()).toEqual([]);
    await evictDurableObject(stub);
    expect((await stub.fetch(`${origin}/missing`)).status).toBe(404);
    expect(await tables()).toEqual([]);
  });

  it("keeps unknown room reads, joins, health checks and alarms storage-free", async () => {
    const stub = env.GAME_ROOM.getByName("UNKNWN");
    const health = await stub.fetch(`${origin}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ kind: "game-room", status: "ok" });
    const missing = await stub.fetch(`${origin}/api/rooms/UNKNWN`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "room-not-found" });
    expect(await stub.join("Visitor")).toEqual({ error: "room-not-found" });
    const upgrade = await stub.fetch(
      new Request(`${origin}/ws/room/UNKNWN`, {
        headers: { Origin: origin, Upgrade: "websocket" },
      }),
    );
    expect(upgrade.status).toBe(401);
    expect(await upgrade.json()).toEqual({ error: "unauthorized" });
    await runInDurableObject(stub, async (instance, durableState) => {
      const room = instance as unknown as { alarm(): Promise<void> };
      await room.alarm();
      expect(
        durableState.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('meta','seats','state','events','timers','commands')",
          )
          .toArray(),
      ).toEqual([]);
      expect(await durableState.storage.getAlarm()).toBeNull();
    });
    await evictDurableObject(stub);
    const afterEviction = await stub.fetch(`${origin}/api/rooms/UNKNWN`);
    expect(afterEviction.status).toBe(404);
    expect(await afterEviction.json()).toEqual({ error: "room-not-found" });
    expect(
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='meta'",
          )
          .toArray(),
      ),
    ).toEqual([]);
  });

  it("broadcasts lobby disconnects without adding grace timers or extending cleanup", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const readTimers = () =>
      runInDurableObject(stub, async (_instance, durableState) => ({
        timers: durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers ORDER BY kind",
          )
          .toArray(),
        alarm: await durableState.storage.getAlarm(),
      }));
    const before = await readTimers();
    expect(before.timers.map((timer) => timer.kind)).toEqual(["cleanup"]);
    await closeInbox(guestInbox);
    for (;;) {
      const presence = await hostInbox.next("presence");
      if (presence.seat === guest.seat && presence.status === "away") break;
    }
    expect(await readTimers()).toEqual(before);
    const { seats } = await lobbyOf(host.roomCode);
    expect(seats[host.seat].online).toBe(true);
    expect(seats[guest.seat].online).toBe(false);
  });

  it("explicitly leaves the lobby and persists host authority on an online remaining human", async () => {
    const host = await create();
    const offlineGuest = await joinSeated(host.roomCode, "Bo");
    const nextHost = await joinSeated(host.roomCode, "Cam");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const nextHostInbox = await connect(nextHost);
    await nextHostInbox.next("welcome");
    const closed = waitForClose(hostInbox);
    const response = await leave(host);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, seatKept: false });
    expect(await closed).toEqual({ code: 1008, reason: "Left room" });
    // The others keep their places; the leader's stays open.
    const left = await lobbyOf(host.roomCode);
    expect(left.hostSeat).toBe(2);
    expect(left.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ...openPlaces(1),
      ["Bo", "human"],
      ["Cam", "human"],
      ...openPlaces(5),
    ]);
    await expectLeft(host);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await closeInbox(nextHostInbox);
    await evictDurableObject(stub);
    const resumed = await connect(nextHost);
    const welcome = await resumed.next("welcome");
    expect(welcome.you.seat).toBe(2);
    expect(welcome.lobby.hostSeat).toBe(2);
    const guestInbox = await connect(offlineGuest);
    await guestInbox.next("welcome");
    guestInbox.send({
      type: "lobby",
      id: "former-guest-start",
      op: { type: "start", fillBots: false },
    });
    expect((await guestInbox.next("reject")).reason).toBe("host-only");
    resumed.send({
      type: "lobby",
      id: "new-host-settings",
      op: {
        type: "settings",
        config: { ...welcome.lobby.config, startingCash: 3_000_000 },
      },
    });
    expect((await resumed.next("ack")).id).toBe("new-host-settings");
    expect((await lobbyOf(host.roomCode)).config.startingCash).toBe(3_000_000);
    for (const type of ["add-bot", "remove-bot"] as const) {
      resumed.send({ type: "lobby", id: type, op: { type, seat: 0 } });
      expect((await resumed.next("ack")).id).toBe(type);
    }
    resumed.send({
      type: "lobby",
      id: "new-host-start",
      op: { type: "start", fillBots: false },
    });
    expect((await resumed.next("ack")).id).toBe("new-host-start");
    const events = await resumed.next("events");
    expect(
      events.events.find((event) => event.type === "GameCreated"),
    ).toMatchObject({
      state: {
        players: [
          { seat: 1, name: "Bo" },
          { seat: 2, name: "Cam" },
        ],
      },
    });
  });

  it("keeps the host when a guest quits but retains seats for ordinary lobby disconnections", async () => {
    const host = await create();
    const guest = await joinSeated(host.roomCode, "Bo");
    const lastGuest = await joinSeated(host.roomCode, "Cam");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    const lastGuestInbox = await connect(lastGuest);
    await lastGuestInbox.next("welcome");
    await closeInbox(hostInbox);
    const disconnected = await lobbyOf(host.roomCode);
    expect(disconnected.hostSeat).toBe(host.seat);
    expect(disconnected.seats[host.seat]).toMatchObject({
      control: "human",
      online: false,
    });
    expect(disconnected.seats[lastGuest.seat].name).toBe("Cam");
    const resumed = await connect(host);
    await resumed.next("welcome");
    const closed = waitForClose(guestInbox);
    expect((await leave(guest)).status).toBe(200);
    await closed;
    const departed = await lobbyOf(host.roomCode);
    expect(departed.hostSeat).toBe(host.seat);
    expect(departed.seats[guest.seat].control).toBeNull();
    expect(departed.seats[lastGuest.seat]).toMatchObject({
      name: "Cam",
      control: "human",
      online: true,
    });
    expect((await join(host.roomCode, "Replacement")).seat).toBe(guest.seat);
    expect((await leave(guest)).status).toBe(401);
  });

  it("closes every tab, clears departed commands and ignores callbacks after the lobby seat is reused", async () => {
    const host = await create();
    const guest = await joinSeated(host.roomCode, "Bo");
    const hostInboxes = [await connect(host), await connect(host)];
    const guestInbox = await connect(guest);
    const welcome = await hostInboxes[0].next("welcome");
    await hostInboxes[1].next("welcome");
    await guestInbox.next("welcome");
    hostInboxes[0].send({
      type: "lobby",
      id: "reused-command",
      op: { type: "settings", config: welcome.lobby.config },
    });
    await hostInboxes[0].next("ack");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (instance, durableState) => {
      (
        instance as unknown as { departedSockets: WebSocket[] }
      ).departedSockets = durableState.getWebSockets(`seat:${host.seat}`);
    });
    const closes = hostInboxes.map(waitForClose);
    expect((await leave(host)).status).toBe(200);
    expect(await Promise.all(closes)).toEqual([
      { code: 1008, reason: "Left room" },
      { code: 1008, reason: "Left room" },
    ]);
    expect(
      await runInDurableObject(stub, (_instance, durableState) => ({
        seats: durableState.storage.sql
          .exec("SELECT seat FROM seats WHERE seat=0")
          .toArray(),
        commands: durableState.storage.sql
          .exec("SELECT id FROM commands WHERE seat=0")
          .toArray(),
      })),
    ).toEqual({ seats: [], commands: [] });
    const replacement = await joinSeated(host.roomCode, "Replacement");
    expect(replacement.seat).toBe(host.seat);
    const stalePresence = await runInDurableObject(stub, async (instance) => {
      const handlers = instance as unknown as {
        departedSockets: WebSocket[];
        webSocketClose(socket: WebSocket): Promise<void>;
        webSocketError(socket: WebSocket): Promise<void>;
        broadcast(message: ServerMessage): void;
      };
      const messages: ServerMessage[] = [];
      const original = handlers.broadcast;
      handlers.broadcast = (message) => messages.push(message);
      try {
        for (const socket of handlers.departedSockets) {
          await handlers.webSocketClose(socket);
          await handlers.webSocketError(socket);
        }
      } finally {
        handlers.broadcast = original;
      }
      return messages.filter((message) => message.type === "presence").length;
    });
    expect(stalePresence).toBe(0);
    const reused = await lobbyOf(host.roomCode);
    expect(reused.hostSeat).toBe(guest.seat);
    expect(reused.seats[replacement.seat]).toMatchObject({
      name: "Replacement",
      control: "human",
      online: false,
    });
    const replacementInbox = await connect(replacement);
    await replacementInbox.next("welcome");
    const guestClosed = waitForClose(guestInbox);
    expect((await leave(guest)).status).toBe(200);
    await guestClosed;
    replacementInbox.send({
      type: "lobby",
      id: "reused-command",
      op: { type: "settings", config: welcome.lobby.config },
    });
    expect((await replacementInbox.next("ack")).id).toBe("reused-command");
  });

  it("falls back to seat zero for legacy lobbies without persisted host metadata", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec("DELETE FROM meta WHERE k='host'"),
    );
    await evictDurableObject(stub);
    const hostInbox = await connect(host);
    const welcome = await hostInbox.next("welcome");
    expect(welcome.lobby.hostSeat).toBe(host.seat);
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    hostInbox.send({
      type: "lobby",
      id: "legacy-host",
      op: { type: "settings", config: welcome.lobby.config },
    });
    expect((await hostInbox.next("ack")).id).toBe("legacy-host");
    const closed = waitForClose(hostInbox);
    expect((await leave(host)).status).toBe(200);
    await closed;
    expect((await lobbyOf(host.roomCode)).hostSeat).toBe(guest.seat);
  });

  it("makes the next human host after everyone leaves even when bots occupy earlier seats", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    expect((await leave(host)).status).toBe(200);
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    guestInbox.send({
      type: "lobby",
      id: "earlier-bot",
      op: { type: "add-bot", seat: 0 },
    });
    expect((await guestInbox.next("ack")).id).toBe("earlier-bot");
    expect(
      await roomOp(guestInbox, "last-leader-lock", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    const closed = waitForClose(guestInbox);
    expect((await leave(guest)).status).toBe(200);
    await closed;
    expect((await lobbyOf(host.roomCode)).locked).toBe(false);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await evictDurableObject(stub);
    const replacement = await join(host.roomCode, "Replacement");
    expect(replacement.seat).toBe(1);
    const replacementInbox = await connect(replacement);
    const welcome = await replacementInbox.next("welcome");
    expect(welcome.lobby.hostSeat).toBe(replacement.seat);
    replacementInbox.send({
      type: "lobby",
      id: "new-human-start",
      op: { type: "start", fillBots: false },
    });
    expect((await replacementInbox.next("ack")).id).toBe("new-human-start");
    expect(
      (await replacementInbox.next("events")).events.some(
        (event) => event.type === "GameCreated",
      ),
    ).toBe(true);
  });

  it("rejects unauthenticated, foreign-token and cross-origin departures without changing the room", async () => {
    const host = await create();
    const foreign = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const readStored = () =>
      runInDurableObject(stub, (_instance, durableState) => ({
        meta: durableState.storage.sql
          .exec("SELECT k,v FROM meta ORDER BY k")
          .toArray(),
        seats: durableState.storage.sql
          .exec("SELECT seat,name,control,token_hash FROM seats ORDER BY seat")
          .toArray(),
        timers: durableState.storage.sql
          .exec("SELECT kind,fire_at FROM timers ORDER BY kind")
          .toArray(),
        sockets: durableState
          .getWebSockets()
          .filter((socket) => socket.readyState === WebSocket.OPEN).length,
      }));
    const before = await readStored();
    for (const [headers, status] of [
      [{ Origin: origin }, 401],
      [{ Origin: origin, Authorization: "Bearer test-token-not-real" }, 401],
      [{ Origin: origin, Authorization: `Bearer ${foreign.token}` }, 401],
      [
        { Origin: "https://evil.test", Authorization: `Bearer ${host.token}` },
        403,
      ],
    ] as const) {
      const response = await exports.default.fetch(
        new Request(`${origin}/api/rooms/${host.roomCode}/leave`, {
          method: "POST",
          headers,
        }),
      );
      expect(response.status).toBe(status);
      expect(await readStored()).toEqual(before);
    }
    const missing = await leave({ ...host, roomCode: "ZZYYYY" });
    expect(missing.status).toBe(401);
    expect(await missing.json()).toEqual({ error: "unauthorized" });
  });

  it.each(["active", "finished"] as const)(
    "preserves %s matches and their seat credentials on explicit departure",
    async (status) => {
      const host = await create();
      const hostInbox = await connect(host);
      await hostInbox.next("welcome");
      expect(
        await roomOp(hostInbox, "local-player", {
          type: "add-local",
          seat: 1,
          name: "Sam",
        }),
      ).toBe("ack");
      const guest = await joinSeated(host.roomCode, "Bo");
      const guestInbox = await connect(guest);
      await guestInbox.next("welcome");
      expect(
        await roomOp(hostInbox, "start", { type: "start", fillBots: false }),
      ).toBe("ack");
      await hostInbox.next("events");
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const secondTab = await connect(host);
      await secondTab.next("welcome");
      if (status === "finished") {
        await runInDurableObject(stub, (_instance, durableState) => {
          const row = durableState.storage.sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0];
          const state = JSON.parse(row.json) as GameState;
          durableState.storage.sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({ ...state, matchDeadline: Date.now() - 1 }),
          );
          durableState.storage.sql.exec(
            "UPDATE timers SET fire_at=? WHERE kind='match-end'",
            Date.now() - 1,
          );
        });
        expect(await runDurableObjectAlarm(stub)).toBe(true);
      }
      const readStored = () =>
        runInDurableObject(stub, (_instance, durableState) => ({
          state: durableState.storage.sql
            .exec("SELECT seq,json FROM state WHERE id=1")
            .toArray(),
          seats: durableState.storage.sql
            .exec(
              "SELECT seat,name,control,token_hash FROM seats ORDER BY seat",
            )
            .toArray(),
          commands: durableState.storage.sql
            .exec("SELECT seat,id FROM commands ORDER BY seat,id")
            .toArray(),
          locals: durableState.storage.sql
            .exec("SELECT seat,controller FROM local_seats ORDER BY seat")
            .toArray(),
          host: durableState.storage.sql
            .exec("SELECT v FROM meta WHERE k='host'")
            .toArray(),
        }));
      const before = await readStored();
      const closes = [hostInbox, secondTab].map(waitForClose);
      const leftAt = Date.now();
      expect((await leave(host)).status).toBe(200);
      expect(await Promise.all(closes)).toEqual([
        { code: 1008, reason: "Left room" },
        { code: 1008, reason: "Left room" },
      ]);
      for (const seat of [0, 1]) {
        for (;;) {
          const presence = await guestInbox.next("presence");
          if (presence.seat === seat && presence.status === "away") break;
        }
      }
      expect(await readStored()).toEqual(before);
      const lobby = await lobbyOf(host.roomCode);
      expect(lobby.hostSeat).toBe(host.seat);
      expect(lobby.seats[host.seat]).toMatchObject({
        control: "human",
        online: false,
      });
      expect(lobby.seats[1]).toMatchObject({
        name: "Sam",
        control: "human",
        online: false,
        controller: host.seat,
      });
      const grace = await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers WHERE kind IN ('grace:0','grace:1') ORDER BY kind",
          )
          .toArray(),
      );
      // Results only wait for a leader, so nobody else's grace matters there.
      expect(grace.map((timer) => timer.kind)).toEqual(
        status === "active" ? ["grace:0", "grace:1"] : ["grace:0"],
      );
      for (const timer of grace) {
        expect(timer.fire_at).toBeGreaterThanOrEqual(leftAt + 60_000);
        expect(timer.fire_at).toBeLessThanOrEqual(Date.now() + 60_000);
      }
      const resumed = await connect(host);
      expect(
        (await resumed.next("welcome")).lobby.seats
          .slice(0, 2)
          .map((seat) => seat.online),
      ).toEqual([true, true]);
      expect(
        await runInDurableObject(stub, (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind IN ('grace:0','grace:1')")
            .toArray(),
        ),
      ).toEqual([]);
    },
  );

  it("starts reconnect grace for humans who left the lobby and lets a bot take over", async () => {
    const host = await create();
    const guest = await join(host.roomCode, "Bo");
    const hostInbox = await connect(host);
    await hostInbox.next("welcome");
    const guestInbox = await connect(guest);
    await guestInbox.next("welcome");
    await closeInbox(guestInbox);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    expect(
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind LIKE 'grace:%'")
          .toArray(),
      ),
    ).toEqual([]);
    hostInbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    const started = await hostInbox.next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    const grace = await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql
        .exec<{ kind: string; fire_at: number }>(
          "SELECT kind,fire_at FROM timers WHERE kind LIKE 'grace:%'",
        )
        .toArray(),
    );
    expect(grace).toEqual([
      {
        kind: `grace:${guest.seat}`,
        fire_at: created.state.startedAt + 60_000,
      },
    ]);
    await runInDurableObject(stub, async (instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      // Anchor this case on the absent guest's first roll, regardless of the
      // shuffled starting order; the real connection/grace flow stays intact.
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: guest.seat,
          pending: {
            kind: "roll",
            seat: guest.seat,
            deadline: saved.pending?.deadline,
          },
        }),
      );
      const room = instance as unknown as { updateTimers(): Promise<void> };
      await room.updateTimers();
      sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind=?",
        Date.now() - 1,
        `grace:${guest.seat}`,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    for (;;) {
      const presence = await hostInbox.next("presence");
      if (presence.seat === guest.seat && presence.status === "bot") break;
    }
    const takeover = await runInDurableObject(
      stub,
      (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const row = sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return {
          meta: sql
            .exec<{ v: string }>(
              "SELECT v FROM meta WHERE k=?",
              `takeover:${guest.seat}`,
            )
            .toArray()[0]?.v,
          timers: sql
            .exec<{ kind: string }>(
              "SELECT kind FROM timers WHERE kind IN ('bot','decision')",
            )
            .toArray()
            .map((timer) => timer.kind),
          deadline: (JSON.parse(row.json) as GameState).matchDeadline,
        };
      },
    );
    expect(takeover).toEqual({
      meta: "true",
      timers: ["bot"],
      deadline: created.state.matchDeadline,
    });
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='bot'",
        Date.now() - 1,
      ),
    );
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const moved = await hostInbox.next("events");
    expect(
      moved.events.some(
        (event) => event.type === "DiceRolled" && event.seat === guest.seat,
      ),
    ).toBe(true);
  });

  it("does not rewrite unchanged timers or postpone a bot when another seat reconnects", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const timers = await runInDurableObject(
      stub,
      async (instance, durableState) => {
        const sql = durableState.storage.sql;
        const read = () =>
          sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers ORDER BY kind",
            )
            .toArray();
        const before = read();
        const changesBefore = sql
          .exec<{ changes: number }>("SELECT total_changes() AS changes")
          .toArray()[0].changes;
        const room = instance as unknown as { updateTimers(): Promise<void> };
        await room.updateTimers();
        await room.updateTimers();
        return {
          before,
          after: read(),
          changes:
            sql
              .exec<{ changes: number }>("SELECT total_changes() AS changes")
              .toArray()[0].changes - changesBefore,
        };
      },
    );
    expect(timers.after).toEqual(timers.before);
    expect(timers.changes).toBe(0);
  });

  it.each([
    [2_000_000, "LeftIsland"],
    [100_000, "DiceRolled"],
  ] as const)(
    "a Lost Island bot with %i cash acts before its decision deadline",
    async (cash, eventType) => {
      const host = await create("secure", 1);
      const inbox = await connect(host);
      await inbox.next("welcome");
      expect(
        await roomOp(inbox, "start-island", { type: "start", fillBots: false }),
      ).toBe("ack");
      await inbox.next("events");
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const timing = await runInDurableObject(
        stub,
        async (instance, durableState) => {
          const sql = durableState.storage.sql;
          const saved = JSON.parse(
            sql
              .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
              .toArray()[0].json,
          ) as GameState;
          const now = Date.now();
          const deadline = now + 60_000;
          sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({
              ...saved,
              config: { ...saved.config, decisionSeconds: 60 },
              activeSeat: 1,
              players: saved.players.map((player) =>
                player.seat === 1
                  ? {
                      ...player,
                      position: 8,
                      onIsland: true,
                      islandTurns: 0,
                      cash,
                    }
                  : player,
              ),
              pending: { kind: "island", seat: 1, fee: 200_000, deadline },
            }),
          );
          sql.exec("DELETE FROM timers WHERE kind IN ('bot','decision')");
          const room = instance as unknown as { updateTimers(): Promise<void> };
          await room.updateTimers();
          const timers = sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers WHERE kind IN ('bot','decision')",
            )
            .toArray();
          // Keep the platform alarm in the future; invoke it explicitly after only
          // the SQL timer is due, avoiding a race with workerd's automatic alarm.
          await durableState.storage.setAlarm(now + 30_000);
          sql.exec(
            "UPDATE timers SET fire_at=? WHERE kind='bot'",
            Date.now() - 1,
          );
          return { now, deadline, timers };
        },
      );
      expect(timing.timers).toEqual([
        { kind: "bot", fire_at: timing.now + BOT_TIMING.choice },
      ]);
      expect(timing.timers[0].fire_at).toBeLessThan(timing.deadline);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      const events = await eventsWith(inbox, eventType);
      expect(events.events).toContainEqual(
        expect.objectContaining({ type: eventType, seat: 1 }),
      );
    },
  );

  it.each(["easy", "medium", "hard"] as const)(
    "persists %s bot difficulty through settings, eviction, reconnect and bot alarm",
    async (level) => {
      const host = await create("secure", 1);
      const inbox = await connect(host);
      const welcome = await inbox.next("welcome");
      expect(welcome.lobby.config.botDifficulty).toBe("medium");
      expect(
        await roomOp(inbox, "set-level", {
          type: "settings",
          config: { ...welcome.lobby.config, botDifficulty: level },
        }),
      ).toBe("ack");
      expect((await lobbyOf(host.roomCode)).config.botDifficulty).toBe(level);
      expect(
        await roomOp(inbox, "start-level", { type: "start", fillBots: false }),
      ).toBe("ack");
      await inbox.next("events");
      expect(
        await roomOp(inbox, "late-level", {
          type: "settings",
          config: { ...welcome.lobby.config, botDifficulty: "easy" },
        }),
      ).toBe("game-already-started");
      await closeInbox(inbox);
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const state = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        expect(state.config.botDifficulty).toBe(level);
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...state,
            round: BOT_POLICY.easyLapsePeriod - 2,
            activeSeat: 1,
            players: state.players.map((player) =>
              player.seat === 1
                ? { ...player, position: 1, cash: 2_000_000 }
                : player,
            ),
            pending: {
              kind: "buy",
              seat: 1,
              tile: 1,
              maxLevel: 2,
              deadline: Date.now() + 60_000,
            },
          }),
        );
      });
      await evictDurableObject(stub);
      const resumed = await connect(host);
      const recovered = await resumed.next("welcome");
      expect(recovered.snapshot?.config.botDifficulty).toBe(level);
      expect(recovered.lobby.config.botDifficulty).toBe(level);
      await runInDurableObject(stub, async (_instance, durableState) => {
        await durableState.storage.setAlarm(Date.now() + 30_000);
        durableState.storage.sql.exec(
          "UPDATE timers SET fire_at=? WHERE kind='bot'",
          Date.now() - 1,
        );
      });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      const batch = await eventsWith(resumed, "PropertyBought");
      expect(batch.events).toContainEqual(
        expect.objectContaining({
          type: "PropertyBought",
          seat: 1,
          tile: 1,
          level: level === "easy" ? 1 : 2,
        }),
      );
    },
  );

  it("freezes mixed bot choices through reload, alarms, another lobby and a freed seat", async () => {
    const host = await create("secure", 3);
    let inbox = await connect(host);
    const welcome = await inbox.next("welcome");
    const levels = ["easy", "hard", "medium"] as const;
    for (const [index, difficulty] of levels.entries())
      expect(
        await roomOp(inbox, `pick-${index}`, {
          type: "bot-difficulty",
          seat: index + 1,
          difficulty,
        }),
      ).toBe("ack");
    expect(
      await roomOp(inbox, "new-default", {
        type: "settings",
        config: {
          ...welcome.lobby.config,
          botDifficulty: "hard",
          timeLimitMinutes: null,
        },
      }),
    ).toBe("ack");
    const botLevels = async () =>
      (await lobbyOf(host.roomCode)).seats
        .filter((entry) => entry.control === "bot")
        .map((entry) => entry.botDifficulty);
    expect(await botLevels()).toEqual(levels);
    await closeInbox(inbox);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await evictDurableObject(stub);
    inbox = await connect(host);
    expect(
      (await inbox.next("welcome")).lobby.seats
        .slice(1, 4)
        .map((entry) => entry.botDifficulty),
    ).toEqual(levels);
    expect(
      await roomOp(inbox, "mixed-start", { type: "start", fillBots: false }),
    ).toBe("ack");
    const batch = await eventsWith(inbox, "GameCreated");
    const created = batch.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.config).toMatchObject({
      botDifficulty: "hard",
      timeLimitMinutes: null,
      turnOrderRule: "clockwise",
      festivalDistribution: "spread",
    });
    expect(created.state.matchDeadline).toBeNull();
    expect(created.state.players.map((player) => player.botDifficulty)).toEqual(
      [undefined, ...levels],
    );
    expect(
      await roomOp(inbox, "late-pick", {
        type: "bot-difficulty",
        seat: 1,
        difficulty: "hard",
      }),
    ).toBe("game-already-started");
    for (const seat of [1, 2, 3] as const) {
      await runInDurableObject(stub, async (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const state = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...state,
            round: BOT_POLICY.easyLapsePeriod - 2,
            activeSeat: seat,
            players: state.players.map((player) => ({
              ...player,
              properties: player.properties.filter((tile) => tile !== 1),
              ...(player.seat === seat ? { position: 1, cash: 2_000_000 } : {}),
            })),
            properties: state.properties.map((property) =>
              property.tile === 1
                ? { ...property, owner: null, level: 0 }
                : property,
            ),
            pending: {
              kind: "buy",
              seat,
              tile: 1,
              maxLevel: 2,
              deadline: Date.now() + 60_000,
            },
          }),
        );
        sql.exec(
          "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('bot',?)",
          Date.now() - 1,
        );
        await durableState.storage.setAlarm(Date.now() + 30_000);
      });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      expect((await eventsWith(inbox, "PropertyBought")).events).toContainEqual(
        expect.objectContaining({
          type: "PropertyBought",
          seat,
          tile: 1,
          level: seat === 1 ? 1 : 2,
        }),
      );
    }
    await closeInbox(inbox);
    await evictDurableObject(stub);
    inbox = await connect(host);
    expect(
      (await inbox.next("welcome")).snapshot?.players.map(
        (player) => player.botDifficulty,
      ),
    ).toEqual([undefined, ...levels]);
    expect(
      await roomOp(inbox, "mixed-return", { type: "return-to-lobby" }),
    ).toBe("ack");
    expect(await botLevels()).toEqual(levels);
    expect(
      await roomOp(inbox, "remove-middle", { type: "remove-bot", seat: 2 }),
    ).toBe("ack");
    expect(await botLevels()).toEqual(["easy", "medium"]);
    expect(
      await roomOp(inbox, "fill-again", { type: "start", fillBots: true }),
    ).toBe("ack");
    const second = await eventsWith(inbox, "GameCreated");
    const restarted = second.events.find(
      (event) => event.type === "GameCreated",
    );
    expect(
      restarted?.type === "GameCreated"
        ? restarted.state.players.map((player) => player.botDifficulty)
        : [],
    ).toEqual([undefined, "easy", "hard", "medium"]);
  });

  it("restricts individual bot choices to a room leader and a real lobby bot", async () => {
    const host = await create();
    const guest = await joinSeated(host.roomCode, "Guest");
    const hostInbox = await connect(host);
    const guestInbox = await connect(guest);
    await hostInbox.next("welcome");
    await guestInbox.next("welcome");
    expect(
      await roomOp(hostInbox, "seat-bot", { type: "add-bot", seat: 2 }),
    ).toBe("ack");
    expect(
      await roomOp(guestInbox, "guest-level", {
        type: "bot-difficulty",
        seat: 2,
        difficulty: "easy",
      }),
    ).toBe("host-only");
    for (const seat of [0, 1, 3])
      expect(
        await roomOp(hostInbox, `not-bot-${seat}`, {
          type: "bot-difficulty",
          seat,
          difficulty: "hard",
        }),
      ).toBe("not-a-bot");
    expect(
      await roomOp(hostInbox, "leader-level", {
        type: "bot-difficulty",
        seat: 2,
        difficulty: "easy",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[2].botDifficulty).toBe("easy");
    const op = { type: "bot-difficulty", seat: 2, difficulty: "easy" };
    for (const invalid of [
      { ...op, difficulty: "expert" },
      { ...op, seat: 8 },
      { ...op, extra: true },
    ])
      expect(
        ClientMessageSchema.safeParse({
          type: "lobby",
          id: "invalid-level",
          op: invalid,
        }).success,
      ).toBe(false);
  });

  it.each([false, true])(
    "loads an old seat schema without writing, then adds bot choices on mutation (%s)",
    async (choose) => {
      const host = await create("secure", 1);
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        sql.exec("ALTER TABLE seats DROP COLUMN bot_difficulty");
        const room = JSON.parse(
          sql
            .exec<{ v: string }>("SELECT v FROM meta WHERE k='room'")
            .toArray()[0].v,
        ) as { config: Record<string, unknown> };
        delete room.config.botDifficulty;
        sql.exec("UPDATE meta SET v=? WHERE k='room'", JSON.stringify(room));
      });
      await evictDurableObject(stub);
      expect((await lobbyOf(host.roomCode)).seats[1].botDifficulty).toBe(
        "medium",
      );
      await runInDurableObject(stub, (_instance, durableState) => {
        expect(
          durableState.storage.sql
            .exec<{ name: string }>("PRAGMA table_info(seats)")
            .toArray()
            .map((column) => column.name),
        ).not.toContain("bot_difficulty");
      });
      const inbox = await connect(host);
      await inbox.next("welcome");
      if (choose)
        expect(
          await roomOp(inbox, "legacy-choice", {
            type: "bot-difficulty",
            seat: 1,
            difficulty: "easy",
          }),
        ).toBe("ack");
      expect(
        await roomOp(inbox, "legacy-start", { type: "start", fillBots: false }),
      ).toBe("ack");
      const created = (await eventsWith(inbox, "GameCreated")).events.find(
        (event) => event.type === "GameCreated",
      );
      expect(
        created?.type === "GameCreated"
          ? created.state.players[1].botDifficulty
          : null,
      ).toBe(choose ? "easy" : "medium");
      await runInDurableObject(stub, (_instance, durableState) => {
        expect(
          durableState.storage.sql
            .exec<{ bot_difficulty: string }>(
              "SELECT bot_difficulty FROM seats WHERE seat=1",
            )
            .toArray()[0].bot_difficulty,
        ).toBe(choose ? "easy" : "medium");
      });
    },
  );

  it("clears an individual bot choice when a human takes its place and uses the match default on disconnect", async () => {
    const host = await create("secure", 3);
    const inbox = await connect(host);
    const welcome = await inbox.next("welcome");
    expect(
      await roomOp(inbox, "easy-seat", {
        type: "bot-difficulty",
        seat: 1,
        difficulty: "easy",
      }),
    ).toBe("ack");
    expect(
      await roomOp(inbox, "hard-replacement", {
        type: "settings",
        config: { ...welcome.lobby.config, botDifficulty: "hard" },
      }),
    ).toBe("ack");
    expect(
      await roomOp(inbox, "replacement-start", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    await eventsWith(inbox, "GameCreated");
    const late = await join(host.roomCode, "Late");
    const lateInbox = await connect(late);
    const waiting = await lateInbox.next("welcome");
    if (!waiting.you.member) throw new Error("Waiting member expected");
    expect(
      await roomOp(inbox, "replace-easy", {
        type: "replace-bot",
        seat: 1,
        member: waiting.you.member,
      }),
    ).toBe("ack");
    const promoted = await lateInbox.next("welcome");
    expect(
      promoted.snapshot?.players.find((player) => player.seat === 1),
    ).toMatchObject({ control: "human", name: "Late" });
    expect(
      promoted.snapshot?.players.find((player) => player.seat === 1)
        ?.botDifficulty,
    ).toBeUndefined();
    expect(
      (await lobbyOf(host.roomCode)).seats[1].botDifficulty,
    ).toBeUndefined();
    await closeInbox(lateInbox);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, async (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const state = JSON.parse(
        sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0].json,
      ) as GameState;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...state,
          activeSeat: 1,
          players: state.players.map((player) =>
            player.seat === 1
              ? { ...player, position: 1, cash: 2_000_000 }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: 1,
            tile: 1,
            maxLevel: 2,
            deadline: Date.now() + 60_000,
          },
        }),
      );
      sql.exec("DELETE FROM timers WHERE kind IN ('bot','decision')");
      sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='grace:1'",
        Date.now() - 1,
      );
      await durableState.storage.setAlarm(Date.now() + 30_000);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    await runInDurableObject(stub, async (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='bot'",
        Date.now() - 1,
      );
      await durableState.storage.setAlarm(Date.now() + 30_000);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await eventsWith(inbox, "PropertyBought")).events).toContainEqual(
      expect.objectContaining({
        type: "PropertyBought",
        seat: 1,
        tile: 1,
        level: 2,
      }),
    );
    expect(
      await roomOp(inbox, "human-return", { type: "return-to-lobby" }),
    ).toBe("ack");
    expect(
      (await lobbyOf(host.roomCode)).seats[1].botDifficulty,
    ).toBeUndefined();
  });

  it("lets a bot act only after the animations of its previous move", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const result = await runInDurableObject(
      stub,
      async (instance, durableState) => {
        const sql = durableState.storage.sql;
        const row = sql
          .exec<{ seq: number; json: string }>(
            "SELECT seq,json FROM state WHERE id=1",
          )
          .toArray()[0];
        const saved = JSON.parse(row.json) as GameState;
        // A bot followed by another bot: whatever the dice, the next
        // decision belongs to a bot, so it is paced by the bot timer.
        const order = saved.turnOrder;
        const bot = order.find(
          (seat, index) =>
            seat !== host.seat &&
            order[(index + 1) % order.length] !== host.seat,
        );
        if (bot === undefined) throw new Error("Expected two bots in a row");
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            activeSeat: bot,
            pending: { kind: "roll", seat: bot, deadline: Date.now() + 10_000 },
          }),
        );
        const room = instance as unknown as {
          beginDice(
            seat: Seat,
            action: { type: "Roll" },
            intentId: null,
            atSeq: number,
          ): Promise<void>;
        };
        const rolledAt = Date.now();
        await room.beginDice(bot, { type: "Roll" }, null, row.seq);
        const next = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        return {
          rolledAt,
          next,
          timers: sql
            .exec<{ kind: string; fire_at: number }>(
              "SELECT kind,fire_at FROM timers WHERE kind IN ('bot','decision')",
            )
            .toArray(),
        };
      },
    );
    expect(result.next.pending?.seat).not.toBe(host.seat);
    expect(result.timers).toEqual([
      { kind: "bot", fire_at: botDecisionAt(toPublic(result.next)) },
    ]);
    // At least the dice throw and a pause, not a fixed 900 ms.
    expect(result.timers[0].fire_at - result.rolledAt).toBeGreaterThanOrEqual(
      DECISION_TIMING.diceAnimation + BOT_TIMING.roll,
    );
  });

  it("measures zero SQL row writes for a timer refresh that previously rewrote five rows", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    const measured = await runInDurableObject(
      stub,
      async (instance, durableState) => {
        const sql = durableState.storage.sql;
        const saved = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        if (!saved.pending || saved.matchDeadline === null)
          throw new Error("Timed human decision expected");
        // Execute the exact previous timer write sequence against the same timers,
        // in a table with the rowid that rooms had then.
        sql.exec(
          "CREATE TABLE previous_timers (kind TEXT PRIMARY KEY, fire_at INTEGER NOT NULL)",
        );
        sql.exec("INSERT INTO previous_timers SELECT kind,fire_at FROM timers");
        // Cursor counters include primary-key index writes, not just total_changes().
        const previous = [
          sql.exec(
            "DELETE FROM previous_timers WHERE kind IN ('bot','decision')",
          ).rowsWritten,
          sql.exec(
            "INSERT OR REPLACE INTO previous_timers(kind,fire_at) VALUES('match-end',?)",
            saved.matchDeadline,
          ).rowsWritten,
          sql.exec(
            "INSERT OR REPLACE INTO previous_timers(kind,fire_at) VALUES('decision',?)",
            saved.pending.deadline,
          ).rowsWritten,
        ].reduce((total, count) => total + count, 0);
        sql.exec("DROP TABLE previous_timers");
        const originalExec = sql.exec.bind(sql);
        let current = 0;
        const spy = vi
          .spyOn(sql, "exec")
          .mockImplementation(
            <T extends Record<string, SqlStorageValue>>(
              query: string,
              ...bindings: SqlStorageValue[]
            ) => {
              const cursor = originalExec<T>(query, ...bindings);
              current += cursor.rowsWritten;
              return cursor;
            },
          );
        const room = instance as unknown as { updateTimers(): Promise<void> };
        try {
          await room.updateTimers();
        } finally {
          spy.mockRestore();
        }
        return { previous, current };
      },
    );
    expect(measured).toEqual({ previous: 5, current: 0 });
  });

  it("answers clock sync without reading or writing SQLite", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, async (instance, durableState) => {
      const spy = vi.spyOn(durableState.storage.sql, "exec");
      try {
        const room = instance as unknown as {
          webSocketMessage(socket: WebSocket, frame: string): Promise<void>;
        };
        await room.webSocketMessage(
          durableState.getWebSockets()[0],
          JSON.stringify({ type: "ping", t: 123 }),
        );
        expect(spy).not.toHaveBeenCalled();
      } finally {
        spy.mockRestore();
      }
    });
    expect(await inbox.next("pong")).toMatchObject({ t: 123 });
  });

  it("suspends legacy beacon retries while nobody is connected and keeps the committed round", async () => {
    const host = await create("drand");
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, async (instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ seq: number; json: string }>(
          "SELECT seq,json FROM state WHERE id=1",
        )
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const room = instance as unknown as {
        beginDice(
          seat: Seat,
          action: { type: "Roll" },
          intentId: null,
          atSeq: number,
        ): Promise<void>;
      };
      await room.beginDice(saved.activeSeat, { type: "Roll" }, null, row.seq);
    });
    const commitment = (await inbox.next("randomness")).commitment;
    await closeInbox(inbox);
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind='randomness'")
            .toArray().length,
      ),
    ).toBe(0);
    await evictDurableObject(stub);
    const resumed = await connect(host);
    expect((await resumed.next("welcome")).randomness).toEqual({
      status: "waiting",
      commitment,
    });
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind='randomness'")
            .toArray().length,
      ),
    ).toBe(1);
  });

  it("defaults new rooms to immediate secure dice without external network calls", async () => {
    const externalFetch = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("External network must not be needed"));
    const { credentials, inboxes, state, seq } = await startFour();
    const reconnect = await connect(credentials[0]);
    const welcome = await reconnect.next("welcome");
    expect(welcome.lobby.config.randomnessMode).toBe("secure");

    const current = inboxes[state.activeSeat];
    current.send({
      type: "intent",
      id: "secure-default-roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    expect(await answer(current, "secure-default-roll")).toBe("ack");
    // The roll comes in one message, proof included, and only then its ack.
    expect(
      current.received
        .slice(-2)
        .map((message) => [message.type, "id" in message ? message.id : null]),
    ).toEqual([
      ["events", null],
      ["ack", "secure-default-roll"],
    ]);
    expect(
      current.received.filter((message) => message.type === "randomness"),
    ).toEqual([]);
    const events = await current.next("events");
    const rolled = events.events.find((event) => event.type === "DiceRolled");
    if (rolled?.type !== "DiceRolled") throw new Error("DiceRolled expected");
    expect(rolled.dice.every((die) => die >= 1 && die <= 6)).toBe(true);
    expect(events.proofs?.[0].proof).toMatchObject({
      mode: "secure",
      dice: rolled.dice,
      round: null,
      chainHash: null,
      randomness: null,
      signature: null,
      verified: false,
      source: "Web Crypto / server CSPRNG",
    });
    expect(events.proofs?.[0].proof.availableAt).toBe(
      events.proofs?.[0].proof.committedAt,
    );
    expect(externalFetch).not.toHaveBeenCalled();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    expect(await readRoll(stub)).toMatchObject({
      pending: null,
      retryAt: null,
    });
    // The command went in with the roll: the same id is refused even after a
    // restart, and even with a fresh sequence.
    await evictDurableObject(stub);
    current.send({
      type: "intent",
      id: "secure-default-roll",
      atSeq: events.toSeq,
      action: { type: "Roll" },
    });
    expect(await answer(current, "secure-default-roll")).toBe("duplicate");
  });

  it("still plays a secure roll that the previous build left as a commitment", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    const now = Date.now();
    const commitment = {
      mode: "secure",
      context: JSON.stringify([
        "polytour/dice/v1",
        credentials[0].roomCode,
        seq,
        state.activeSeat,
      ]),
      committedAt: now,
      availableAt: now,
      round: null,
      chainHash: null,
    };
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      sql.exec(
        "INSERT INTO meta(k,v) VALUES('pendingDice',?)",
        JSON.stringify({
          commitment,
          seat: state.activeSeat,
          action: { type: "Roll" },
          intentId: "left-behind",
          atSeq: seq,
        }),
      );
      sql.exec(
        "INSERT INTO commands(seat,id) VALUES(?,'left-behind')",
        state.activeSeat,
      );
      sql.exec("DELETE FROM timers WHERE kind='decision'");
      sql.exec("INSERT INTO timers(kind,fire_at) VALUES('randomness',?)", now);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const inbox = inboxes[state.activeSeat];
    const events = await eventsWith(inbox, "DiceRolled");
    expect(events.proofs).toHaveLength(1);
    expect(events.proofs?.[0].proof).toMatchObject(commitment);
    expect(await inbox.next("randomness")).toMatchObject({
      status: "resolved",
      proof: events.proofs?.[0].proof,
    });
    const after = await readRoll(stub);
    expect(after).toMatchObject({ pending: null, retryAt: null });
    expect(after.seq).toBe(events.toSeq);
    // That build kept the command in its own table, which still counts.
    inbox.send({
      type: "intent",
      id: "left-behind",
      atSeq: after.seq,
      action: { type: "Roll" },
    });
    expect(await answer(inbox, "left-behind")).toBe("duplicate");
  });

  it.each([
    ["intent", "dice"],
    ["decision", "dice"],
    ["intent", "storage"],
  ] as const)(
    "tries a secure roll again after five seconds, without an alarm loop (%s, %s failed)",
    async (cause, failure) => {
      const { credentials, inboxes, state, seq } = await startFour();
      const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
      const inbox = inboxes[state.activeSeat];
      const getRandomValues = crypto.getRandomValues.bind(crypto);
      const broken =
        failure === "dice"
          ? // Only the dice ask for sixteen bytes.
            vi.spyOn(crypto, "getRandomValues").mockImplementation(((
              view: Uint8Array,
            ) => {
              if (view.byteLength === 16) throw new Error("No entropy");
              return getRandomValues(view);
            }) as typeof crypto.getRandomValues)
          : await runInDurableObject(stub, (_instance, { storage }) => {
              // The state is stored just before its events: neither may stay.
              const exec = storage.sql.exec.bind(storage.sql);
              return vi
                .spyOn(storage.sql, "exec")
                .mockImplementation(
                  <T extends Record<string, SqlStorageValue>>(
                    query: string,
                    ...bindings: SqlStorageValue[]
                  ) => {
                    if (query.startsWith("INSERT INTO events"))
                      throw new Error("Storage failed");
                    return exec<T>(query, ...bindings);
                  },
                );
            });
      const before = Date.now();
      if (cause === "intent") {
        inbox.send({
          type: "intent",
          id: "unlucky",
          atSeq: seq,
          action: { type: "Roll" },
        });
        expect(await answer(inbox, "unlucky")).toBe("ack");
      } else {
        await runInDurableObject(stub, (_instance, durableState) => {
          const sql = durableState.storage.sql;
          const row = sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0];
          const saved = JSON.parse(row.json) as GameState;
          sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({
              ...saved,
              pending: { ...saved.pending, deadline: before - 1 },
            }),
          );
          sql.exec(
            "UPDATE timers SET fire_at=? WHERE kind='decision'",
            before - 1,
          );
        });
        expect(await runDurableObjectAlarm(stub)).toBe(true);
      }
      const failed = await inbox.next("randomness");
      expect(failed.status).toBe("error");
      expect(failed.commitment?.mode).toBe("secure");
      const waiting = await readRoll(stub);
      expect(waiting.seq).toBe(seq);
      expect(waiting.pending).toMatchObject({
        commitment: failed.commitment,
        intentId: cause === "intent" ? "unlucky" : null,
        atSeq: seq,
      });
      expect(waiting.timers).not.toContain("decision");
      expect(waiting.retryAt).toBeGreaterThanOrEqual(before + 5000);
      // The next alarm is the retry: nothing overdue wakes the room before it.
      expect(waiting.alarm).toBe(waiting.retryAt);
      inbox.send({
        type: "intent",
        id: "impatient",
        atSeq: seq,
        action: { type: "Roll" },
      });
      expect(await answer(inbox, "impatient")).toBe("randomness-pending");

      broken.mockRestore();
      await evictDurableObject(stub);
      await runInDurableObject(stub, (_instance, durableState) => {
        durableState.storage.sql.exec(
          "UPDATE timers SET fire_at=? WHERE kind='randomness'",
          Date.now() - 1,
        );
      });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      const events = await eventsWith(inbox, "DiceRolled");
      expect(events.fromSeq).toBe(seq + 1);
      expect(events.proofs?.[0].proof).toMatchObject(failed.commitment ?? {});
      const after = await readRoll(stub);
      expect(after).toMatchObject({ pending: null, retryAt: null });
      expect(after.alarm).toBeGreaterThan(Date.now());
      if (cause === "decision") return;
      inbox.send({
        type: "intent",
        id: "unlucky",
        atSeq: after.seq,
        action: { type: "Roll" },
      });
      expect(await answer(inbox, "unlucky")).toBe("duplicate");
    },
  );

  it("refuses an answer that comes twice, however long ago the first one was", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    const inbox = inboxes[state.activeSeat];
    const roll = {
      type: "intent",
      id: "once",
      atSeq: seq,
      action: { type: "Roll" },
    };
    inbox.send(roll);
    expect(await answer(inbox, "once")).toBe("ack");
    inbox.send(roll);
    expect(await answer(inbox, "once")).toBe("stale");
    // The first answers of a match are far behind; its last ones are known by id.
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    for (let action = 0; action < 20; action += 1) {
      now = Math.max(now + 1, (await readRoll(stub)).alarm ?? 0);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      const current = await readRoll(stub);
      expect(current.seq).toBeGreaterThan(seq);
      inbox.send(action < 10 ? { ...roll, atSeq: current.seq } : roll);
      expect(await answer(inbox, "once")).toBe(
        action < 10 ? "duplicate" : "stale",
      );
    }
    // An accepted answer without events has no row of the log to be kept in.
    await runInDurableObject(stub, (instance, durableState) => {
      const saved = JSON.parse(
        durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0].json,
      ) as GameState;
      const room = instance as unknown as {
        persist(
          state: GameState,
          events: GameEvent[],
          command: { seat: Seat; id: string },
        ): void;
      };
      room.persist(saved, [], { seat: state.activeSeat, id: "silent" });
    });
    inbox.send({
      ...roll,
      id: "silent",
      atSeq: (await readRoll(stub)).seq,
    });
    expect(await answer(inbox, "silent")).toBe("duplicate");
  }, 20_000);

  it("goes on after a secure roll whose next alarm could not be set", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    const inbox = inboxes[state.activeSeat];
    await runInDurableObject(stub, (instance) => {
      const room = instance as unknown as { scheduleAlarm(): Promise<void> };
      vi.spyOn(room, "scheduleAlarm").mockRejectedValueOnce(
        new Error("Alarm failed"),
      );
    });
    inbox.send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    expect(await answer(inbox, "roll")).toBe("ack");
    const rolled = await eventsWith(inbox, "DiceRolled");
    // The roll is stored: rolling it again would block the match for good.
    expect(await readRoll(stub)).toMatchObject({
      seq: rolled.toSeq,
      pending: null,
      retryAt: null,
    });
    expect(
      inbox.received.filter((message) => message.type === "randomness"),
    ).toEqual([]);
    // The alarm of the decision before is still there, and sets the next one.
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await readRoll(stub)).alarm).toBeGreaterThan(Date.now());
  });

  it("forgets a failed secure roll when another answer rolls in its place", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    const getRandomValues = crypto.getRandomValues.bind(crypto);
    let failures = 1;
    vi.spyOn(crypto, "getRandomValues").mockImplementation(((
      view: Uint8Array,
    ) => {
      // Only the dice ask for sixteen bytes.
      if (view.byteLength === 16 && failures-- > 0)
        throw new Error("No entropy");
      return getRandomValues(view);
    }) as typeof crypto.getRandomValues);
    // Two devices of one player answer together, and the first has no dice.
    await runInDurableObject(stub, async (instance) => {
      const room = instance as unknown as {
        beginDice(
          seat: Seat,
          action: { type: "Roll" },
          intentId: string,
          atSeq: number,
        ): Promise<void>;
      };
      await Promise.all(
        ["television", "phone"].map((id) =>
          room.beginDice(state.activeSeat, { type: "Roll" }, id, seq),
        ),
      );
    });
    const rolled = await eventsWith(inboxes[0], "DiceRolled");
    expect(rolled.fromSeq).toBe(seq + 1);
    // Its commitment is for a sequence that is gone: kept, it would refuse every
    // answer of the match for good.
    const after = await readRoll(stub);
    expect(after).toMatchObject({
      seq: rolled.toSeq,
      pending: null,
      retryAt: null,
    });
    expect(after.alarm).toBeGreaterThan(Date.now());
  });

  it("ends a match whose time ran out before a secure roll could be stored", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    await runInDurableObject(stub, async (instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...(JSON.parse(row.json) as GameState),
          matchDeadline: Date.now() - 1,
        }),
      );
      const room = instance as unknown as {
        beginDice(
          seat: Seat,
          action: { type: "Roll" },
          intentId: null,
          atSeq: number,
        ): Promise<void>;
      };
      await room.beginDice(state.activeSeat, { type: "Roll" }, null, seq);
    });
    const { events, proofs } = await eventsWith(inboxes[0], "GameOver");
    expect(events.some((event) => event.type === "DiceRolled")).toBe(false);
    expect(proofs).toBeUndefined();
    expect(await readRoll(stub)).toMatchObject({
      pending: null,
      retryAt: null,
    });
  });

  it("keeps scaffold health checks and rejects the removed debug handshake", async () => {
    const response = await exports.default.fetch(
      new Request(`${origin}/api/health`),
    );
    expect(await response.json()).toEqual({ status: "ok" });
    expect(
      (await exports.default.fetch(new Request(`${origin}/ws/debug/hello`)))
        .status,
    ).toBe(404);
    const room = env.GAME_ROOM.getByName("TESTAA");
    expect(await (await room.fetch(`${origin}/health`)).json()).toEqual({
      kind: "game-room",
      status: "ok",
    });
  });

  it("does not create rooms by connecting and checks origin + seat capability", async () => {
    const missing = await exports.default.fetch(
      new Request(`${origin}/ws/room/ZZZZZZ`, {
        headers: { Upgrade: "websocket", Origin: origin },
      }),
    );
    expect(missing.status).toBe(401);
    const host = await create();
    const badOrigin = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: { Upgrade: "websocket", Origin: "https://evil.test" },
      }),
    );
    expect(badOrigin.status).toBe(403);
    const noAuth = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: { Upgrade: "websocket", Origin: origin },
      }),
    );
    expect(noAuth.status).toBe(401);
    const foreign = await create();
    const wrong = await exports.default.fetch(
      new Request(`${origin}/ws/room/${host.roomCode}`, {
        headers: {
          Upgrade: "websocket",
          Origin: origin,
          "Sec-WebSocket-Protocol": `polytour, seat.${foreign.token}`,
        },
      }),
    );
    expect(wrong.status).toBe(401);
  });

  it("uses eight seats, validates settings and only allows the host to start", async () => {
    const host = await create();
    const second = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const secondSocket = await connect(second);
    const welcome = await hostSocket.next("welcome");
    expect(welcome.lobby.seats).toHaveLength(8);
    expect(welcome.you.seat).toBe(0);
    await secondSocket.next("welcome");
    secondSocket.send({
      type: "lobby",
      id: "not-host",
      op: { type: "start", fillBots: true },
    });
    expect((await secondSocket.next("reject")).reason).toBe("host-only");
    hostSocket.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    const events = await hostSocket.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.players.length : 0,
    ).toBe(4);
    // A late arrival waits without a seat: for a bot's place or the next game.
    const lateJoin = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Late" }),
      }),
    );
    expect(lateJoin.status).toBe(200);
    expect((await lateJoin.json<RoomCredentials>()).seat).toBeNull();
  });

  it("lets the host add and remove bots, then start with only the filled seats", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    await hostSocket.next("lobby");
    const lobbyOp = async (
      id: string,
      op: Record<string, unknown>,
      socket = hostSocket,
    ) => {
      socket.send({ type: "lobby", id, op });
      for (;;) {
        const reply = socket.messages.find(
          (message) =>
            (message.type === "ack" || message.type === "reject") &&
            message.id === id,
        );
        if (reply) {
          socket.messages.splice(socket.messages.indexOf(reply), 1);
          return reply.type === "reject" ? reply.reason : "ack";
        }
        await new Promise((resolve) => setTimeout(resolve, 5));
      }
    };
    const seats = async () =>
      (await hostSocket.next("lobby")).lobby.seats.map((seat) => [
        seat.name,
        seat.control,
      ]);
    // Alone at the table, the host cannot start without filling seats.
    expect(await lobbyOp("alone", { type: "start", fillBots: false })).toBe(
      "players-required",
    );
    // Any open place takes a bot, and nobody moves to fill the others.
    expect(await lobbyOp("last-bot", { type: "add-bot", seat: 7 })).toBe("ack");
    expect(await seats()).toEqual([
      ["Alex", "human"],
      ...openPlaces(6),
      [botName, "bot"],
    ]);
    expect(await lobbyOp("drop-last", { type: "remove-bot", seat: 7 })).toBe(
      "ack",
    );
    expect(await seats()).toEqual([["Alex", "human"], ...openPlaces(7)]);
    expect(await lobbyOp("bot-1", { type: "add-bot", seat: 1 })).toBe("ack");
    expect(await seats()).toEqual([
      ["Alex", "human"],
      [botName, "bot"],
      ...openPlaces(6),
    ]);
    expect(await lobbyOp("again", { type: "add-bot", seat: 1 })).toBe(
      "seat-taken",
    );
    expect(await lobbyOp("host-seat", { type: "add-bot", seat: 0 })).toBe(
      "seat-taken",
    );
    expect(await lobbyOp("human", { type: "remove-bot", seat: 0 })).toBe(
      "not-a-bot",
    );
    expect(await lobbyOp("empty", { type: "remove-bot", seat: 2 })).toBe(
      "not-a-bot",
    );
    expect(await lobbyOp("bot-2", { type: "add-bot", seat: 2 })).toBe("ack");
    await hostSocket.next("lobby");
    expect(await lobbyOp("bot-3", { type: "add-bot", seat: 3 })).toBe("ack");
    const kept = (await hostSocket.next("lobby")).lobby.seats[3].name;
    expect(await lobbyOp("drop-2", { type: "remove-bot", seat: 2 })).toBe(
      "ack",
    );
    expect(await seats()).toEqual([
      ["Alex", "human"],
      [botName, "bot"],
      ...openPlaces(1),
      [kept, "bot"],
      ...openPlaces(4),
    ]);
    expect(await lobbyOp("drop-1", { type: "remove-bot", seat: 1 })).toBe(
      "ack",
    );
    expect(await seats()).toEqual([
      ["Alex", "human"],
      ...openPlaces(2),
      [kept, "bot"],
      ...openPlaces(4),
    ]);
    // A friend takes the first open place; only the host manages bots.
    const friend = await join(host.roomCode, "Bo");
    expect(friend.seat).toBe(1);
    await hostSocket.next("lobby");
    const friendSocket = await connect(friend);
    await friendSocket.next("welcome");
    expect(
      await lobbyOp("guest", { type: "add-bot", seat: 2 }, friendSocket),
    ).toBe("host-only");
    // The bot already has a corner of the board, so nobody moves for the gap.
    expect(await lobbyOp("start", { type: "start", fillBots: false })).toBe(
      "ack",
    );
    const events = await hostSocket.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(
      created.state.players.map((player) => [
        player.seat,
        player.name,
        player.control,
      ]),
    ).toEqual([
      [0, "Alex", "human"],
      [1, "Bo", "human"],
      [3, kept, "bot"],
    ]);
    expect([...created.state.turnOrder].sort()).toEqual([0, 1, 3]);
    let started = (await hostSocket.next("lobby")).lobby;
    while (started.status === "lobby")
      started = (await hostSocket.next("lobby")).lobby;
    expect(started.status).toBe("playing");
    expect(started.seats[2].control).toBeNull();
    expect(await lobbyOp("late-bot", { type: "add-bot", seat: 2 })).toBe(
      "game-already-started",
    );
    const lateJoin = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Late" }),
      }),
    );
    expect(lateJoin.status).toBe(200);
    expect((await lateJoin.json<RoomCredentials>()).seat).toBeNull();
    expect((await lobbyOf(host.roomCode)).waiting).toEqual([
      {
        id: expect.any(String),
        name: "Late",
        approved: true,
        online: false,
        wants: null,
      },
    ]);
  });

  it("starts a one-human room against a single bot and advances its first turn", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    hostSocket.send({
      type: "lobby",
      id: "bot",
      op: { type: "add-bot", seat: 1 },
    });
    await hostSocket.next("ack");
    hostSocket.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: false },
    });
    const events = await hostSocket.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.players.map((player) => player.seat)).toEqual([0, 1]);
    const seat = created.state.activeSeat;
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const state = JSON.parse(row.json) as GameState;
      if (!state.pending) throw new Error("Pending decision expected");
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...state,
          pending: { ...state.pending, deadline: Date.now() - 1 },
        }),
      );
      expect(
        durableState.storage.sql
          .exec<{ kind: string }>(
            "SELECT kind FROM timers WHERE kind IN ('decision','bot')",
          )
          .toArray()
          .map((timer) => timer.kind),
      ).toEqual([seat === 1 ? "bot" : "decision"]);
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind IN ('decision','bot')",
        Date.now() - 1,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const rolled = await hostSocket.next("events");
    expect(
      rolled.events.some(
        (event) => event.type === "DiceRolled" && event.seat === seat,
      ),
    ).toBe(true);
  });

  it("rejects wrong-seat, malformed and stale intents without changing money or sequence", async () => {
    const { inboxes, state, seq } = await startFour();
    const wrongSeat = ((state.activeSeat + 1) % 4) as Seat;
    inboxes[wrongSeat].send({
      type: "intent",
      id: "wrong",
      atSeq: seq,
      action: { type: "Roll" },
    });
    expect((await inboxes[wrongSeat].next("reject")).reason).toBe(
      "not-your-turn",
    );
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "stale",
      atSeq: seq - 1,
      action: { type: "Roll" },
    });
    expect((await inboxes[state.activeSeat].next("reject")).reason).toBe(
      "stale",
    );
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "forged",
      atSeq: seq,
      action: { type: "Roll", dice: [6, 6] },
    });
    expect((await inboxes[state.activeSeat].next("reject")).reason).toBe(
      "malformed",
    );
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "too-hard",
      atSeq: seq,
      action: { type: "Roll", power: 101 },
    });
    expect((await inboxes[state.activeSeat].next("reject")).reason).toBe(
      "malformed",
    );
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    const events = await inboxes[state.activeSeat].next("events");
    expect(events.fromSeq).toBe(seq + 1);
    const rolled = events.events.find((event) => event.type === "DiceRolled");
    expect(
      rolled?.type === "DiceRolled"
        ? rolled.dice.every((die) => die >= 1 && die <= 6)
        : false,
    ).toBe(true);
    expect(events.proofs?.[0].proof.mode).toBe("secure");
    expect(JSON.stringify(events)).not.toMatch(/rngState|"deck"|token_hash/);
  });

  it("shows the whole table how hard the dice were thrown", async () => {
    const { inboxes, state, seq } = await startFour();
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "hard-roll",
      atSeq: seq,
      action: { type: "Roll", power: 87 },
    });
    for (const inbox of inboxes) {
      const { events } = await inbox.next("events");
      expect(events.find((event) => event.type === "DiceRolled")).toMatchObject(
        { seat: state.activeSeat, power: 87 },
      );
    }
  });

  it("uses fresh server entropy for a Chance draw from a previously saved seeded deck", async () => {
    const host = await create();
    const original = await connect(host);
    await original.next("welcome");
    original.send({
      type: "lobby",
      id: "start-chance-test",
      op: { type: "start", fillBots: true },
    });
    await original.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: host.seat,
          deck: CHANCE_CARDS,
          discard: [],
          players: saved.players.map((player) =>
            player.seat === host.seat
              ? { ...player, position: 24, travelPending: true }
              : player,
          ),
          pending: {
            kind: "travel",
            seat: host.seat,
            fee: 0,
            targets: [12],
            deadline: Date.now() + 60_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    expect(welcome.snapshot?.pending?.kind).toBe("travel");
    const entropy = vi.spyOn(crypto, "getRandomValues").mockImplementation(((
      values: Uint32Array,
    ) => {
      expect(values).toBeInstanceOf(Uint32Array);
      values.fill(5);
      return values;
    }) as typeof crypto.getRandomValues);
    try {
      resumed.send({
        type: "intent",
        id: "secure-chance",
        atSeq: welcome.seq,
        action: { type: "Travel", tile: 12 },
      });
      const drawn = await resumed.next("events");
      expect(drawn.events).toContainEqual({
        type: "CardDrawn",
        seat: host.seat,
        card: CHANCE_CARDS[5],
        kept: false,
      });
      expect(entropy).toHaveBeenCalledOnce();
      expect(JSON.stringify(drawn)).not.toMatch(
        /chanceEntropy|rngState|"deck"/,
      );
      const stored = await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
      );
      expect(stored).not.toContain("chanceEntropy");
      expect((JSON.parse(stored) as GameState).deck).not.toContain(
        CHANCE_CARDS[5],
      );
    } finally {
      entropy.mockRestore();
    }
  });

  it("broadcasts a Power Cut and persists it across eviction", async () => {
    const host = await create();
    const original = await connect(host);
    await original.next("welcome");
    original.send({
      type: "lobby",
      id: "start-power-cut",
      op: { type: "start", fillBots: true },
    });
    await original.next("events");
    const rival = ((host.seat + 1) % 4) as Seat;
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: host.seat,
          deck: ["Power Cut"],
          discard: [],
          properties: saved.properties.map((property) =>
            property.tile === 13
              ? { ...property, owner: rival, level: 1 }
              : property,
          ),
          players: saved.players.map((player) =>
            player.seat === host.seat
              ? { ...player, position: 24, travelPending: true }
              : player.seat === rival
                ? { ...player, properties: [13] }
                : player,
          ),
          pending: {
            kind: "travel",
            seat: host.seat,
            fee: 0,
            targets: [12],
            deadline: Date.now() + 60_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    resumed.send({
      type: "intent",
      id: "power-cut-draw",
      atSeq: welcome.seq,
      action: { type: "Travel", tile: 12 },
    });
    const drawn = await resumed.next("events");
    expect(drawn.events).toContainEqual(
      expect.objectContaining({
        type: "DecisionOpened",
        pending: expect.objectContaining({
          kind: "card-target",
          card: "Power Cut",
          targets: [13],
        }),
      }),
    );
    resumed.send({
      type: "intent",
      id: "power-cut-target",
      atSeq: drawn.toSeq,
      action: { type: "ChooseTarget", tile: 13 },
    });
    const cut = await resumed.next("events");
    expect(cut.events).toContainEqual({
      type: "PowerCut",
      seat: host.seat,
      tile: 13,
      untilLap: 1,
    });
    await evictDurableObject(stub);
    const persisted = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        JSON.parse(
          durableState.storage.sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState,
    );
    expect(
      persisted.properties.find((property) => property.tile === 13),
    ).toMatchObject({ owner: rival, powerCutUntilLap: 1 });
    expect(propertyRent(persisted, 13)).toBe(0);
  });

  it("recovers persisted state after eviction and always welcomes before replay", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    const rolled = await inboxes[state.activeSeat].next("events");
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    await evictDurableObject(stub);
    const reconnect = await connect(credentials[0], seq);
    const welcome = await reconnect.next("welcome");
    expect(welcome.snapshot).toBeNull();
    expect(welcome.seq).toBe(rolled.toSeq);
    const replay = await reconnect.next("events");
    expect(replay.events).toEqual(rolled.events);
    expect(replay.proofs).toEqual(rolled.proofs);
    expect(reconnect.received[0]?.type).toBe("welcome");
    const fresh = await connect(credentials[1]);
    const snapshot = await fresh.next("welcome");
    expect(snapshot.snapshot?.lastRoll).not.toBeNull();
    expect(JSON.stringify(snapshot)).not.toMatch(/rngState|"deck"|token_hash/);
  });

  it("replays from any sequence, whether rows hold a batch, one event or both", async () => {
    const { inboxes, credentials } = await startFour();
    const [inbox] = inboxes;
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const received = () =>
      inbox.received.filter((message) => message.type === "events");
    // The clock plays: every decision runs out until the dice rolled three times.
    while (received().flatMap(({ proofs }) => proofs ?? []).length < 3) {
      const count = received().length;
      now = Math.max(now + 1, (await readRoll(stub)).alarm ?? 0);
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      while (received().length === count) await inbox.next("events");
    }
    const batches = received();
    const events = batches.flatMap((batch) => batch.events);
    const proofs = batches.flatMap((batch) => batch.proofs ?? []);
    expect(events.length).toBeGreaterThan(batches.length * 2);
    const rows = () =>
      runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql.exec("SELECT seq FROM events").toArray()
            .length,
      );
    expect(await rows()).toBe(batches.length);

    for (const batched of [batches.length, 2, 0]) {
      // The previous build stored each event of its actions in a row of its own.
      const old = batches.slice(0, batches.length - batched);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        for (const batch of old) {
          sql.exec(
            "DELETE FROM events WHERE seq BETWEEN ? AND ?",
            batch.fromSeq,
            batch.toSeq,
          );
          batch.events.forEach((event, index) => {
            const seq = batch.fromSeq + index;
            const receipt = proofs.find((entry) => entry.seq === seq);
            sql.exec(
              "INSERT INTO events(seq,json,proof) VALUES(?,?,?)",
              seq,
              JSON.stringify(event),
              receipt ? JSON.stringify(receipt.proof) : null,
            );
          });
        }
      });
      expect(await rows()).toBe(
        batched + old.reduce((sum, batch) => sum + batch.events.length, 0),
      );
      await evictDurableObject(stub);
      for (let lastSeq = 0; lastSeq < events.length; lastSeq += 1) {
        // One replay every five seconds for each person.
        now += 5_000;
        inbox.messages.length = 0;
        inbox.send({ type: "sync", lastSeq });
        const welcome = await inbox.next("welcome");
        expect(welcome.snapshot).toBeNull();
        expect(welcome.randomness).toEqual({
          status: "resolved",
          proof: proofs[proofs.length - 1].proof,
        });
        expect(await inbox.next("events")).toEqual({
          type: "events",
          fromSeq: lastSeq + 1,
          toSeq: events.length,
          events: events.slice(lastSeq),
          proofs: proofs.filter((entry) => entry.seq > lastSeq),
        });
      }
    }
    for (const { seq } of proofs)
      expect(events[seq - 1].type).toBe("DiceRolled");
  }, 20_000);

  it("resumes every seat and its deadline after a deploy restarts a live match", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    const rolled = await Promise.all(
      inboxes.map((inbox) => inbox.next("events")),
    );
    const toSeq = rolled[0].toSeq;
    const played = rolled[0].events.reduce(applyEvent, state);
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    const readSchedule = () =>
      runInDurableObject(stub, async (_instance, durableState) => ({
        timers: durableState.storage.sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers ORDER BY kind",
          )
          .toArray(),
        alarm: await durableState.storage.getAlarm(),
      }));
    const before = await readSchedule();
    // Guard the comparison below against an empty table passing vacuously.
    expect(before.timers.map((timer) => timer.kind)).toContain("decision");

    // A deploy restarts every Durable Object and drops every socket at once.
    await evictDurableObject(stub);

    // Half resume from their last sequence and replay, half ask for a snapshot:
    // both recovery paths have to land on the same authoritative state.
    const resumed = await Promise.all(
      credentials.map((credential, seat) =>
        connect(credential, seat < 2 ? seq : null),
      ),
    );
    const welcomes = await Promise.all(
      resumed.map((inbox) => inbox.next("welcome")),
    );
    for (const [seat, welcome] of welcomes.entries()) {
      expect(resumed[seat].received[0]?.type).toBe("welcome");
      expect(welcome.you.seat).toBe(seat);
      expect(welcome.seq).toBe(toSeq);
      expect(welcome.lobby.status).toBe("playing");
      // A deploy reconnect is far shorter than the 60 s grace, so no seat
      // becomes a bot and nobody loses their turn to the restart.
      expect(
        welcome.lobby.seats.slice(0, 4).map((entry) => entry.control),
      ).toEqual(["human", "human", "human", "human"]);
    }
    for (const inbox of resumed.slice(0, 2)) {
      const replay = await inbox.next("events");
      expect(replay.events).toEqual(rolled[0].events);
      expect(replay.toSeq).toBe(toSeq);
    }
    for (const welcome of welcomes.slice(2))
      expect(welcome.snapshot).toEqual(played);
    expect(
      welcomes.slice(0, 2).every((welcome) => welcome.snapshot === null),
    ).toBe(true);
    // The restart lands on the same decision deadline and the same alarm, so a
    // deploy costs a reconnect and never a turn.
    expect(await readSchedule()).toEqual(before);
  });

  it("rejects a late human roll before a delayed decision alarm commits dice", async () => {
    const { credentials, inboxes, state, seq } = await startFour();
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      if (!saved.pending) throw new Error("Pending roll expected");
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          pending: { ...saved.pending, deadline: Date.now() - 1 },
        }),
      );
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='decision'",
        Date.now() - 1,
      );
    });
    inboxes[state.activeSeat].send({
      type: "intent",
      id: "too-late",
      atSeq: seq,
      action: { type: "Roll" },
    });
    expect((await inboxes[state.activeSeat].next("reject")).reason).toBe(
      "decision-expired",
    );
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT v FROM meta WHERE k='pendingDice'")
            .toArray().length,
      ),
    ).toBe(0);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const events = await inboxes[state.activeSeat].next("events");
    expect(events.events.some((event) => event.type === "DiceRolled")).toBe(
      true,
    );
    expect(events.proofs?.[0].proof.mode).toBe("secure");
  });

  it("isolates event logs and rejects a ninth human seat", async () => {
    const game = await create();
    for (let seat = 1; seat < 8; seat += 1)
      expect((await join(game.roomCode, `P${seat}`)).seat).toBe(seat);
    const other = await create();
    const ninth = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${game.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Nine" }),
      }),
    );
    expect(ninth.status).toBe(409);
    const otherSocket = await connect(other);
    const welcome = await otherSocket.next("welcome");
    expect(welcome.seq).toBe(0);
    expect(welcome.snapshot).toBeNull();
    expect(
      welcome.lobby.seats.filter((seat) => seat.control === "human"),
    ).toHaveLength(1);
  });

  it.each(["bot", "decision"] as const)(
    "uses a durable %s alarm to advance the correct seat",
    async (kind) => {
      const host = await create();
      const inbox = await connect(host);
      await inbox.next("welcome");
      inbox.send({
        type: "lobby",
        id: "start",
        op: { type: "start", fillBots: true },
      });
      await inbox.next("events");
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        const state = JSON.parse(row.json) as GameState;
        if (!state.pending) throw new Error("Pending decision expected");
        durableState.storage.sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...state,
            pending: { ...state.pending, deadline: Date.now() - 1 },
          }),
        );
        durableState.storage.sql.exec(
          "DELETE FROM timers WHERE kind IN ('decision','bot')",
        );
        durableState.storage.sql.exec(
          "INSERT INTO timers(kind,fire_at) VALUES(?,?)",
          kind,
          Date.now() - 1,
        );
      });
      expect(await runDurableObjectAlarm(stub)).toBe(true);
      const events = await inbox.next("events");
      expect(events.events.some((event) => event.type === "DiceRolled")).toBe(
        true,
      );
      const count = await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind IN ('decision','bot')")
            .toArray().length,
      );
      expect(count).toBe(1);
    },
  );

  it("ends a timed match while drand is pending and discards the unresolved commitment", async () => {
    const host = await create("drand");
    const inbox = await connect(host);
    await inbox.next("welcome");
    inbox.send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: true },
    });
    await inbox.next("events");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const state = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...state, matchDeadline: Date.now() - 1 }),
      );
      durableState.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('match-end',?)",
        Date.now() - 1,
      );
      durableState.storage.sql.exec(
        "INSERT OR REPLACE INTO meta(k,v) VALUES('pendingDice',?)",
        JSON.stringify({
          commitment: {
            mode: "drand",
            context: "test",
            availableAt: Date.now() + 60_000,
          },
          seat: state.activeSeat,
          action: { type: "Roll" },
          intentId: "pending",
          atSeq: 1,
        }),
      );
      durableState.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('randomness',?)",
        Date.now() + 60_000,
      );
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const events = await inbox.next("events");
    expect(
      events.events.some(
        (event) => event.type === "GameOver" && event.kind === "time-limit",
      ),
    ).toBe(true);
    expect(
      await runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec("SELECT v FROM meta WHERE k='pendingDice'")
            .toArray().length,
      ),
    ).toBe(0);
  });

  it("reserves the starter reveal before scheduling the first bot and ignores an early alarm", async () => {
    const host = await create();
    const inbox = await connect(host);
    await inbox.next("welcome");
    const entropy = vi
      .spyOn(crypto, "getRandomValues")
      .mockImplementationOnce(((array: Uint32Array) => {
        array.fill(0);
        return array;
      }) as typeof crypto.getRandomValues);
    try {
      inbox.send({
        type: "lobby",
        id: "start",
        op: { type: "start", fillBots: true },
      });
      const batch = await inbox.next("events");
      const created = batch.events.find(
        (event) => event.type === "GameCreated",
      );
      if (created?.type !== "GameCreated")
        throw new Error("GameCreated expected");
      const state = created.state;
      expect(state.startingTurnOrder).toEqual([3, 0, 1, 2]);
      expect(state.pending?.deadline).toBe(
        state.startedAt +
          DECISION_TIMING.startAnimation +
          decisionWindow(state.config, "roll"),
      );
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const timing = await runInDurableObject(
        stub,
        async (instance, durableState) => {
          const sql = durableState.storage.sql;
          const room = instance as unknown as { alarm(): Promise<void> };
          await room.alarm();
          return {
            seq: sql
              .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
              .toArray()[0].seq,
            timers: sql
              .exec<{ kind: string; fire_at: number }>(
                "SELECT kind,fire_at FROM timers WHERE kind IN ('bot','decision')",
              )
              .toArray(),
          };
        },
      );
      expect(timing.seq).toBe(batch.toSeq);
      expect(timing.timers).toEqual([
        {
          kind: "bot",
          fire_at:
            state.startedAt + DECISION_TIMING.startAnimation + BOT_TIMING.roll,
        },
      ]);
      expect(
        inbox.received.some(
          (message) =>
            message.type === "events" &&
            message.events.some((event) => event.type === "DiceRolled"),
        ),
      ).toBe(false);
    } finally {
      entropy.mockRestore();
    }
  });
  it("starts saved version-10 lobbies with their original shuffle and keeps that order after eviction", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE meta SET v='10' WHERE k='rulesVersion'",
      );
    });
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby.turnOrderRule).toBe("shuffled");
    const entropy = vi
      .spyOn(crypto, "getRandomValues")
      .mockImplementationOnce(((array: Uint32Array) => {
        array.fill(0);
        return array;
      }) as typeof crypto.getRandomValues);
    let original: PublicState;
    try {
      inbox.send({
        type: "lobby",
        id: "start",
        op: { type: "start", fillBots: true },
      });
      const batch = await inbox.next("events");
      const created = batch.events.find(
        (event) => event.type === "GameCreated",
      );
      if (created?.type !== "GameCreated")
        throw new Error("GameCreated expected");
      original = created.state;
      expect(original.startingTurnOrder).toEqual([3, 2, 0, 1]);
      expect(original.config.turnOrderRule).toBe("shuffled");
      expect(original.pending?.deadline).toBe(
        original.startedAt + decisionWindow(original.config, "roll"),
      );
    } finally {
      entropy.mockRestore();
    }
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const snapshot = (await resumed.next("welcome")).snapshot;
    expect(snapshot?.startingTurnOrder).toEqual(original.startingTurnOrder);
    expect(snapshot?.turnOrder).toEqual(original.turnOrder);
  });
  it("starts saved version-11 lobbies with the original random festivals and keeps them after eviction", async () => {
    const host = await create();
    await Promise.all(
      ["Bo", "Cam", "Dee"].map((name) => join(host.roomCode, name)),
    );
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE meta SET v='11' WHERE k='rulesVersion'",
      );
    });
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      festivalDistribution: "random",
      turnOrderRule: "clockwise",
    });
    const entropy = vi
      .spyOn(crypto, "getRandomValues")
      .mockImplementationOnce(((array: Uint32Array) => {
        array.fill(0);
        return array;
      }) as typeof crypto.getRandomValues);
    let original: PublicState;
    try {
      expect(
        await roomOp(inbox, "version-11-festivals-start", {
          type: "start",
          fillBots: false,
        }),
      ).toBe("ack");
      const batch = await eventsWith(inbox, "GameCreated");
      const created = batch.events.find(
        (event) => event.type === "GameCreated",
      );
      if (created?.type !== "GameCreated")
        throw new Error("GameCreated expected");
      original = created.state;
      expect(original.config.festivalDistribution).toBe("random");
      // The old seed-0 setup shuffles all cities before taking its prefix.
      expect(original.festivalTiles).toEqual([3, 21, 17]);
    } finally {
      entropy.mockRestore();
    }
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    expect(welcome.lobby.festivalDistribution).toBe("random");
    expect(welcome.snapshot?.config.festivalDistribution).toBe("random");
    expect(welcome.snapshot?.festivalTiles).toEqual(original.festivalTiles);
  });

  it("restores an unmarked version-11 active save without redistributing its festivals", async () => {
    const game = await startFour();
    const active = game.state.activeSeat;
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const saved = JSON.parse(
        sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0].json,
      ) as GameState;
      const {
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        startLandingBonus: _bonus,
        ...config
      } = beforeVersion15(saved.config);
      sql.exec("UPDATE meta SET v='11' WHERE k='rulesVersion'");
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config,
          festivalTiles: [1, 2, 3],
          players: saved.players.map((player) =>
            player.seat === active ? { ...player, position: 5 } : player,
          ),
          pending: {
            kind: "buy",
            seat: active,
            tile: 5,
            maxLevel: 2,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const inbox = await connect(game.credentials[active]);
    const welcome = await inbox.next("welcome");
    expect(welcome.lobby.festivalDistribution).toBe("random");
    if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
    expect(welcome.snapshot.config.festivalDistribution).toBeUndefined();
    expect(welcome.snapshot.festivalTiles).toEqual([1, 2, 3]);
    inbox.send({
      type: "intent",
      id: "unmarked-version-11-festivals",
      atSeq: welcome.seq,
      action: { type: "Decline" },
    });
    const events = await inbox.next("events");
    const next = events.events.reduce(applyEvent, welcome.snapshot);
    expect(next.festivalTiles).toEqual([1, 2, 3]);
    expect(next.config.festivalDistribution).toBeUndefined();
  });

  it.each([
    { version: 11, marker: "spread" },
    { version: 12, marker: "random" },
    { version: 12, marker: undefined },
  ])(
    "rejects version-$version saves with the incompatible festival marker $marker",
    async ({ version, marker }) => {
      const game = await startFour();
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const saved = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          JSON.stringify(version),
        );
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            config: {
              ...beforeVersion15(saved.config),
              festivalDistribution: marker,
            },
          }),
        );
      });
      try {
        const response = await exports.default.fetch(
          new Request(`${origin}/api/rooms/${game.credentials[0].roomCode}`),
        );
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({
          error: "incompatible-saved-match",
        });
      } finally {
        await runInDurableObject(stub, (_instance, durableState) => {
          const sql = durableState.storage.sql;
          const saved = JSON.parse(
            sql
              .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
              .toArray()[0].json,
          ) as GameState;
          sql.exec("UPDATE meta SET v='14' WHERE k='rulesVersion'");
          sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({
              ...saved,
              config: {
                ...beforeVersion15(saved.config),
                festivalDistribution: "spread",
              },
            }),
          );
        });
      }
    },
  );

  it.each(["spread", "random"])(
    "rejects the server-owned festival distribution %s in room settings",
    async (marker) => {
      const host = await create();
      const inbox = await connect(host);
      const welcome = await inbox.next("welcome");
      inbox.send({
        type: "lobby",
        id: "override-festival-distribution",
        op: {
          type: "settings",
          config: { ...welcome.lobby.config, festivalDistribution: marker },
        },
      });
      expect(await inbox.next("reject")).toMatchObject({
        id: "invalid",
        reason: "malformed",
      });
      const lobby = await lobbyOf(host.roomCode);
      expect(lobby.config).toEqual(welcome.lobby.config);
      expect(lobby.festivalDistribution).toBe("spread");
    },
  );
  it.each([13, 14])(
    "keeps version-%i forced-sale behavior after eviction",
    async (version) => {
      const { game, active, stub } = await startSale(version, [1, 2]);
      const inbox = await connect(game.credentials[active]);
      const welcome = await inbox.next("welcome");
      if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
      expect(welcome.snapshot.config.startLandingBonus).toBe(true);
      inbox.send({
        type: "intent",
        id: "settle-debt",
        atSeq: welcome.seq,
        action: { type: "Sell", tile: 1 },
      });
      const sold = await inbox.next("events");
      const settled = sold.events.reduce(applyEvent, welcome.snapshot);
      expect(settled.players[active].cash).toBeGreaterThanOrEqual(0);
      if (version === 13) {
        expect(settled.pending?.kind).not.toBe("sell");
      } else {
        expect(settled.pending).toMatchObject({ kind: "sell", targets: [2] });
        await closeInbox(inbox);
        await evictDurableObject(stub);
        const resumed = await connect(game.credentials[active]);
        const recovered = await resumed.next("welcome");
        expect(recovered.snapshot?.pending).toEqual(settled.pending);
        resumed.send({
          type: "intent",
          id: "finish-selling",
          atSeq: recovered.seq,
          action: { type: "Decline" },
        });
        const finished = await resumed.next("events");
        const next = finished.events.reduce(applyEvent, settled);
        expect(next.pending?.kind).not.toBe("sell");
        expect(next.players[active].properties).toEqual([2]);
      }
    },
  );
  it("sells a group of properties in one step, for everyone and after eviction", async () => {
    const { game, active, stub } = await startSale(14, [1, 2, 3]);
    const seller = await connect(game.credentials[active]);
    const other = await connect(game.credentials[(active + 1) % 4]);
    const welcome = await seller.next("welcome");
    await other.next("welcome");
    if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
    const refund = propertyRefund(welcome.snapshot, 3);
    const intent = {
      type: "intent",
      id: "sell-group",
      action: { type: "SellMany", tiles: [3, 1] },
    };
    seller.send({ ...intent, atSeq: welcome.seq });
    expect(await seller.next("ack")).toMatchObject({ id: "sell-group" });
    const sold = await seller.next("events");
    expect(sold.events).toMatchObject([
      { type: "DecisionClosed" },
      { type: "SaleConfirmed", seat: active, tiles: [3, 1] },
      { type: "PropertySold", seat: active, tile: 3, amount: refund },
      { type: "PropertySold", seat: active, tile: 1 },
      { type: "DecisionOpened", pending: { kind: "sell", targets: [2] } },
    ]);
    expect((await other.next("events")).events).toEqual(sold.events);
    const settled = sold.events.reduce(applyEvent, welcome.snapshot);
    await Promise.all([closeInbox(seller), closeInbox(other)]);
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[active]);
    const recovered = await resumed.next("welcome");
    expect(recovered.snapshot).toEqual(settled);
    // The same command again, as after a lost answer, sells nothing more.
    resumed.send({ ...intent, atSeq: recovered.seq });
    expect(await resumed.next("reject")).toMatchObject({
      id: "sell-group",
      reason: "duplicate",
    });
    // Neither does a group holding a property that is already gone.
    resumed.send({ ...intent, id: "sell-gone", atSeq: recovered.seq });
    expect(await resumed.next("reject")).toMatchObject({
      id: "sell-gone",
      reason: "illegal-action",
    });
    expect(resumed.received.some(({ type }) => type === "events")).toBe(false);
  });
  it("refuses a group in a room whose sale closes with the debt", async () => {
    const { game, active } = await startSale(13, [1, 2, 3]);
    const inbox = await connect(game.credentials[active]);
    const welcome = await inbox.next("welcome");
    if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
    inbox.send({
      type: "intent",
      id: "sell-group",
      atSeq: welcome.seq,
      action: { type: "SellMany", tiles: [1, 2] },
    });
    expect(await inbox.next("reject")).toMatchObject({
      id: "sell-group",
      reason: "illegal-action",
    });
    inbox.send({
      type: "intent",
      id: "sell-one",
      atSeq: welcome.seq,
      action: { type: "Sell", tile: 1 },
    });
    const sold = await inbox.next("events");
    const settled = sold.events.reduce(applyEvent, welcome.snapshot);
    expect(settled.players[active].properties).toEqual([2, 3]);
    expect(settled.pending?.kind).not.toBe("sell");
  });

  it("freezes new rooms on rules version 17 with eight places, open-ended sales, both Start rewards, the one-lap Power Cut, the three-lap Shield and the current economy", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    expect(game.state.config.hotelPurchaseRule).toBe("staged-hotels");
    expect(game.state.config.economyRule).toBe("reference");
    expect(game.state.config.boardRule).toBe("country");
    expect(game.state.config.sellBackPercent).toBe(100);
    expect(game.state.config.worldTourRule).toBe("free-and-own");
    expect(game.state.config.fourResortRent).toBe(true);
    expect(game.state.config.buildAfterBuyout).toBe(true);
    expect(game.state.config.chanceRule).toBe("reworked");
    expect(game.state.config.turnOrderRule).toBe("clockwise");
    expect(game.state.config.resortFestivals).toBe(false);
    expect(game.state.config.festivalDistribution).toBe("spread");
    expect(game.state.config.escapeCard).toBe(true);
    expect(game.state.config.sellBeyondDebt).toBe(true);
    expect(game.state.config.debtLimitedToAssets).toBe(true);
    expect(game.state.config.startLandingBonus).toBe(true);
    expect(game.state.config.startExtraRoll).toBe(true);
    expect(game.state.config.powerCutLaps).toBe(1);
    expect(game.state.config.shieldRule).toBe("laps");
    expect(game.state.config.unusableCardPay).toBe(true);
    expect(game.state.config.hotelsAllowed).toBe(true);
    const cities = getBoard(game.state.config)
      .filter(isCityTile)
      .map((tile) => tile.index);
    expect(game.state.festivalTiles).toHaveLength(3);
    expect(
      game.state.festivalTiles.every((tile) => cities.includes(tile)),
    ).toBe(true);
    expect(game.state.properties.map((property) => property.tile)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 13, 14, 15, 17, 18, 19, 21, 22, 23, 25,
      26, 27, 29, 31,
    ]);
    const rules = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ v: string }>("SELECT v FROM meta WHERE k='rulesVersion'")
          .toArray()[0]?.v,
    );
    expect(rules).toBe("17");
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[0]);
    const welcome = await resumed.next("welcome");
    expect(welcome.lobby.seats).toHaveLength(8);
    expect(welcome.lobby.resortFestivals).toBe(false);
    expect(welcome.lobby.festivalDistribution).toBe("spread");
    expect(welcome.snapshot?.config.festivalDistribution).toBe("spread");
    expect(welcome.snapshot?.config.resortFestivals).toBe(false);
    expect(welcome.lobby.escapeCard).toBe(true);
    expect(welcome.lobby.sellBeyondDebt).toBe(true);
    expect(welcome.lobby.debtLimitedToAssets).toBe(true);
    expect(welcome.snapshot?.config.debtLimitedToAssets).toBe(true);
    expect(welcome.snapshot?.config.escapeCard).toBe(true);
    expect(welcome.snapshot?.config.sellBeyondDebt).toBe(true);
    expect(welcome.snapshot?.config.startLandingBonus).toBe(true);
    expect(welcome.lobby.startExtraRoll).toBe(true);
    expect(welcome.lobby.powerCutLaps).toBe(1);
    expect(welcome.lobby.shieldRule).toBe("laps");
    expect(welcome.lobby.unusableCardPay).toBe(true);
    expect(welcome.snapshot?.config.shieldRule).toBe("laps");
    expect(welcome.snapshot?.config.unusableCardPay).toBe(true);
    expect(welcome.snapshot?.config.startExtraRoll).toBe(true);
    expect(welcome.snapshot?.config.powerCutLaps).toBe(1);
    expect(welcome.snapshot?.festivalTiles).toEqual(game.state.festivalTiles);
    expect(welcome.snapshot?.startingTurnOrder).toEqual(
      game.state.startingTurnOrder,
    );
  });

  it.each([
    // A version-5 save predates the marker: own properties only when none is free.
    { version: "5", marker: false, ownReachable: false },
    { version: "6", marker: true, ownReachable: true },
    { version: "7", marker: true, ownReachable: true },
    { version: "8", marker: true, ownReachable: true },
    { version: "9", marker: true, ownReachable: true },
    { version: "10", marker: true, ownReachable: true },
    { version: "11", marker: true, ownReachable: true },
    { version: "12", marker: true, ownReachable: true },
    { version: "13", marker: true, ownReachable: true },
    { version: "14", marker: true, ownReachable: true },
  ])(
    "opens a version-$version World Tour with the room's frozen destinations",
    async ({ version, marker, ownReachable }) => {
      const game = await startFour();
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      const order = game.state.startingTurnOrder;
      const active = game.state.activeSeat;
      const traveller = order[(order.indexOf(active) + 1) % order.length];
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        const saved = JSON.parse(row.json) as GameState;
        const { sellBeyondDebt: _extraSales, ...v13 } = beforeVersion15(
          saved.config,
        );
        const { startLandingBonus: _bonus, ...v12 } = v13;
        const { festivalDistribution: _distribution, ...v11 } = v12;
        const { chanceRule: _chance, ...v9 } = v11;
        const { escapeCard: _escape, ...v8 } = v9;
        const {
          resortFestivals: _festival,
          worldTourRule: _tour,
          fourResortRent: _four,
          buildAfterBuyout: _build,
          ...bare
        } = v8;
        // Versions before 15 predate the extra-roll and Power Cut markers;
        // versions before 13 predate the Start landing marker; before 12 the
        // festival-distribution marker; before 10 the
        // Chance marker; before 9 the Escape card; before 8 the resort and
        // buyout markers; before 7 the festival marker, and before 6 the World
        // Tour marker.
        const config =
          version === "14"
            ? beforeVersion15(saved.config)
            : version === "13"
              ? v13
              : version === "12"
                ? v12
                : version === "11" || version === "10"
                  ? v11
                  : version === "9"
                    ? v9
                    : version === "8"
                      ? v8
                      : version === "7"
                        ? {
                            ...bare,
                            resortFestivals: saved.config.resortFestivals,
                            worldTourRule: saved.config.worldTourRule,
                          }
                        : marker
                          ? {
                              ...bare,
                              worldTourRule: saved.config.worldTourRule,
                            }
                          : bare;
        durableState.storage.sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          version,
        );
        // The active player passes on tile 3; the next player waits on World
        // Tour and owns tile 2.
        durableState.storage.sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            config,
            properties: saved.properties.map((property) =>
              property.tile === 2
                ? { ...property, owner: traveller }
                : property,
            ),
            players: saved.players.map((player) =>
              player.seat === active
                ? { ...player, position: 3 }
                : player.seat === traveller
                  ? {
                      ...player,
                      position: 24,
                      travelPending: true,
                      properties: [2],
                    }
                  : player,
            ),
            pending: {
              kind: "buy",
              seat: active,
              tile: 3,
              maxLevel: 2,
              deadline: Date.now() + 30_000,
            },
            resolutionQueue: [{ kind: "finish" }],
          }),
        );
      });
      await evictDurableObject(stub);
      const resumed = await connect(game.credentials[active]);
      const welcome = await resumed.next("welcome");
      expect(welcome.lobby.worldTourRule).toBe(
        marker ? "free-and-own" : "free-first",
      );
      expect(welcome.lobby.sellBeyondDebt).toBe(version === "14");
      expect(welcome.snapshot?.config.sellBeyondDebt).toBe(
        version === "14" ? true : undefined,
      );
      expect(welcome.lobby.startExtraRoll).toBe(false);
      expect(welcome.lobby.powerCutLaps).toBe(3);
      expect(welcome.snapshot?.config).not.toHaveProperty("startExtraRoll");
      expect(welcome.snapshot?.config).not.toHaveProperty("powerCutLaps");
      expect(welcome.lobby.startLandingBonus).toBe(Number(version) >= 13);
      expect(welcome.snapshot?.config.startLandingBonus).toBe(
        Number(version) >= 13 ? true : undefined,
      );
      resumed.send({
        type: "intent",
        id: `world-tour-v${version}`,
        atSeq: welcome.seq,
        action: { type: "Decline" },
      });
      const events = await resumed.next("events");
      const opened = events.events.find(
        (event) =>
          event.type === "DecisionOpened" && event.pending.kind === "travel",
      );
      if (opened?.type !== "DecisionOpened" || opened.pending.kind !== "travel")
        throw new Error("Expected the traveller's World Tour decision");
      expect(opened.pending.seat).toBe(traveller);
      expect(opened.pending.targets).toContain(3);
      expect(opened.pending.targets.includes(2)).toBe(ownReachable);
    },
  );

  it.each([
    { version: 14, laps: 3, again: false },
    { version: 15, laps: 1, again: true },
  ])(
    "plays a version-$version match with its own Power Cut length and Start landing",
    async ({ version, laps, again }) => {
      const game = await startFour();
      const active = game.state.activeSeat;
      const rival = ((active + 1) % 4) as Seat;
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      /** Puts the active player on World Tour, one flight from the target. */
      const fly = (target: number) =>
        runInDurableObject(stub, (_instance, durableState) => {
          const sql = durableState.storage.sql;
          const saved = JSON.parse(
            sql
              .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
              .toArray()[0].json,
          ) as GameState;
          sql.exec(
            "UPDATE meta SET v=? WHERE k='rulesVersion'",
            String(version),
          );
          sql.exec(
            "UPDATE state SET json=? WHERE id=1",
            JSON.stringify({
              ...saved,
              config:
                version === 14
                  ? beforeVersion15(saved.config)
                  : beforeVersion16(saved.config),
              activeSeat: active,
              deck: ["Power Cut"],
              discard: [],
              properties: saved.properties.map((property) =>
                property.tile === 13
                  ? { tile: 13, owner: rival, level: 1 }
                  : property,
              ),
              players: saved.players.map((player) =>
                player.seat === active
                  ? { ...player, position: 24, travelPending: true }
                  : player.seat === rival
                    ? { ...player, properties: [13] }
                    : player,
              ),
              pending: {
                kind: "travel",
                seat: active,
                fee: 0,
                targets: [target],
                deadline: Date.now() + 60_000,
              },
              resolutionQueue: [],
            }),
          );
        });
      const travel = async (target: number) => {
        await fly(target);
        await evictDurableObject(stub);
        const inbox = await connect(game.credentials[active]);
        const welcome = await inbox.next("welcome");
        if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
        inbox.send({
          type: "intent",
          id: `fly-${target}`,
          atSeq: welcome.seq,
          action: { type: "Travel", tile: target },
        });
        const batch = await inbox.next("events");
        return {
          inbox,
          batch,
          state: batch.events.reduce(applyEvent, welcome.snapshot),
        };
      };
      const start = await travel(0);
      expect(start.state.players[active].position).toBe(0);
      expect(start.state.activeSeat === active).toBe(again);
      expect(start.state.pending).toMatchObject(
        again
          ? { kind: "roll", seat: active, again: "start" }
          : { kind: "roll" },
      );
      if (!again) expect(start.state.pending).not.toHaveProperty("again");
      await closeInbox(start.inbox);
      const card = await travel(12);
      expect(card.state.pending).toMatchObject({
        kind: "card-target",
        card: "Power Cut",
        targets: [13],
      });
      card.inbox.send({
        type: "intent",
        id: "cut",
        atSeq: card.batch.toSeq,
        action: { type: "ChooseTarget", tile: 13 },
      });
      expect((await card.inbox.next("events")).events).toContainEqual({
        type: "PowerCut",
        seat: active,
        tile: 13,
        untilLap: laps,
      });
    },
  );

  it("starts a preexisting version-14 lobby on its three-lap Power Cut, without a roll on Start", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      sql.exec("UPDATE meta SET v='14' WHERE k='rulesVersion'");
      // The previous build saved its room settings without the Hotel option.
      const room = JSON.parse(
        sql
          .exec<{ v: string }>("SELECT v FROM meta WHERE k='room'")
          .toArray()[0].v,
      ) as { config: { hotelsAllowed?: boolean } };
      delete room.config.hotelsAllowed;
      sql.exec("UPDATE meta SET v=? WHERE k='room'", JSON.stringify(room));
    });
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      startExtraRoll: false,
      powerCutLaps: 3,
      shieldRule: "one-attack",
      unusableCardPay: false,
    });
    expect(
      await roomOp(inbox, "version-14-start", {
        type: "start",
        fillBots: true,
      }),
    ).toBe("ack");
    const created = (await eventsWith(inbox, "GameCreated")).events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.config).toMatchObject({
      startExtraRoll: false,
      powerCutLaps: 3,
      shieldRule: "one-attack",
      unusableCardPay: false,
    });
    // Hotels stay possible there.
    expect(created.state.config).not.toHaveProperty("hotelsAllowed");
    await evictDurableObject(stub);
    expect(
      (await (await connect(host)).next("welcome")).snapshot,
    ).not.toBeNull();
  });

  it("starts a match without Hotels when the leader turned them off", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const inbox = await connect(host);
    const { lobby } = await inbox.next("welcome");
    expect(lobby.config.hotelsAllowed).toBe(true);
    expect(
      await roomOp(inbox, "no-hotels", {
        type: "settings",
        config: { ...lobby.config, hotelsAllowed: false, hotelsDirectly: true },
      }),
    ).toBe("ack");
    expect(
      await roomOp(inbox, "no-hotels-start", {
        type: "start",
        fillBots: true,
      }),
    ).toBe("ack");
    await eventsWith(inbox, "GameCreated");
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const saved = JSON.parse(
        sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0].json,
      ) as GameState;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: host.seat,
          players: saved.players.map((player) =>
            player.seat === host.seat
              ? { ...player, position: 24, laps: 1, travelPending: true }
              : player,
          ),
          pending: {
            kind: "travel",
            seat: host.seat,
            fee: 0,
            targets: [26],
            deadline: Date.now() + 60_000,
          },
          resolutionQueue: [],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    expect(welcome.lobby.config.hotelsAllowed).toBe(false);
    expect(welcome.snapshot?.config.hotelsAllowed).toBe(false);
    resumed.send({
      type: "intent",
      id: "fly-to-city",
      atSeq: welcome.seq,
      action: { type: "Travel", tile: 26 },
    });
    const landed = await resumed.next("events");
    expect(landed.events).toContainEqual(
      expect.objectContaining({
        type: "DecisionOpened",
        pending: expect.objectContaining({
          kind: "buy",
          tile: 26,
          maxLevel: 3,
        }),
      }),
    );
    resumed.send({
      type: "intent",
      id: "buy-hotel",
      atSeq: landed.toSeq,
      action: { type: "Buy", level: 4 },
    });
    expect(await resumed.next("reject")).toMatchObject({
      id: "buy-hotel",
      reason: "illegal-action",
    });
  });

  it("keeps an unmarked version-8 saved deck without the Escape card after eviction", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='8' WHERE k='rulesVersion'",
      ),
    );
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby.escapeCard).toBe(false);
    expect(
      await roomOp(inbox, "legacy-deck-start", {
        type: "start",
        fillBots: true,
      }),
    ).toBe("ack");
    await inbox.next("events");
    const deck = await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const {
        escapeCard: _escape,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...config
      } = beforeVersion15(saved.config);
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({ ...saved, config }),
      );
      return saved.deck;
    });
    expect(deck).toHaveLength(16);
    expect(deck).not.toContain("Escape");
    await closeInbox(inbox);
    await evictDurableObject(stub);
    const resumed = await connect(host);
    const welcome = await resumed.next("welcome");
    expect(welcome.lobby.escapeCard).toBe(false);
    expect(welcome.snapshot?.config.escapeCard).toBeUndefined();
    expect(welcome.snapshot?.config.chanceRule).toBeUndefined();
    expect(
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return (JSON.parse(row.json) as GameState).deck;
      }),
    ).toEqual(deck);
  });

  it("restores a held Escape card and broadcasts its authenticated use without charging island release", async () => {
    const game = await startFour();
    const active = game.state.activeSeat;
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          deck: saved.deck.filter((card) => card !== "Escape"),
          players: saved.players.map((player) =>
            player.seat === active
              ? {
                  ...player,
                  position: 8,
                  onIsland: true,
                  islandTurns: 1,
                  heldCards: ["Escape"],
                }
              : player,
          ),
          pending: {
            kind: "island",
            seat: active,
            fee: 200_000,
            deadline: Date.now() + 30_000,
          },
        }),
      );
    });
    await closeInbox(game.inboxes[active]);
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[active]);
    const welcome = await resumed.next("welcome");
    if (!welcome.snapshot) throw new Error("Saved island decision expected");
    expect(
      welcome.snapshot?.players.find((player) => player.seat === active),
    ).toMatchObject({
      onIsland: true,
      heldCards: ["Escape"],
    });
    resumed.send({
      type: "intent",
      id: "use-escape-card",
      atSeq: welcome.seq,
      action: { type: "UseEscapeCard" },
    });
    expect(await answer(resumed, "use-escape-card")).toBe("ack");
    const events = await resumed.next("events");
    expect(events.events).toContainEqual({
      type: "CardUsed",
      seat: active,
      card: "Escape",
    });
    expect(events.events).toContainEqual({
      type: "LeftIsland",
      seat: active,
      method: "card",
    });
    const observer = game.inboxes[(active + 1) % game.inboxes.length];
    expect((await observer.next("events")).events).toEqual(events.events);
    const next = events.events.reduce(applyEvent, welcome.snapshot);
    expect(next.players.find((player) => player.seat === active)).toMatchObject(
      {
        onIsland: false,
        heldCards: [],
        cash: game.state.players.find((player) => player.seat === active)?.cash,
      },
    );
    expect(next.pending).toMatchObject({ kind: "roll", seat: active });
    expect(
      await runInDurableObject(stub, (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return (JSON.parse(row.json) as GameState).discard;
      }),
    ).toContain("Escape");
  });

  it("rejects client-supplied internal rule markers at room creation", async () => {
    for (const config of [
      { hotelPurchaseRule: "staged-hotels" },
      { hotelPurchaseRule: "legacy-lap" },
      { economyRule: "reference" },
      { economyRule: "prototype" },
      { boardRule: "country" },
      { boardRule: "legacy" },
      { sellBackPercent: 50 },
      { sellBackPercent: 100 },
      { worldTourRule: "free-and-own" },
      { worldTourRule: "free-first" },
      { fourResortRent: true },
      { fourResortRent: false },
      { buildAfterBuyout: true },
      { buildAfterBuyout: false },
      { resortFestivals: true },
      { resortFestivals: false },
      { escapeCard: true },
      { escapeCard: false },
      { chanceRule: "reworked" },
      { chanceRule: "original" },
      { festivalDistribution: "spread" },
      { festivalDistribution: "random" },
      { shieldRule: "laps" },
      { unusableCardPay: true },
    ]) {
      const response = await exports.default.fetch(
        new Request(`${origin}/api/rooms`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Origin: origin },
          body: JSON.stringify({ name: "Alex", config }),
        }),
      );
      expect(response.status).toBe(400);
    }
  });

  it("loads an existing version-3 active save without a marker on the prototype economy", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const {
        economyRule: _marker,
        boardRule: _board,
        sellBackPercent: _sale,
        worldTourRule: _tour,
        fourResortRent: _four,
        buildAfterBuyout: _build,
        escapeCard: _escape,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...oldConfig
      } = beforeVersion15(saved.config);
      durableState.storage.sql.exec(
        "UPDATE meta SET v='3' WHERE k='rulesVersion'",
      );
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config: oldConfig,
          properties: getBoard("legacy")
            .filter((tile) => isCityTile(tile) || isResortTile(tile))
            .map((tile) => ({ tile: tile.index, owner: null, level: 0 })),
          players: saved.players.map((player) =>
            player.seat === saved.activeSeat
              ? { ...player, position: 4 }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: saved.activeSeat,
            tile: 4,
            maxLevel: 3,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[game.state.activeSeat]);
    const welcome = await resumed.next("welcome");
    expect(welcome.snapshot?.config).not.toHaveProperty("economyRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("boardRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("sellBackPercent");
    expect(
      welcome.snapshot?.properties.map((property) => property.tile),
    ).toEqual([
      1, 2, 4, 5, 6, 7, 9, 10, 11, 12, 13, 15, 17, 18, 20, 21, 22, 23, 25, 26,
      27, 28, 30, 31,
    ]);
    expect(welcome.lobby).toMatchObject({
      boardRule: "legacy",
      economyRule: "prototype",
      sellBackPercent: 50,
    });
    resumed.send({
      type: "intent",
      id: "prototype-land-purchase",
      atSeq: welcome.seq,
      action: { type: "Buy", level: 0 },
    });
    const events = await resumed.next("events");
    // Prototype land on tile 4 costs 90 k; the reference grid charges 80 k.
    expect(events.events).toContainEqual(
      expect.objectContaining({
        type: "PropertyBought",
        tile: 4,
        level: 0,
        amount: 90_000,
      }),
    );
  });

  it.each([5, 6])(
    "starts preexisting version-%s lobbies with their original rules",
    async (version) => {
      const host = await create();
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          JSON.stringify(version),
        ),
      );
      await evictDurableObject(stub);
      const inbox = await connect(host);
      expect((await inbox.next("welcome")).lobby).toMatchObject({
        boardRule: "country",
        economyRule: "reference",
        worldTourRule: version >= 6 ? "free-and-own" : "free-first",
        resortFestivals: true,
      });
      inbox.send({
        type: "lobby",
        id: `version-${version}-lobby-start`,
        op: { type: "start", fillBots: true },
      });
      const events = await inbox.next("events");
      const created = events.events.find(
        (event) => event.type === "GameCreated",
      );
      expect(
        created?.type === "GameCreated" ? created.state.config : null,
      ).toMatchObject({
        boardRule: "country",
        economyRule: "reference",
        worldTourRule: version >= 6 ? "free-and-own" : "free-first",
        resortFestivals: true,
      });
    },
  );

  it("keeps a saved version-6 beach festival and its rent after wake-up and an intent", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    const active = game.state.activeSeat;
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      const {
        resortFestivals: _marker,
        fourResortRent: _four,
        buildAfterBuyout: _build,
        escapeCard: _escape,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...oldConfig
      } = beforeVersion15(saved.config);
      durableState.storage.sql.exec(
        "UPDATE meta SET v='6' WHERE k='rulesVersion'",
      );
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config: oldConfig,
          festivalTiles: [4],
          properties: saved.properties.map((property) =>
            property.tile === 4 ? { ...property, owner: active } : property,
          ),
          players: saved.players.map((player) =>
            player.seat === active
              ? { ...player, position: 1, properties: [4] }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: active,
            tile: 1,
            maxLevel: 2,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const inbox = await connect(game.credentials[active]);
    const welcome = await inbox.next("welcome");
    expect(welcome.lobby.resortFestivals).toBe(true);
    if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
    expect(welcome.snapshot.config.resortFestivals).toBeUndefined();
    expect(welcome.snapshot.festivalTiles).toEqual([4]);
    expect(propertyRent(welcome.snapshot, 4)).toBe(50_000);
    inbox.send({
      type: "intent",
      id: "keep-v6-festival",
      atSeq: welcome.seq,
      action: { type: "Decline" },
    });
    const events = await inbox.next("events");
    const next = events.events.reduce(applyEvent, welcome.snapshot);
    expect(next.festivalTiles).toEqual([4]);
    expect(propertyRent(next, 4)).toBe(50_000);
  });

  it("starts preexisting version-9 lobbies with the Escape card but the original deck", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='9' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      escapeCard: true,
      chanceRule: "original",
    });
    expect(
      await roomOp(inbox, "version-9-lobby-start", {
        type: "start",
        fillBots: true,
      }),
    ).toBe("ack");
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({ escapeCard: true, chanceRule: "original" });
    const deck = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        (
          JSON.parse(
            durableState.storage.sql
              .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
              .toArray()[0].json,
          ) as GameState
        ).deck,
    );
    expect(deck).toHaveLength(17);
    expect(deck).toContain("Escape");
    expect(deck).not.toContain("Power Cut");
  });

  it("starts preexisting version-7 lobbies without the version-8 and version-9 rules", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='7' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      worldTourRule: "free-and-own",
      resortFestivals: false,
      fourResortRent: false,
      buildAfterBuyout: false,
      chanceRule: "original",
    });
    inbox.send({
      type: "lobby",
      id: "version-7-lobby-start",
      op: { type: "start", fillBots: true },
    });
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({
      fourResortRent: false,
      buildAfterBuyout: false,
      chanceRule: "original",
    });
  });

  it("starts preexisting version-3 lobbies with the prototype economy", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='3' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      boardRule: "legacy",
      economyRule: "prototype",
      hotelPurchaseRule: "staged-hotels",
      sellBackPercent: 50,
    });
    inbox.send({
      type: "lobby",
      id: "prototype-lobby-start",
      op: { type: "start", fillBots: true },
    });
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({
      hotelPurchaseRule: "staged-hotels",
      economyRule: "prototype",
      boardRule: "legacy",
      sellBackPercent: 50,
    });
  });

  it("loads an existing version-2 active save without changing its legal Hotel purchase", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      // A real version-2 save predates both rule markers.
      const {
        hotelPurchaseRule: _marker,
        economyRule: _economy,
        boardRule: _board,
        sellBackPercent: _sale,
        worldTourRule: _tour,
        fourResortRent: _four,
        buildAfterBuyout: _build,
        escapeCard: _escape,
        sellBeyondDebt: _extraSales,
        festivalDistribution: _distribution,
        chanceRule: _chance,
        startLandingBonus: _bonus,
        ...oldConfig
      } = beforeVersion15(saved.config);
      durableState.storage.sql.exec(
        "UPDATE meta SET v='2' WHERE k='rulesVersion'",
      );
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          config: oldConfig,
          properties: getBoard("legacy")
            .filter((tile) => isCityTile(tile) || isResortTile(tile))
            .map((tile) => ({ tile: tile.index, owner: null, level: 0 })),
          players: saved.players.map((player) =>
            player.seat === saved.activeSeat
              ? { ...player, laps: 1, position: 6 }
              : player,
          ),
          pending: {
            kind: "buy",
            seat: saved.activeSeat,
            tile: 6,
            maxLevel: 4,
            deadline: Date.now() + 30_000,
          },
          resolutionQueue: [{ kind: "finish" }],
        }),
      );
    });
    await evictDurableObject(stub);
    const resumed = await connect(game.credentials[game.state.activeSeat]);
    const welcome = await resumed.next("welcome");
    expect(welcome.snapshot?.config).not.toHaveProperty("hotelPurchaseRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("boardRule");
    expect(welcome.snapshot?.config).not.toHaveProperty("sellBackPercent");
    resumed.send({
      type: "intent",
      id: "legacy-hotel-purchase",
      atSeq: welcome.seq,
      action: { type: "Buy", level: 4 },
    });
    const events = await resumed.next("events");
    expect(
      events.events.some(
        (event) =>
          event.type === "PropertyBought" &&
          event.tile === 6 &&
          event.level === 4,
      ),
    ).toBe(true);
    expect(events.events).toContainEqual(
      expect.objectContaining({
        type: "PropertyBought",
        tile: 6,
        level: 4,
        amount: 460_000,
      }),
    );
    const persisted = await runInDurableObject(
      stub,
      (_instance, durableState) => {
        const row = durableState.storage.sql
          .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
          .toArray()[0];
        return JSON.parse(row.json) as GameState;
      },
    );
    expect(persisted.config).not.toHaveProperty("hotelPurchaseRule");
    expect(
      persisted.properties.find((property) => property.tile === 6),
    ).toMatchObject({ owner: game.state.activeSeat, level: 4 });
  });

  it("starts preexisting version-2 lobbies with their original lap-only hotel rule", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='2' WHERE k='rulesVersion'",
      ),
    );
    await evictDurableObject(stub);
    const inbox = await connect(host);
    expect((await inbox.next("welcome")).lobby).toMatchObject({
      boardRule: "legacy",
      economyRule: "prototype",
      hotelPurchaseRule: "legacy-lap",
      sellBackPercent: 50,
    });
    inbox.send({
      type: "lobby",
      id: "legacy-lobby-start",
      op: { type: "start", fillBots: true },
    });
    const events = await inbox.next("events");
    const created = events.events.find((event) => event.type === "GameCreated");
    expect(
      created?.type === "GameCreated" ? created.state.config : null,
    ).toMatchObject({
      hotelPurchaseRule: "legacy-lap",
      economyRule: "prototype",
      boardRule: "legacy",
      sellBackPercent: 50,
    });
    const rules = await runInDurableObject(
      stub,
      (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ v: string }>("SELECT v FROM meta WHERE k='rulesVersion'")
          .toArray()[0]?.v,
    );
    expect(rules).toBe("2");
  });

  it("rejects saved games with unsupported or inconsistent frozen rules versions", async () => {
    const game = await startFour();
    const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
    for (const rulesVersion of [
      2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 999,
    ]) {
      // Versions 2 and 3 cannot use this new match's reference markers, version 5
      // cannot carry its World Tour marker, version 6 cannot exclude resort
      // festivals, version 7 the version-8 markers, version 8 the Escape card,
      // version 9 the reworked Chance deck, versions 10-12 the Start landing
      // bonus, version 11 the spread marker, version 13 the open-ended
      // sale marker, version 14 the extra roll on Start and the one-lap Power
      // Cut, version 15 the limited debt, version 16 the lap Shield, and 999 is
      // unknown.
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql.exec(
          "UPDATE meta SET v=? WHERE k='rulesVersion'",
          JSON.stringify(rulesVersion),
        ),
      );
      const response = await exports.default.fetch(
        new Request(`${origin}/api/rooms/${game.credentials[0].roomCode}`),
      );
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: "incompatible-saved-match",
      });
    }
    // Restore to let normal socket close callbacks finish under the supported rules.
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE meta SET v='17' WHERE k='rulesVersion'",
      ),
    );
  });

  it.each([16, 17])(
    "raises the Shield a version-%s match started with, and keeps it after eviction",
    async (version) => {
      const game = await startFour();
      const active = game.state.activeSeat;
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      const read = (sql: SqlStorage) =>
        JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const saved = read(sql);
        sql.exec("UPDATE meta SET v=? WHERE k='rulesVersion'", String(version));
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            config:
              version === 16 ? beforeVersion17(saved.config) : saved.config,
            players: saved.players.map((player) =>
              player.seat === active
                ? { ...player, laps: 1, position: 12, properties: [1] }
                : player,
            ),
            properties: saved.properties.map((property) =>
              property.tile === 1 ? { ...property, owner: active } : property,
            ),
            pending: {
              kind: "card-target",
              card: "Shield",
              seat: active,
              targets: [1],
              deadline: Date.now() + 30_000,
            },
            resolutionQueue: [{ kind: "finish" }],
          }),
        );
      });
      await evictDurableObject(stub);
      const inbox = await connect(game.credentials[active]);
      const welcome = await inbox.next("welcome");
      expect(welcome.lobby.shieldRule).toBe(
        version === 17 ? "laps" : "one-attack",
      );
      expect(welcome.lobby.unusableCardPay).toBe(version === 17);
      inbox.send({
        type: "intent",
        id: "shield",
        atSeq: welcome.seq,
        action: { type: "ChooseTarget", tile: 1 },
      });
      const { events } = await eventsWith(inbox, "ShieldRaised");
      expect(events).toContainEqual({
        type: "ShieldRaised",
        seat: active,
        tile: 1,
        ...(version === 17 ? { untilLap: 4 } : {}),
      });
      await evictDurableObject(stub);
      const persisted = await runInDurableObject(
        stub,
        (_instance, durableState) => read(durableState.storage.sql),
      );
      expect(persisted.properties.find(({ tile }) => tile === 1)).toEqual({
        tile: 1,
        owner: active,
        level: 0,
        ...(version === 17 ? { shieldUntilLap: 4 } : { shielded: true }),
      });
    },
  );

  it.each([15, 16])(
    "settles a bankruptcy by the rules a version-%s match started with",
    async (version) => {
      const game = await startFour();
      const active = game.state.activeSeat;
      const owner = game.state.turnOrder[1];
      const stub = env.GAME_ROOM.getByName(game.credentials[0].roomCode);
      // The active player has 30 000 left and owes a rent they cannot cover.
      await runInDurableObject(stub, (_instance, durableState) => {
        const sql = durableState.storage.sql;
        const saved = JSON.parse(
          sql
            .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
            .toArray()[0].json,
        ) as GameState;
        sql.exec("UPDATE meta SET v=? WHERE k='rulesVersion'", String(version));
        sql.exec(
          "UPDATE state SET json=? WHERE id=1",
          JSON.stringify({
            ...saved,
            config:
              version === 15
                ? beforeVersion16(saved.config)
                : beforeVersion17(saved.config),
            players: saved.players.map((player) =>
              player.seat === active
                ? { ...player, cash: 30_000, position: 3 }
                : player,
            ),
            pending: {
              kind: "buy",
              seat: active,
              tile: 3,
              maxLevel: 0,
              deadline: Date.now() + 30_000,
            },
            resolutionQueue: [
              {
                kind: "payment",
                from: active,
                to: owner,
                amount: 500_000,
                reason: "Rent",
              },
              { kind: "finish" },
            ],
          }),
        );
      });
      await evictDurableObject(stub);
      const inbox = await connect(game.credentials[active]);
      const welcome = await inbox.next("welcome");
      if (!welcome.snapshot) throw new Error("Expected saved match snapshot");
      expect(welcome.lobby.debtLimitedToAssets).toBe(version === 16);
      expect(welcome.snapshot.config.debtLimitedToAssets).toBe(
        version === 16 ? true : undefined,
      );
      inbox.send({
        type: "intent",
        id: "decline",
        atSeq: welcome.seq,
        action: { type: "Decline" },
      });
      const { events } = await eventsWith(inbox, "PlayerBankrupt");
      const received = version === 16 ? 30_000 : 500_000;
      expect(events).toContainEqual({
        type: "MoneyTransferred",
        from: active,
        to: owner,
        amount: received,
        reason: "Rent",
      });
      const out = events.find((event) => event.type === "PlayerBankrupt");
      expect(out).toMatchObject(
        version === 16
          ? { writtenOff: 0, debt: { owed: 500_000, paid: 30_000 } }
          : { writtenOff: 470_000 },
      );
      if (version === 15) expect(out).not.toHaveProperty("debt");
      const cash = (state: PublicState) =>
        state.players.find(({ seat }) => seat === owner)?.cash ?? 0;
      expect(cash(events.reduce(applyEvent, welcome.snapshot))).toBe(
        cash(welcome.snapshot) + received,
      );
    },
  );

  it.each(["stateVersion", "rulesVersion"])(
    "refuses unknown lobby %s before connections, settings or start can mutate it",
    async (versionKey) => {
      const host = await create();
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      const inbox = await connect(host);
      const welcome = await inbox.next("welcome");
      const readPersisted = () =>
        runInDurableObject(stub, (_instance, durableState) => {
          const sql = durableState.storage.sql;
          return {
            meta: sql.exec("SELECT k,v FROM meta ORDER BY k").toArray(),
            seats: sql
              .exec("SELECT seat,name,control FROM seats ORDER BY seat")
              .toArray(),
            state: sql.exec("SELECT id,seq FROM state").toArray(),
            events: sql.exec("SELECT seq FROM events").toArray(),
            commands: sql
              .exec("SELECT seat,id FROM commands ORDER BY seat,id")
              .toArray(),
            timers: sql
              .exec("SELECT kind,fire_at FROM timers ORDER BY kind")
              .toArray(),
          };
        });
      await runInDurableObject(stub, (_instance, durableState) =>
        durableState.storage.sql.exec(
          "UPDATE meta SET v='999' WHERE k=?",
          versionKey,
        ),
      );
      try {
        const before = await readPersisted();
        expect(before.state).toHaveLength(0);
        const response = await exports.default.fetch(
          new Request(`${origin}/ws/room/${host.roomCode}`, {
            headers: {
              Upgrade: "websocket",
              Origin: origin,
              "Sec-WebSocket-Protocol": `polytour, seat.${host.token}`,
            },
          }),
        );
        if (response.webSocket) {
          response.webSocket.accept();
          activeSockets.push(response.webSocket);
        }
        expect(response.status).toBe(409);
        expect(await response.json()).toEqual({
          error: "incompatible-saved-match",
        });
        inbox.send({
          type: "lobby",
          id: "incompatible-settings",
          op: {
            type: "settings",
            config: { ...welcome.lobby.config, startingCash: 3_000_000 },
          },
        });
        expect(await inbox.next("reject")).toMatchObject({
          id: "incompatible-settings",
          reason: "incompatible-saved-match",
        });
        expect(await readPersisted()).toEqual(before);
        inbox.send({
          type: "lobby",
          id: "incompatible-start",
          op: { type: "start", fillBots: true },
        });
        expect(await inbox.next("reject")).toMatchObject({
          id: "incompatible-start",
          reason: "incompatible-saved-match",
        });
        expect(await readPersisted()).toEqual(before);
      } finally {
        await runInDurableObject(stub, (_instance, durableState) =>
          durableState.storage.sql.exec(
            "UPDATE meta SET v=? WHERE k=?",
            versionKey === "stateVersion" ? "1" : "5",
            versionKey,
          ),
        );
      }
    },
  );

  it("persists a future drand commitment, blocks actions and retries the identical round", async () => {
    const host = await create("drand");
    const credentials = [
      host,
      await join(host.roomCode, "Bo"),
      await join(host.roomCode, "Cam"),
      await join(host.roomCode, "Dee"),
    ];
    const inboxes = await Promise.all(
      credentials.map((credential) => connect(credential)),
    );
    await Promise.all(inboxes.map((inbox) => inbox.next("welcome")));
    inboxes[0].send({
      type: "lobby",
      id: "start",
      op: { type: "start", fillBots: false },
    });
    const started = await inboxes[0].next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    const seat = created.state.activeSeat;
    inboxes[seat].send({
      type: "intent",
      id: "roll",
      atSeq: started.toSeq,
      action: { type: "Roll" },
    });
    const committed = await inboxes[seat].next("randomness");
    expect(committed.status).toBe("committed");
    expect(committed.commitment?.availableAt).toBeGreaterThan(
      committed.commitment?.committedAt ?? 0,
    );
    inboxes[seat].send({
      type: "intent",
      id: "again",
      atSeq: started.toSeq,
      action: { type: "Roll" },
    });
    expect((await inboxes[seat].next("reject")).reason).toBe(
      "randomness-pending",
    );
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const readPending = () =>
      runInDurableObject(
        stub,
        (_instance, durableState) =>
          durableState.storage.sql
            .exec<{ v: string }>("SELECT v FROM meta WHERE k='pendingDice'")
            .toArray()[0].v,
      );
    const before = await readPending();
    await runInDurableObject(stub, async (instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='randomness'",
        Date.now() - 1,
      );
      // Simulate an interrupted resolver: it leaves the persisted commitment
      // untouched. The alarm must retain the durable retry through that await.
      const resolver = instance as unknown as {
        finishDice(): Promise<void>;
        alarm(): Promise<void>;
      };
      const original = resolver.finishDice;
      resolver.finishDice = async () => {
        expect(
          durableState.storage.sql
            .exec("SELECT kind FROM timers WHERE kind='randomness'")
            .toArray(),
        ).toHaveLength(1);
      };
      try {
        await resolver.alarm();
      } finally {
        resolver.finishDice = original;
      }
      expect(
        durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind='randomness'")
          .toArray(),
      ).toHaveLength(1);
      // The retained retry was due, so the room re-armed its alarm for the next
      // millisecond. Keep it from firing on its own (and starting a real relay
      // request) while the test evicts the room; the test runs it below.
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='randomness'",
        Date.now() + 60_000,
      );
      await durableState.storage.setAlarm(Date.now() + 60_000);
    });
    vi.spyOn(globalThis, "fetch").mockRejectedValue(
      new Error("Relay unavailable"),
    );
    await evictDurableObject(stub);
    expect(await readPending()).toBe(before);
    await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='randomness'",
        Date.now() - 1,
      ),
    );
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    const failed = await inboxes[seat].next("randomness");
    expect(failed.status).toBe("error");
    expect(await readPending()).toBe(before);
    expect(failed.commitment).toEqual(committed.commitment);
  });
});

describe("Room leader, waiting room and shared screens", () => {
  it("releases a departing device's local players and transfers leadership to another independent device", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "host-local", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    const guest = await joinSeated(host.roomCode, "Bo");
    expect(guest.seat).toBe(2);
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    const guestTab = await connect(guest);
    await guestTab.next("welcome");
    expect(
      await roomOp(guestSocket, "guest-local", {
        type: "add-local",
        seat: 3,
        name: "Kim",
      }),
    ).toBe("ack");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      for (const seat of [0, 1]) {
        durableState.storage.sql.exec(
          "INSERT OR REPLACE INTO commands(seat,id) VALUES(?,'old-command')",
          seat,
        );
        durableState.storage.sql.exec(
          "INSERT OR REPLACE INTO meta(k,v) VALUES(?, 'true')",
          `takeover:${seat}`,
        );
        durableState.storage.sql.exec(
          "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES(?,?)",
          `grace:${seat}`,
          Date.now() + 60_000,
        );
      }
    });
    const closed = waitForClose(hostSocket);
    expect((await leave(host)).status).toBe(200);
    expect(await closed).toEqual({ code: 1008, reason: "Left room" });
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.hostSeat).toBe(2);
    const empty = [null, null, false];
    expect(
      lobby.seats.map((seat) => [seat.control, seat.controller, seat.online]),
    ).toEqual([
      empty,
      empty,
      ["human", null, true],
      ["human", 2, true],
      ...Array.from({ length: 4 }, () => empty),
    ]);
    expect(
      await runInDurableObject(stub, (_instance, durableState) => ({
        locals: durableState.storage.sql
          .exec("SELECT seat,controller FROM local_seats ORDER BY seat")
          .toArray(),
        commands: durableState.storage.sql
          .exec("SELECT seat,id FROM commands WHERE id='old-command'")
          .toArray(),
        takeover: durableState.storage.sql
          .exec("SELECT k FROM meta WHERE k IN ('takeover:0','takeover:1')")
          .toArray(),
        grace: durableState.storage.sql
          .exec("SELECT kind FROM timers WHERE kind IN ('grace:0','grace:1')")
          .toArray(),
      })),
    ).toEqual({
      locals: [{ seat: 3, controller: 2 }],
      commands: [],
      takeover: [],
      grace: [],
    });
    expect(
      await roomOp(guestSocket, "new-leader-lock", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    expect(
      await roomOp(guestTab, "guest-local", {
        type: "add-local",
        seat: 0,
        name: "Duplicate",
      }),
    ).toBe("duplicate");
    await closeInbox(guestSocket);
    await closeInbox(guestTab);
    await evictDurableObject(stub);
    const resumed = await connect(guest);
    const welcome = await resumed.next("welcome");
    expect(welcome.you).toEqual({ seat: 2, member: null });
    expect(welcome.lobby.seats[3]).toMatchObject({
      name: "Kim",
      controller: 2,
      online: true,
    });
    await expectLeft(host);
    const guestClosed = waitForClose(resumed);
    expect((await leave(guest)).status).toBe(200);
    await guestClosed;
    expect(
      (await lobbyOf(host.roomCode)).seats.every((seat) => !seat.control),
    ).toBe(true);
    await expectLeft(guest);
  });

  it("keeps lobby places where they are, then fills the empty corners when the match starts", async () => {
    const host = await create(undefined, 3);
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    const guest = await joinSeated(host.roomCode, "Bo");
    expect(guest.seat).toBe(4);
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    expect(
      await roomOp(guestSocket, "guest-local", {
        type: "add-local",
        seat: 6,
        name: "Kim",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "last-bot", { type: "add-bot", seat: 7 }),
    ).toBe("ack");
    for (const seat of [1, 2])
      expect(
        await roomOp(hostSocket, `drop-${seat}`, { type: "remove-bot", seat }),
      ).toBe("ack");
    // The leader may be one of those who move.
    expect(
      await roomOp(hostSocket, "hand-over", { type: "transfer-host", seat: 4 }),
    ).toBe("ack");
    const lobby = await lobbyOf(host.roomCode);
    const [corner, beside] = [lobby.seats[3].name, lobby.seats[7].name];
    expect(lobby.seats.map((seat) => [seat.name, seat.controller])).toEqual([
      ["Alex", null],
      ...openPlaces(2),
      [botName, null],
      ["Bo", null],
      ...openPlaces(1),
      ["Kim", 4],
      [botName, null],
    ]);
    const pawns = lobby.seats.map((seat) => seat.pawn);
    expect(
      await roomOp(guestSocket, "start-gaps", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    const moved = await guestSocket.next("welcome");
    expect(moved.you).toEqual({ seat: 1, member: null });
    expect(moved.lobby.hostSeat).toBe(1);
    // The last bot stays: four corners are enough.
    expect(
      moved.lobby.seats.map((seat) => [seat.name, seat.controller]),
    ).toEqual([
      ["Alex", null],
      ["Bo", null],
      ["Kim", 1],
      [corner, null],
      ...openPlaces(3),
      [beside, null],
    ]);
    // Nobody's figurine changes on the way, even one nobody chose.
    expect(
      (await lobbyOf(host.roomCode)).seats.map((seat) => seat.pawn),
    ).toEqual([
      pawns[0],
      pawns[4],
      pawns[6],
      pawns[3],
      null,
      null,
      null,
      pawns[7],
    ]);
    const started = await guestSocket.next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(created.state.players.map((player) => player.seat)).toEqual([
      0, 1, 2, 3, 7,
    ]);
    // Their earlier messages moved with them: none can be replayed.
    for (const id of ["guest-local", "start-gaps"])
      expect(
        await roomOp(guestSocket, id, { type: "lock", locked: true }),
      ).toBe("duplicate");
    const state = started.events.reduce(applyEvent, created.state);
    guestSocket.send({
      type: "intent",
      id: "moved-local-roll",
      atSeq: started.toSeq,
      seat: 2,
      action: { type: "Roll" },
    });
    expect(await answer(guestSocket, "moved-local-roll")).toBe(
      state.activeSeat === 2 ? "ack" : "not-your-turn",
    );
  });

  it("shows who sits where before the first events of a match", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    const guest = await joinSeated(host.roomCode, "Bo");
    const guestSocket = await connect(guest);
    await guestSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "local", {
        type: "add-local",
        seat: 6,
        name: "Kim",
      }),
    ).toBe("ack");
    const before = (await lobbyOf(host.roomCode)).seats;
    const inboxes = [hostSocket, guestSocket];
    for (const inbox of inboxes) inbox.received.length = 0;
    // Kim takes a corner, and a bot nobody has seen yet completes the table.
    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: true }),
    ).toBe("ack");
    for (const inbox of inboxes) {
      const started = await inbox.next("events");
      const created = started.events.find(
        (event) => event.type === "GameCreated",
      );
      if (created?.type !== "GameCreated")
        throw new Error("GameCreated expected");
      const at = inbox.received.indexOf(started);
      const seated = inbox.received[at - 1];
      if (seated?.type !== "lobby") throw new Error("Lobby expected first");
      expect(seated.lobby.status).toBe("playing");
      const taken = seated.lobby.seats.filter((seat) => seat.control !== null);
      expect(taken.map(({ seat, name }) => ({ seat, name }))).toEqual(
        created.state.players.map(({ seat, name }) => ({ seat, name })),
      );
      expect(taken.every((seat) => seat.pawn !== null)).toBe(true);
      expect(taken.find((seat) => seat.name === "Kim")?.pawn).toBe(
        before[6].pawn,
      );
      // Said once: nothing about the seats changes with the events.
      expect(
        inbox.received.filter((message) => message.type === "lobby"),
      ).toHaveLength(1);
    }
  });

  it("removes a departing waiting member and closes both of their connections", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock-for-waiter", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    const waiter = await join(host.roomCode, "Waiting guest");
    expect(waiter.seat).toBeNull();
    const waitingSockets = [await connect(waiter), await connect(waiter)];
    const welcomes = await Promise.all(
      waitingSockets.map((inbox) => inbox.next("welcome")),
    );
    expect(welcomes[0].you.member).not.toBeNull();
    expect(welcomes[1].you).toEqual(welcomes[0].you);
    const closes = waitingSockets.map(waitForClose);
    expect((await leave(waiter)).status).toBe(200);
    expect(await Promise.all(closes)).toEqual([
      { code: 1008, reason: "Left room" },
      { code: 1008, reason: "Left room" },
    ]);
    expect(await lobbyOf(host.roomCode)).toMatchObject({
      hostSeat: 0,
      locked: true,
      waiting: [],
    });
    expect(
      await runInDurableObject(
        env.GAME_ROOM.getByName(host.roomCode),
        (_instance, durableState) =>
          durableState.storage.sql.exec("SELECT id FROM members").toArray(),
      ),
    ).toEqual([]);
    await expectRevoked(waiter);
  });

  it("closes a promoted waiting member's connections using attachments despite their original member tags", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock-for-promotion", {
        type: "lock",
        locked: true,
      }),
    ).toBe("ack");
    const waiter = await join(host.roomCode, "Promoted guest");
    const waitingSockets = [await connect(waiter), await connect(waiter)];
    const welcomes = await Promise.all(
      waitingSockets.map((inbox) => inbox.next("welcome")),
    );
    const member = welcomes[0].you.member;
    if (member === null) throw new Error("Waiting member expected");
    expect(
      await roomOp(hostSocket, "admit-promoted", { type: "admit", member }),
    ).toBe("ack");
    for (const inbox of waitingSockets)
      expect((await inbox.next("welcome")).you).toEqual({
        seat: 1,
        member: null,
      });
    expect(
      await runInDurableObject(
        env.GAME_ROOM.getByName(host.roomCode),
        (_instance, durableState) => ({
          originalTags: durableState.getWebSockets(`member:${member}`).length,
          seatTags: durableState.getWebSockets("seat:1").length,
        }),
      ),
    ).toEqual({ originalTags: 2, seatTags: 0 });
    const closes = waitingSockets.map(waitForClose);
    expect((await leave(waiter)).status).toBe(200);
    expect(await Promise.all(closes)).toEqual([
      { code: 1008, reason: "Left room" },
      { code: 1008, reason: "Left room" },
    ]);
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby).toMatchObject({ hostSeat: 0, waiting: [] });
    expect(lobby.seats[1]).toMatchObject({
      control: null,
      online: false,
      controller: null,
    });
    await expectLeft(waiter);
  });

  it.each([false, true])(
    "unlocks a lobby after its last device leaves and promotes a connected waiter (previous approval: %s)",
    async (approved) => {
      const host = await create();
      const hostSocket = await connect(host);
      await hostSocket.next("welcome");
      expect(
        await roomOp(hostSocket, "lock-before-departure", {
          type: "lock",
          locked: true,
        }),
      ).toBe("ack");
      const waiter = await join(host.roomCode, "Next leader");
      const member = (await lobbyOf(host.roomCode)).waiting[0].id;
      if (approved)
        expect(
          await roomOp(hostSocket, "admit-offline-waiter", {
            type: "admit",
            member,
          }),
        ).toBe("ack");
      for (const seat of [1, 2, 3, 4, 5, 6, 7])
        expect(
          await roomOp(hostSocket, `fill-local-${seat}`, {
            type: "add-local",
            seat,
            name: `Local ${seat}`,
          }),
        ).toBe("ack");
      const waitingSocket = await connect(waiter);
      expect((await waitingSocket.next("welcome")).you).toEqual({
        seat: null,
        member,
      });
      const closed = waitForClose(hostSocket);
      expect((await leave(host)).status).toBe(200);
      await closed;
      const promoted = await waitingSocket.next("welcome");
      expect(promoted.you).toEqual({ seat: 0, member: null });
      expect(promoted.lobby).toMatchObject({
        hostSeat: 0,
        locked: false,
        waiting: [],
      });
      expect(promoted.lobby.seats.map((seat) => seat.control)).toEqual([
        "human",
        ...Array.from({ length: 7 }, () => null),
      ]);
      expect(promoted.lobby.seats[0]).toMatchObject({
        name: "Next leader",
        controller: null,
        online: true,
      });
      expect(
        await roomOp(waitingSocket, "promoted-leader-settings", {
          type: "settings",
          config: promoted.lobby.config,
        }),
      ).toBe("ack");
      await expectLeft(host);
      const resumed = await connect(waiter);
      expect((await resumed.next("welcome")).you).toEqual({
        seat: 0,
        member: null,
      });
    },
  );

  it("seats friends in the open places, then instead of bots once the room is full", async () => {
    const host = await create(undefined, 3);
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby).toMatchObject({ hostSeat: 0, locked: false, waiting: [] });
    expect(lobby.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ["Alex", "human"],
      [botName, "bot"],
      [botName, "bot"],
      [botName, "bot"],
      ...openPlaces(4),
    ]);
    for (const [name, seat] of [
      ["Bo", 4],
      ["Cam", 5],
      ["Dee", 6],
      ["Fay", 7],
      ["Gil", 1],
      ["Hana", 2],
      ["Ivo", 3],
    ] as const)
      expect((await join(host.roomCode, name)).seat).toBe(seat);
    const full = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Eve" }),
      }),
    );
    expect(full.status).toBe(409);
    expect(await full.json()).toEqual({ error: "room-full" });
    expect(
      (await lobbyOf(host.roomCode)).seats.map((seat) => [
        seat.name,
        seat.control,
      ]),
    ).toEqual([
      ["Alex", "human"],
      ["Gil", "human"],
      ["Hana", "human"],
      ["Ivo", "human"],
      ["Bo", "human"],
      ["Cam", "human"],
      ["Dee", "human"],
      ["Fay", "human"],
    ]);
    for (const bots of [8, -1, 1.5])
      expect((await createRoom({ name: "Alex", bots })).status).toBe(400);
  });

  it("keeps four places in a room opened before the table grew to eight", async () => {
    const host = await create(undefined, 3);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec(
        "UPDATE meta SET v='14' WHERE k='rulesVersion'",
      );
      // The previous build had no figurine column either.
      durableState.storage.sql.exec("ALTER TABLE seats DROP COLUMN pawn");
    });
    await evictDurableObject(stub);
    const hostSocket = await connect(host);
    const welcome = await hostSocket.next("welcome");
    expect(welcome.lobby.seats.map((seat) => seat.pawn)).toEqual([
      "car",
      "balloon",
      "duck",
      "top-hat",
    ]);
    for (const [name, seat] of [
      ["Bo", 1],
      ["Cam", 2],
      ["Dee", 3],
    ] as const)
      expect((await join(host.roomCode, name)).seat).toBe(seat);
    const fifth = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${host.roomCode}/join`, {
        method: "POST",
        body: JSON.stringify({ name: "Eve" }),
      }),
    );
    expect(fifth.status).toBe(409);
    expect(
      await roomOp(hostSocket, "fifth-bot", { type: "add-bot", seat: 4 }),
    ).toBe("unknown-seat");
    expect(
      await roomOp(hostSocket, "fifth-local", {
        type: "add-local",
        seat: 7,
        name: "Eve",
      }),
    ).toBe("unknown-seat");
    expect(
      await roomOp(hostSocket, "old-room-pawn", {
        type: "choose-pawn",
        seat: 0,
        pawn: "cat",
      }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "old-room-start", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats.map((seat) => seat.pawn)).toEqual([
      "cat",
      "balloon",
      "duck",
      "top-hat",
    ]);
  });

  it("gives everyone at a table saved with former figurines a piece of their own", async () => {
    const host = await create(undefined, 7);
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    const former = [
      "cap",
      "beanie",
      "wizard",
      "top-hat",
      "robot",
      "car",
      "boat",
      "rocket",
    ];
    await runInDurableObject(stub, (_instance, durableState) => {
      for (const [seat, pawn] of former.entries())
        durableState.storage.sql.exec(
          "UPDATE seats SET pawn=? WHERE seat=?",
          pawn,
          seat,
        );
    });
    await evictDurableObject(stub);
    const pieces = [
      "scooter",
      "suitcase",
      "balloon",
      "top-hat",
      "globe",
      "car",
      "ship",
      "train",
    ];
    const hostSocket = await connect(host);
    const { lobby } = await hostSocket.next("welcome");
    expect(lobby.seats.map((seat) => seat.pawn)).toEqual(pieces);
    expect(
      await roomOp(hostSocket, "former-start", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    expect(
      (await lobbyOf(host.roomCode)).seats.map((seat) => seat.pawn),
    ).toEqual(pieces);
  });

  it("plays a full table of eight and completes a small one to four", async () => {
    const host = await create(undefined, 6);
    const bo = await join(host.roomCode, "Bo");
    expect(bo.seat).toBe(7);
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "start-eight", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("ack");
    const created = (await eventsWith(hostSocket, "GameCreated")).events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated") throw new Error("Game expected");
    const { state } = created;
    expect(state.players.map((player) => player.seat)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(new Set(state.players.map((player) => player.name)).size).toBe(8);
    const starter = TABLE_ORDER.indexOf(state.activeSeat);
    expect(state.turnOrder).toEqual([
      ...TABLE_ORDER.slice(starter),
      ...TABLE_ORDER.slice(0, starter),
    ]);

    const small = await create();
    const smallSocket = await connect(small);
    await smallSocket.next("welcome");
    expect(
      await roomOp(smallSocket, "fill", { type: "start", fillBots: true }),
    ).toBe("ack");
    expect(
      (await lobbyOf(small.roomCode)).seats.map((seat) => seat.control),
    ).toEqual(["human", "bot", "bot", "bot", null, null, null, null]);
  });

  it("gives each bot a random name that nobody at the table has", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    const drawn = new Set<string>();
    for (let round = 0; round < 6; round++) {
      expect(
        await roomOp(hostSocket, `add-${round}`, { type: "add-bot", seat: 1 }),
      ).toBe("ack");
      const { name } = (await lobbyOf(host.roomCode)).seats[1];
      expect(BOT_NAMES).toContain(name);
      drawn.add(name);
      expect(
        await roomOp(hostSocket, `drop-${round}`, {
          type: "remove-bot",
          seat: 1,
        }),
      ).toBe("ack");
    }
    // Six times the same name out of 48: less than once in 200 million.
    expect(drawn.size).toBeGreaterThan(1);

    const full = await create(undefined, 7);
    const names = (await lobbyOf(full.roomCode)).seats.map((seat) => seat.name);
    expect(new Set(names).size).toBe(8);
  });

  it("lets only the leader choose the bots' figurines, before the match", async () => {
    const host = await create(undefined, 3);
    const bo = await join(host.roomCode, "Bo");
    expect(bo.seat).toBe(4);
    const hostSocket = await connect(host);
    const boSocket = await connect(bo);
    await hostSocket.next("welcome");
    await boSocket.next("welcome");
    const pawns = async () =>
      (await lobbyOf(host.roomCode)).seats.slice(0, 5).map((seat) => seat.pawn);
    const choose = (inbox: Inbox, id: string, seat: number, pawn: string) =>
      roomOp(inbox, id, { type: "choose-pawn", seat, pawn });
    expect(await pawns()).toEqual([
      "car",
      "balloon",
      "duck",
      "top-hat",
      "ship",
    ]);
    expect(await choose(boSocket, "guest", 1, "dino")).toBe("not-your-seat");
    expect(await choose(hostSocket, "empty", 5, "dino")).toBe("not-your-seat");
    expect(await choose(hostSocket, "of-bo", 1, "ship")).toBe("pawn-taken");
    expect(await choose(hostSocket, "dino", 1, "dino")).toBe("ack");
    expect(await pawns()).toEqual(["car", "dino", "duck", "top-hat", "ship"]);
    // Two bots swap, chosen or not, and nobody else changes.
    expect(await choose(hostSocket, "swap", 3, "dino")).toBe("ack");
    expect(await pawns()).toEqual(["car", "top-hat", "duck", "dino", "ship"]);
    expect(await choose(hostSocket, "swap-back", 2, "top-hat")).toBe("ack");
    const chosen = ["car", "duck", "top-hat", "dino", "ship"];
    expect(await pawns()).toEqual(chosen);
    // A person still comes first.
    expect(await choose(boSocket, "bo-dino", 4, "dino")).toBe("ack");
    const people = await pawns();
    expect(people[4]).toBe("dino");
    expect(people.slice(0, 3)).toEqual(chosen.slice(0, 3));
    expect(new Set(people).size).toBe(5);
    expect(await choose(hostSocket, "bot-dino", 3, "dino")).toBe("pawn-taken");
    // The leader's choice for the bots goes with the role.
    expect(
      await roomOp(hostSocket, "hand-over", { type: "transfer-host", seat: 4 }),
    ).toBe("ack");
    expect(await choose(hostSocket, "former", 1, "globe")).toBe(
      "not-your-seat",
    );
    expect(await choose(boSocket, "new", 1, "globe")).toBe("ack");
    expect(
      await roomOp(boSocket, "start", { type: "start", fillBots: false }),
    ).toBe("ack");
    const started = await pawns();
    // Bo moves to no corner: bots hold them all.
    expect(started).toEqual(["car", "globe", "top-hat", people[3], "dino"]);
    expect(await choose(boSocket, "late", 1, "cat")).toBe(
      "game-already-started",
    );
  });

  it("lets each device choose different figurines and keeps them for the match", async () => {
    const host = await create();
    const bo = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const boSocket = await connect(bo);
    await hostSocket.next("welcome");
    await boSocket.next("welcome");
    for (const seat of [2, 3])
      expect(
        await roomOp(hostSocket, `bot-${seat}`, { type: "add-bot", seat }),
      ).toBe("ack");
    const pawns = async () =>
      (await lobbyOf(host.roomCode)).seats.map((seat) => seat.pawn);
    expect(await pawns()).toEqual([
      "car",
      "balloon",
      "duck",
      "top-hat",
      null,
      null,
      null,
      null,
    ]);
    const choose = (inbox: Inbox, id: string, seat: number, pawn: string) =>
      roomOp(inbox, id, { type: "choose-pawn", seat, pawn });
    expect(await choose(hostSocket, "dog", 0, "dog")).toBe("ack");
    expect(await choose(boSocket, "same-dog", 1, "dog")).toBe("pawn-taken");
    expect(await choose(boSocket, "not-mine", 0, "car")).toBe("not-your-seat");
    // Even the leader leaves other people's figurines alone.
    expect(await choose(hostSocket, "for-bo", 1, "car")).toBe("not-your-seat");
    expect(
      ClientMessageSchema.safeParse({
        type: "lobby",
        id: "unknown",
        op: { type: "choose-pawn", seat: 0, pawn: "dragon" },
      }).success,
    ).toBe(false);
    // A bot gives its figurine up and takes another one.
    expect(await choose(boSocket, "from-bot", 1, "duck")).toBe("ack");
    const chosen = await pawns();
    expect(chosen.slice(0, 2)).toEqual(["dog", "duck"]);
    expect(new Set(chosen.slice(0, 4)).size).toBe(4);
    expect(
      await roomOp(hostSocket, "sam", {
        type: "add-local",
        seat: 4,
        name: "Sam",
      }),
    ).toBe("ack");
    expect(await choose(hostSocket, "sam-car", 4, "car")).toBe("ack");

    // The start seats Sam in the removed bot's corner, with the same figurine.
    expect(
      await roomOp(hostSocket, "drop-bot", { type: "remove-bot", seat: 2 }),
    ).toBe("ack");
    expect((await pawns())[4]).toBe("car");
    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: false }),
    ).toBe("ack");
    const started = await pawns();
    expect(started.slice(0, 2)).toEqual(["dog", "duck"]);
    expect(started[2]).toBe("car");
    expect(started[4]).toBeNull();
    expect(await choose(hostSocket, "late", 0, "ship")).toBe(
      "game-already-started",
    );
    // The friend who takes the bot's place keeps the bot's figurine.
    const late = await join(host.roomCode, "Late");
    const lateSocket = await connect(late);
    const { member } = (await lateSocket.next("welcome")).you;
    expect(
      await roomOp(hostSocket, "swap", {
        type: "replace-bot",
        member,
        seat: 3,
      }),
    ).toBe("ack");
    expect(await pawns()).toEqual(started);
    await evictDurableObject(env.GAME_ROOM.getByName(host.roomCode));
    expect(await pawns()).toEqual(started);
  });

  it("lets a friend ask for a bot's place and the leader accept or decline", async () => {
    const host = await create();
    const bo = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const boSocket = await connect(bo);
    await hostSocket.next("welcome");
    await boSocket.next("welcome");
    for (const seat of [2, 3])
      expect(
        await roomOp(hostSocket, `bot-${seat}`, { type: "add-bot", seat }),
      ).toBe("ack");
    const early = await roomOp(boSocket, "early", {
      type: "claim-seat",
      seat: 2,
    });
    expect(early).toBe("already-seated");
    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: false }),
    ).toBe("ack");
    const waiting = async () =>
      (await lobbyOf(host.roomCode)).waiting.map((entry) => [
        entry.name,
        entry.wants,
      ]);
    const cam = await join(host.roomCode, "Cam");
    const dee = await join(host.roomCode, "Dee");
    const camSocket = await connect(cam);
    const deeSocket = await connect(dee);
    const camMember = (await camSocket.next("welcome")).you.member;
    const deeMember = (await deeSocket.next("welcome")).you.member;

    // Only the place of a bot, or of a player who is gone, can be asked for,
    // and only by someone without one.
    const claim = (inbox: Inbox, id: string, seat: number | null) =>
      roomOp(inbox, id, { type: "claim-seat", seat });
    expect(await claim(camSocket, "human-seat", 1)).toBe("player-present");
    expect(await claim(camSocket, "empty-seat", 6)).toBe("not-a-bot");
    expect(await claim(boSocket, "seated", 2)).toBe("already-seated");
    expect(await claim(camSocket, "cam-asks", 2)).toBe("ack");
    expect(await claim(deeSocket, "dee-asks", 2)).toBe("ack");
    expect(await waiting()).toEqual([
      ["Cam", 2],
      ["Dee", 2],
    ]);
    // A request gives nothing by itself, and nobody can accept their own.
    camSocket.send({
      type: "intent",
      id: "too-soon",
      atSeq: 1,
      action: { type: "Roll" },
      seat: 2,
    });
    expect(await answer(camSocket, "too-soon")).toBe("not-seated");
    expect(
      await roomOp(camSocket, "self-serve", {
        type: "replace-bot",
        member: camMember,
        seat: 2,
      }),
    ).toBe("not-seated");
    expect(
      await roomOp(boSocket, "bo-declines", {
        type: "decline-claim",
        member: camMember,
      }),
    ).toBe("host-only");

    // Requests survive hibernation; withdrawing and declining clear them.
    await evictDurableObject(env.GAME_ROOM.getByName(host.roomCode));
    expect(await waiting()).toEqual([
      ["Cam", 2],
      ["Dee", 2],
    ]);
    expect(await claim(camSocket, "cam-withdraws", null)).toBe("ack");
    expect(
      await roomOp(hostSocket, "decline", {
        type: "decline-claim",
        member: deeMember,
      }),
    ).toBe("ack");
    expect(await waiting()).toEqual([
      ["Cam", null],
      ["Dee", null],
    ]);

    // Two people want the same bot: the leader picks one, the other can still
    // ask for the bot that is left.
    expect(await claim(camSocket, "cam-again", 2)).toBe("ack");
    expect(await claim(deeSocket, "dee-again", 2)).toBe("ack");
    expect(
      await roomOp(hostSocket, "accept", {
        type: "replace-bot",
        member: deeMember,
        seat: 2,
      }),
    ).toBe("ack");
    expect((await deeSocket.next("welcome")).you).toEqual({
      seat: 2,
      member: null,
    });
    expect(await waiting()).toEqual([["Cam", null]]);
    expect(
      await roomOp(hostSocket, "accept-late", {
        type: "replace-bot",
        member: camMember,
        seat: 2,
      }),
    ).toBe("player-present");
    expect(await claim(camSocket, "cam-late", 2)).toBe("player-present");
    expect(await claim(camSocket, "cam-other", 3)).toBe("ack");
    // The newcomer's own token brings them back to the place they took.
    await closeInbox(deeSocket);
    const returned = await connect(dee);
    const back = await returned.next("welcome");
    expect(back.you).toEqual({ seat: 2, member: null });
    expect(
      back.snapshot?.players.find((player) => player.seat === 2),
    ).toMatchObject({ name: "Dee", control: "human" });

    // Leaving the room withdraws the request with the person.
    expect((await leave(cam)).status).toBe(200);
    expect(await waiting()).toEqual([]);
    const claims = await runInDurableObject(
      env.GAME_ROOM.getByName(host.roomCode),
      (_instance, durableState) =>
        durableState.storage.sql
          .exec("SELECT k FROM meta WHERE k LIKE 'claim:%'")
          .toArray(),
    );
    expect(claims).toEqual([]);
  });

  it("shows the others the city a seller looks at, and only what they may sell", async () => {
    const { credentials, inboxes, state } = await startFour();
    const [host, bo, cam] = inboxes;
    const seat = 1 as const;
    const stub = env.GAME_ROOM.getByName(credentials[0].roomCode);
    await runInDurableObject(stub, (_instance, durableState) => {
      const sql = durableState.storage.sql;
      const row = sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .toArray()[0];
      const saved = JSON.parse(row.json) as GameState;
      sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...saved,
          activeSeat: seat,
          properties: saved.properties.map((property) =>
            [1, 6].includes(property.tile)
              ? { ...property, owner: seat, level: 1 }
              : property,
          ),
          players: saved.players.map((player) =>
            player.seat === seat
              ? { ...player, cash: -50_000, properties: [1, 6] }
              : player,
          ),
          pending: {
            kind: "sell",
            seat,
            targets: [1, 6],
            creditor: 0,
            deadline: Date.now() + 60_000,
          },
        } satisfies GameState),
      );
    });
    expect(state.players).toHaveLength(4);
    // Somebody else's city, somebody else's turn and a made-up seat are dropped.
    bo.send({ type: "consider", tile: 9 });
    host.send({ type: "consider", tile: 1 });
    host.send({ type: "consider", tile: 1, seat });
    bo.send({ type: "consider", tile: 6 });
    for (const inbox of [host, cam])
      expect(await inbox.next("considering")).toEqual({
        type: "considering",
        seat,
        tile: 6,
      });
    bo.send({ type: "consider", tile: null });
    expect(await host.next("considering")).toMatchObject({ tile: null });
    // A hint costs nothing: no event, no answer and nothing saved.
    bo.send({ type: "ping", t: 7 });
    await bo.next("pong");
    expect(
      bo.messages.filter((message) =>
        ["considering", "ack", "reject"].includes(message.type),
      ),
    ).toEqual([]);
  });

  it("keeps a bot's place closed to someone the leader has not let in", async () => {
    const host = await create(undefined, 1);
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    await roomOp(hostSocket, "lock", { type: "lock", locked: true });
    await roomOp(hostSocket, "start", { type: "start", fillBots: false });
    const bo = await join(host.roomCode, "Bo");
    const boSocket = await connect(bo);
    const member = (await boSocket.next("welcome")).you.member;
    expect(
      await roomOp(boSocket, "knock", { type: "claim-seat", seat: 1 }),
    ).toBe("not-admitted");
    expect(
      await roomOp(hostSocket, "force", {
        type: "replace-bot",
        member,
        seat: 1,
      }),
    ).toBe("member-not-found");
    expect(await roomOp(hostSocket, "admit", { type: "admit", member })).toBe(
      "ack",
    );
    expect(await roomOp(boSocket, "ask", { type: "claim-seat", seat: 1 })).toBe(
      "ack",
    );
    // Back in the lobby the request is gone: Bo has an open place of their own.
    expect(
      await roomOp(hostSocket, "return", { type: "return-to-lobby" }),
    ).toBe("ack");
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.waiting).toEqual([]);
    expect(lobby.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ["Alex", "human"],
      [botName, "bot"],
      ["Bo", "human"],
      ...openPlaces(5),
    ]);
  });

  it("hands a bot's place to a friend sharing the leader's screen, on the bot's own turn", async () => {
    const host = await create(undefined, 1);
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    await roomOp(hostSocket, "start", { type: "start", fillBots: false });
    await eventsWith(hostSocket, "GameCreated");
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    // Put the bot in the middle of its turn, about to play.
    await runInDurableObject(stub, (_instance, durableState) => {
      const row = durableState.storage.sql
        .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
        .one();
      const state = JSON.parse(row.json) as GameState;
      durableState.storage.sql.exec(
        "UPDATE state SET json=? WHERE id=1",
        JSON.stringify({
          ...state,
          activeSeat: 1,
          turnOrder: [1, 0],
          roundSeatsRemaining: [1, 0],
          pending: { kind: "roll", seat: 1, deadline: Date.now() + 2_000 },
        }),
      );
    });
    await evictDurableObject(stub);
    const before = Date.now();
    expect(
      await roomOp(hostSocket, "local-human", {
        type: "replace-bot-local",
        seat: 0,
        name: "Sam",
      }),
    ).toBe("player-present");
    expect(
      await roomOp(hostSocket, "local", {
        type: "replace-bot-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    const handed = await eventsWith(hostSocket, "PlayerControlChanged");
    expect(handed.events.map((event) => event.type)).toEqual([
      "PlayerControlChanged",
      "DecisionOpened",
    ]);
    const timers = await runInDurableObject(stub, (_instance, durableState) =>
      durableState.storage.sql
        .exec<{ kind: string; fire_at: number }>(
          "SELECT kind,fire_at FROM timers WHERE kind IN ('bot','decision')",
        )
        .toArray(),
    );
    // The bot no longer plays this turn: Sam gets a whole decision window.
    expect(timers.map((timer) => timer.kind)).toEqual(["decision"]);
    expect(timers[0].fire_at).toBeGreaterThanOrEqual(before + 30_000);
    expect((await lobbyOf(host.roomCode)).seats[1]).toMatchObject({
      name: "Sam",
      control: "human",
      controller: 0,
      online: true,
    });
    hostSocket.send({
      type: "intent",
      id: "sam-rolls",
      atSeq: handed.toSeq,
      action: { type: "Roll" },
      seat: 1,
    });
    expect(await answer(hostSocket, "sam-rolls")).toBe("ack");
  });

  it.each(["this", "the previous"])(
    "plays a second match after the lobby in a room created by %s build",
    async (build) => {
      const host = await create();
      const inbox = await connect(host);
      await inbox.next("welcome");
      const stub = env.GAME_ROOM.getByName(host.roomCode);
      if (build === "the previous") {
        await runInDurableObject(stub, (_instance, durableState) => {
          const { sql } = durableState.storage;
          const tables = sql
            .exec<{ name: string; sql: string }>(
              "SELECT name,sql FROM sqlite_master WHERE sql LIKE '%WITHOUT ROWID'",
            )
            .toArray();
          expect(tables.map(({ name }) => name).sort()).toEqual([
            "commands",
            "devices",
            "members",
            "screens",
            "timers",
          ]);
          for (const table of tables) {
            const rows = sql.exec(`SELECT * FROM ${table.name}`).toArray();
            sql.exec(`DROP TABLE ${table.name}`);
            sql.exec(table.sql.replace(" WITHOUT ROWID", ""));
            for (const row of rows) {
              const values = Object.values(row);
              sql.exec(
                `INSERT INTO ${table.name} VALUES(${values.map(() => "?")})`,
                ...values,
              );
            }
          }
        });
        await evictDurableObject(stub);
      }
      const rows = (table: string) =>
        runInDurableObject(stub, (_instance, durableState) =>
          durableState.storage.sql.exec(`SELECT * FROM ${table}`).toArray(),
        );
      for (let match = 0; match < 2; match += 1) {
        expect(
          await roomOp(inbox, "start", { type: "start", fillBots: true }),
        ).toBe("ack");
        const started = await eventsWith(inbox, "GameCreated");
        expect(started.fromSeq).toBe(1);
        expect(started.events[0].type).toBe("GameCreated");
        const opening = await runInDurableObject(
          stub,
          async (instance, durableState) => {
            const state = JSON.parse(
              durableState.storage.sql
                .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
                .toArray()[0].json,
            ) as GameState;
            const room = instance as unknown as {
              beginDice(
                seat: Seat,
                action: { type: "Roll" },
                intentId: string,
                atSeq: number,
              ): Promise<void>;
            };
            await room.beginDice(
              state.activeSeat,
              { type: "Roll" },
              "roll",
              started.toSeq,
            );
            return state;
          },
        );
        const rolled = await eventsWith(inbox, "DiceRolled");
        expect(rolled.fromSeq).toBe(started.toSeq + 1);
        // Nothing of the match before is left in what a device catches up on.
        await evictDurableObject(stub);
        inbox.send({ type: "sync", lastSeq: 0 });
        const welcome = await inbox.next("welcome");
        expect(welcome.seq).toBe(rolled.toSeq);
        expect(welcome.randomness?.proof).toEqual(rolled.proofs?.[0].proof);
        expect((await inbox.next("events")).events).toEqual([
          ...started.events,
          ...rolled.events,
        ]);
        expect(await rows("events")).toHaveLength(2);
        // The answer is kept with its events, the leader's order has none.
        expect((await rows("events"))[1].json).toMatch(
          new RegExp(`^{"command":"${opening.activeSeat}:roll","events":`),
        );
        expect(await rows("commands")).toEqual(
          [...(match ? ["return"] : []), "start"].map((id) => ({
            seat: host.seat,
            id,
          })),
        );
        if (match === 1) break;

        // A long match: going back costs the same handful of rows.
        const written = await runInDurableObject(
          stub,
          async (instance, durableState) => {
            const { sql } = durableState.storage;
            for (let seq = 1_001; seq <= 1_300; seq += 1)
              sql.exec("INSERT INTO events(seq,json) VALUES(?,'{}')", seq);
            const exec = sql.exec.bind(sql);
            const cursors: SqlStorageCursor<Record<string, SqlStorageValue>>[] =
              [];
            const spy = vi
              .spyOn(sql, "exec")
              .mockImplementation(
                <T extends Record<string, SqlStorageValue>>(
                  query: string,
                  ...bindings: SqlStorageValue[]
                ) => {
                  const cursor = exec<T>(query, ...bindings);
                  cursors.push(cursor);
                  return cursor;
                },
              );
            const room = instance as unknown as {
              webSocketMessage(socket: WebSocket, frame: string): Promise<void>;
            };
            await room.webSocketMessage(
              durableState.getWebSockets()[0],
              JSON.stringify({
                type: "lobby",
                id: "return",
                op: { type: "return-to-lobby" },
              }),
            );
            spy.mockRestore();
            return cursors.reduce(
              (sum, { rowsWritten }) => sum + rowsWritten,
              0,
            );
          },
        );
        expect(written).toBeLessThan(30);
        expect(await answer(inbox, "return")).toBe("ack");
        const lobby = await inbox.next("welcome");
        expect(lobby).toMatchObject({
          seq: 0,
          snapshot: null,
          randomness: null,
        });
        expect(await rows("events")).toEqual([]);
        expect(await rows("commands")).toEqual([
          { seat: host.seat, id: "return" },
        ]);
        await evictDurableObject(stub);
      }
    },
  );

  it("gives a room saved before the waiting room its new tables when it wakes", async () => {
    const host = await create();
    const stub = env.GAME_ROOM.getByName(host.roomCode);
    // A room created by the previous build has neither people table.
    await runInDurableObject(stub, (_instance, durableState) => {
      durableState.storage.sql.exec("DROP TABLE members");
      durableState.storage.sql.exec("DROP TABLE local_seats");
    });
    await evictDurableObject(stub);
    expect(await lobbyOf(host.roomCode)).toMatchObject({
      hostSeat: 0,
      locked: false,
      waiting: [],
    });
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock", { type: "lock", locked: true }),
    ).toBe("ack");
    expect((await join(host.roomCode, "Bo")).seat).toBeNull();
    expect(
      await roomOp(hostSocket, "sam", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.waiting.map((member) => member.name)).toEqual(["Bo"]);
    expect(lobby.seats[1]).toMatchObject({ name: "Sam", controller: 0 });
  });

  it("hands the leader role to another person, who then runs the room", async () => {
    const host = await create();
    const bo = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const boSocket = await connect(bo);
    await hostSocket.next("welcome");
    await boSocket.next("welcome");
    expect(
      await roomOp(boSocket, "bo-lock", { type: "lock", locked: true }),
    ).toBe("host-only");
    // Only another person with a device of their own can lead.
    expect(
      await roomOp(hostSocket, "self", { type: "transfer-host", seat: 0 }),
    ).toBe("not-transferable");
    expect(
      await roomOp(hostSocket, "empty", { type: "transfer-host", seat: 2 }),
    ).toBe("not-transferable");
    expect(await roomOp(hostSocket, "bot", { type: "add-bot", seat: 2 })).toBe(
      "ack",
    );
    expect(
      await roomOp(hostSocket, "to-bot", { type: "transfer-host", seat: 2 }),
    ).toBe("not-transferable");
    expect(
      await roomOp(hostSocket, "to-bo", { type: "transfer-host", seat: 1 }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).hostSeat).toBe(1);
    expect(
      await roomOp(hostSocket, "old-start", {
        type: "start",
        fillBots: false,
      }),
    ).toBe("host-only");
    expect(
      await roomOp(boSocket, "start", { type: "start", fillBots: false }),
    ).toBe("ack");
    // The role carries into the match: only the leader can end it.
    expect(
      await roomOp(hostSocket, "old-return", { type: "return-to-lobby" }),
    ).toBe("host-only");
    expect(
      await roomOp(boSocket, "back", { type: "transfer-host", seat: 0 }),
    ).toBe("ack");
    expect(await lobbyOf(host.roomCode)).toMatchObject({
      hostSeat: 0,
      status: "playing",
    });
  });

  it("holds newcomers to a locked room until the leader admits or turns them away", async () => {
    const host = await create(undefined, 2);
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "lock", { type: "lock", locked: true }),
    ).toBe("ack");
    const bo = await join(host.roomCode, "Bo");
    expect(bo.seat).toBeNull();
    let lobby = await lobbyOf(host.roomCode);
    expect(lobby.locked).toBe(true);
    expect(lobby.waiting).toEqual([
      {
        id: expect.any(String),
        name: "Bo",
        approved: false,
        online: false,
        wants: null,
      },
    ]);
    const boSocket = await connect(bo);
    const waiting = await boSocket.next("welcome");
    expect(waiting.you).toEqual({ seat: null, member: lobby.waiting[0].id });
    expect(
      await roomOp(boSocket, "self-admit", {
        type: "admit",
        member: lobby.waiting[0].id,
      }),
    ).toBe("not-seated");
    expect(
      await roomOp(hostSocket, "admit", {
        type: "admit",
        member: lobby.waiting[0].id,
      }),
    ).toBe("ack");
    // An open place comes before a bot's.
    expect((await boSocket.next("welcome")).you).toEqual({
      seat: 3,
      member: null,
    });
    lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[3]).toMatchObject({
      name: "Bo",
      control: "human",
      online: true,
    });
    expect(lobby.waiting).toEqual([]);

    // Turned away: the socket closes and the capability stops working.
    const cam = await join(host.roomCode, "Cam");
    const camSocket = await connect(cam);
    const camWaiting = await camSocket.next("welcome");
    const closed = new Promise<number>((resolve) =>
      camSocket.socket.addEventListener("close", (event) =>
        resolve(event.code),
      ),
    );
    expect(
      await roomOp(hostSocket, "deny", {
        type: "deny",
        member: camWaiting.you.member,
      }),
    ).toBe("ack");
    expect(await closed).toBe(4003);
    expect((await leave(cam)).status).toBe(401);
    // A page that missed it hears the same answer when it connects again.
    expect(await waitForClose(await connect(cam))).toEqual({
      code: 4003,
      reason: "Not admitted",
    });

    // Opening the door admits whoever still waited at it.
    const dee = await join(host.roomCode, "Dee");
    const deeSocket = await connect(dee);
    await deeSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "unlock", { type: "lock", locked: false }),
    ).toBe("ack");
    expect((await deeSocket.next("welcome")).you.seat).toBe(4);
    lobby = await lobbyOf(host.roomCode);
    expect(lobby.locked).toBe(false);
    expect(lobby.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ["Alex", "human"],
      [botName, "bot"],
      [botName, "bot"],
      ["Bo", "human"],
      ["Dee", "human"],
      ...openPlaces(3),
    ]);
  });

  it("lets a late arrival watch, take a bot's place, and seats the rest for the next game", async () => {
    const host = await create();
    const bo = await join(host.roomCode, "Bo");
    const hostSocket = await connect(host);
    const boSocket = await connect(bo);
    await hostSocket.next("welcome");
    await boSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: true }),
    ).toBe("ack");
    await hostSocket.next("events");
    const late = await join(host.roomCode, "Late");
    expect(late.seat).toBeNull();
    const lateSocket = await connect(late);
    const watching = await lateSocket.next("welcome");
    expect(watching.snapshot?.players).toHaveLength(4);
    const member = watching.you.member;
    expect(watching.you.seat).toBeNull();
    expect(member).toMatch(/^[a-f0-9]{16}$/);
    lateSocket.send({
      type: "intent",
      id: "peek",
      atSeq: watching.seq,
      action: { type: "Roll" },
    });
    expect(await answer(lateSocket, "peek")).toBe("not-seated");
    const next = await join(host.roomCode, "Next");
    const nextSocket = await connect(next);
    await nextSocket.next("welcome");

    // Only the leader hands out a place, and never one whose player is there.
    expect(
      await roomOp(boSocket, "bo-replace", {
        type: "replace-bot",
        member,
        seat: 2,
      }),
    ).toBe("host-only");
    expect(
      await roomOp(hostSocket, "human", {
        type: "replace-bot",
        member,
        seat: 1,
      }),
    ).toBe("player-present");
    expect(
      await roomOp(hostSocket, "nobody", {
        type: "replace-bot",
        member: "0000000000000000",
        seat: 2,
      }),
    ).toBe("member-not-found");
    expect(
      await roomOp(hostSocket, "replace", {
        type: "replace-bot",
        member,
        seat: 2,
      }),
    ).toBe("ack");
    const handed = await eventsWith(boSocket, "PlayerControlChanged");
    expect(handed.events).toContainEqual({
      type: "PlayerControlChanged",
      seat: 2,
      control: "human",
      name: "Late",
    });
    // The same socket is welcomed again, now in the bot's old seat.
    const seated = await lateSocket.next("welcome");
    expect(seated.you).toEqual({ seat: 2, member: null });
    expect(
      seated.snapshot?.players.find((player) => player.seat === 2),
    ).toMatchObject({ name: "Late", control: "human" });
    let lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats[2]).toMatchObject({
      name: "Late",
      control: "human",
      online: true,
    });
    expect(lobby.waiting.map((entry) => entry.name)).toEqual(["Next"]);

    // Back to the lobby: the match is discarded, places and bots remain, and
    // whoever waited takes the next open place.
    expect(
      await roomOp(boSocket, "bo-return", { type: "return-to-lobby" }),
    ).toBe("host-only");
    expect(
      await roomOp(hostSocket, "return", { type: "return-to-lobby" }),
    ).toBe("ack");
    for (const inbox of [hostSocket, boSocket, lateSocket]) {
      const back = await inbox.next("welcome");
      expect(back).toMatchObject({ seq: 0, snapshot: null });
      expect(back.lobby.status).toBe("lobby");
    }
    expect((await nextSocket.next("welcome")).you).toEqual({
      seat: 4,
      member: null,
    });
    lobby = await lobbyOf(host.roomCode);
    expect(lobby.status).toBe("lobby");
    expect(lobby.waiting).toEqual([]);
    expect(lobby.seats.map((seat) => [seat.name, seat.control])).toEqual([
      ["Alex", "human"],
      ["Bo", "human"],
      ["Late", "human"],
      [botName, "bot"],
      ["Next", "human"],
      ...openPlaces(3),
    ]);
    const storage = await runInDurableObject(
      env.GAME_ROOM.getByName(host.roomCode),
      (_instance, durableState) => {
        const sql = durableState.storage.sql;
        return {
          state: sql.exec("SELECT id FROM state").toArray().length,
          events: sql.exec("SELECT seq FROM events").toArray().length,
          timers: sql
            .exec<{ kind: string }>("SELECT kind FROM timers")
            .toArray()
            .map((timer) => timer.kind),
        };
      },
    );
    expect(storage).toEqual({ state: 0, events: 0, timers: ["cleanup"] });
    expect(
      await roomOp(hostSocket, "again", { type: "start", fillBots: false }),
    ).toBe("ack");
    const again = await eventsWith(hostSocket, "GameCreated");
    const created = again.events.find((event) => event.type === "GameCreated");
    expect(again.fromSeq).toBe(1);
    expect(
      created?.type === "GameCreated" &&
        created.state.players.map((player) => player.name),
    ).toEqual(["Alex", "Bo", "Late", lobby.seats[3].name, "Next"]);
  });

  it("seats a player who shares a device and lets only that device act for them", async () => {
    const host = await create();
    const hostSocket = await connect(host);
    await hostSocket.next("welcome");
    expect(
      await roomOp(hostSocket, "sam", {
        type: "add-local",
        seat: 1,
        name: "Sam",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[1]).toEqual({
      seat: 1,
      name: "Sam",
      pawn: "balloon",
      control: "human",
      online: true,
      controller: 0,
    });
    for (const seat of [0, 1])
      expect(
        await roomOp(hostSocket, `taken-${seat}`, {
          type: "add-local",
          seat,
          name: "Twin",
        }),
      ).toBe("seat-taken");
    const bo = await join(host.roomCode, "Bo");
    expect(bo.seat).toBe(2);
    const boSocket = await connect(bo);
    await boSocket.next("welcome");
    // Any player may seat someone at their own screen; only that screen or
    // the leader removes them.
    expect(
      await roomOp(boSocket, "not-mine", { type: "remove-local", seat: 1 }),
    ).toBe("host-only");
    expect(
      await roomOp(boSocket, "kim", {
        type: "add-local",
        seat: 3,
        name: "Kim",
      }),
    ).toBe("ack");
    expect((await lobbyOf(host.roomCode)).seats[3].controller).toBe(2);
    expect(
      await roomOp(hostSocket, "drop-kim", { type: "remove-local", seat: 3 }),
    ).toBe("ack");
    expect(
      await roomOp(hostSocket, "not-local", { type: "remove-local", seat: 2 }),
    ).toBe("not-local");
    expect(
      await roomOp(hostSocket, "lead-sam", { type: "transfer-host", seat: 1 }),
    ).toBe("not-transferable");
    expect(
      await roomOp(hostSocket, "start", { type: "start", fillBots: false }),
    ).toBe("ack");
    const started = await hostSocket.next("events");
    const created = started.events.find(
      (event) => event.type === "GameCreated",
    );
    if (created?.type !== "GameCreated")
      throw new Error("GameCreated expected");
    expect(
      created.state.players.map((player) => [player.name, player.control]),
    ).toEqual([
      ["Alex", "human"],
      ["Sam", "human"],
      ["Bo", "human"],
    ]);
    const state = started.events.reduce(applyEvent, created.state);
    // The host's screen may act for Sam; Bo's screen may not.
    boSocket.send({
      type: "intent",
      id: "steal",
      atSeq: started.toSeq,
      action: { type: "Roll" },
      seat: 1,
    });
    expect(await answer(boSocket, "steal")).toBe("not-your-seat");
    hostSocket.send({
      type: "intent",
      id: "sam-roll",
      atSeq: started.toSeq,
      action: { type: "Roll" },
      seat: 1,
    });
    expect(await answer(hostSocket, "sam-roll")).toBe(
      state.activeSeat === 1 ? "ack" : "not-your-turn",
    );
    // Sam leaves with the screen Sam shares, so both seats get their grace.
    await closeInbox(hostSocket);
    const lobby = await lobbyOf(host.roomCode);
    expect(lobby.seats.map((seat) => seat.online)).toEqual([
      false,
      false,
      true,
      ...Array.from({ length: 5 }, () => false),
    ]);
    const timers = await runInDurableObject(
      env.GAME_ROOM.getByName(host.roomCode),
      (_instance, durableState) =>
        durableState.storage.sql
          .exec<{ kind: string }>(
            "SELECT kind FROM timers WHERE kind LIKE 'grace:%' ORDER BY kind",
          )
          .toArray()
          .map((timer) => timer.kind),
    );
    expect(timers).toEqual(["grace:0", "grace:1"]);
  });
});
