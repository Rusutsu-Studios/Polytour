import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAWNS } from "../src/shared/board/index.js";
import type { GameState, Seat } from "../src/shared/engine/index.js";
import type {
  LobbyState,
  RoomCredentials,
  ServerMessage,
} from "../src/shared/protocol/index.js";
import {
  LONGEST_MATCH_MINUTES,
  NOT_ADMITTED_CODE,
  REMOVED_REASON,
  RoomConfigSchema,
} from "../src/shared/protocol/index.js";
import { CHANGE_LIMITS } from "../src/worker/change-allowance.js";

const origin = "https://example.test";
const DAY = 86_400_000;
const sockets: WebSocket[] = [];

class Inbox {
  readonly messages: ServerMessage[] = [];
  readonly closed: Promise<{ code: number; reason: string }>;
  readonly socket: WebSocket;
  private waiters: (() => void)[] = [];
  private ended: string | null = null;
  constructor(socket: WebSocket) {
    this.socket = socket;
    this.closed = new Promise((resolve) =>
      socket.addEventListener("close", ({ code, reason }) => {
        resolve({ code, reason });
        this.ended = reason || String(code);
        for (const wake of this.waiters.splice(0)) wake();
      }),
    );
    socket.addEventListener("message", (event) => {
      this.messages.push(JSON.parse(String(event.data)) as ServerMessage);
      for (const wake of this.waiters.splice(0)) wake();
    });
    socket.accept();
    sockets.push(socket);
  }
  send(message: unknown): void {
    this.socket.send(JSON.stringify(message));
  }
  async find<T extends ServerMessage>(
    test: (message: ServerMessage) => message is T,
  ): Promise<T> {
    for (;;) {
      const index = this.messages.findIndex(test);
      if (index >= 0) return this.messages.splice(index, 1)[0] as T;
      if (this.ended !== null)
        throw new Error(`Closed before the answer: ${this.ended}`);
      await new Promise<void>((resolve) => this.waiters.push(resolve));
    }
  }
  next<T extends ServerMessage["type"]>(type: T) {
    return this.find(
      (message): message is Extract<ServerMessage, { type: T }> =>
        message.type === type,
    );
  }
  async sync(lastSeq: number | null = null) {
    this.send({ type: "sync", lastSeq });
    return this.next("welcome");
  }
  /** "ack", or why the room refused this operation. */
  async op(op: Record<string, unknown>, id = crypto.randomUUID()) {
    this.send({ type: "lobby", id, op });
    const reply = await this.find(
      (
        message,
      ): message is Extract<ServerMessage, { type: "ack" | "reject" }> =>
        (message.type === "ack" || message.type === "reject") &&
        message.id === id,
    );
    return reply.type === "reject" ? reply.reason : "ack";
  }
  /** What arrived so far, once everything the room already sent is here. */
  async settled(type: ServerMessage["type"]) {
    this.send({ type: "ping", t: 1 });
    await this.next("pong");
    return this.messages.splice(0).filter((message) => message.type === type);
  }
}

function post(path: string, body: unknown) {
  return exports.default.fetch(
    new Request(`${origin}/api/rooms${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
async function create(options: Record<string, unknown> = {}) {
  const response = await post("", { name: "Alex", ...options });
  expect(response.status).toBe(201);
  return response.json<RoomCredentials>();
}
async function join(code: string, name: string) {
  const response = await post(`/${code}/join`, { name });
  expect(response.status).toBe(200);
  return response.json<RoomCredentials>();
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
async function connect(credentials: RoomCredentials) {
  const response = await reach(credentials);
  expect(response.status).toBe(101);
  if (!response.webSocket) throw new Error("Socket expected");
  const inbox = new Inbox(response.webSocket);
  await inbox.sync();
  return inbox;
}
async function arrive(code: string, name: string) {
  const credentials = await join(code, name);
  return { credentials, inbox: await connect(credentials) };
}
/** What a connection that is only there to say goodbye answers. */
async function farewell(credentials: RoomCredentials) {
  const response = await reach(credentials);
  expect(response.status).toBe(101);
  if (!response.webSocket) throw new Error("Socket expected");
  const inbox = new Inbox(response.webSocket);
  // The room may sleep before the first message arrives.
  await evictDurableObject(roomOf(credentials.roomCode));
  inbox.send({ type: "sync", lastSeq: null });
  const closed = await inbox.closed;
  expect(inbox.messages).toEqual([]);
  return closed;
}
async function drop(inbox: Inbox): Promise<void> {
  inbox.socket.close(1000);
  await inbox.closed;
}
const roomOf = (code: string) => env.GAME_ROOM.getByName(code);
const lobbyOf = (code: string): Promise<LobbyState> =>
  runInDurableObject(roomOf(code), (instance) =>
    (instance as unknown as { lobby(): LobbyState }).lobby(),
  );
const places = async (code: string) =>
  (await lobbyOf(code)).seats.map((entry) => entry.control && entry.name);
const waiting = async (code: string) =>
  (await lobbyOf(code)).waiting.map((entry) => entry.name);
/** Everything the room keeps. */
function stored(code: string) {
  return runInDurableObject(roomOf(code), (_instance, durable) =>
    Object.fromEntries(
      [
        "meta",
        "seats",
        "local_seats",
        "members",
        "commands",
        "timers",
        "state",
        "events",
      ].map((table) => [
        table,
        durable.storage.sql.exec(`SELECT * FROM ${table}`).toArray(),
      ]),
    ),
  );
}
function run(code: string, sql: string, ...values: (string | number)[]) {
  return runInDurableObject(roomOf(code), (_instance, durable) =>
    durable.storage.sql.exec(sql, ...values).toArray(),
  );
}
async function meta<T>(code: string, key: string): Promise<T | null> {
  const [row] = await run(code, "SELECT v FROM meta WHERE k=?", key);
  return row ? (JSON.parse(String(row.v)) as T) : null;
}
/** Lets this much time go by for what people may still change. */
async function rest(code: string, milliseconds: number): Promise<void> {
  const saved = await meta<Record<string, number>>(code, "allowances");
  await run(
    code,
    "UPDATE meta SET v=? WHERE k='allowances'",
    JSON.stringify(
      Object.fromEntries(
        Object.entries(saved ?? {}).map(([key, at]) => [
          key,
          at - milliseconds,
        ]),
      ),
    ),
  );
}
const timers = async (code: string) =>
  Object.fromEntries(
    (await run(code, "SELECT kind,fire_at FROM timers")).map((row) => [
      String(row.kind),
      Number(row.fire_at),
    ]),
  );
/** Two figurines nobody else has, in turn. */
const pawn = (seat: Seat, count: number) => ({
  type: "choose-pawn",
  seat,
  pawn: PAWNS[8 + (count % 2)],
});
const config = (options: Record<string, unknown> = {}) =>
  RoomConfigSchema.parse(options);

beforeEach(() => {
  vi.spyOn(env.ROOM_CREATION_RATE_LIMIT, "limit").mockResolvedValue({
    success: true,
  });
});
afterEach(() => {
  for (const socket of sockets.splice(0)) socket.close(1000);
  vi.restoreAllMocks();
});

describe("What people change in a room", () => {
  it("answers a choice the room already has without storing or announcing it", async () => {
    const host = await create({ bots: 1 });
    const code = host.roomCode;
    const alex = await connect(host);
    const bo = (await arrive(code, "Bo")).inbox;
    const level = { type: "bot-difficulty", seat: 1, difficulty: "hard" };
    expect(await alex.op(level)).toBe("ack");
    await bo.settled("lobby");
    const before = await stored(code);
    for (const op of [
      { type: "settings", config: config() },
      { type: "lock", locked: false },
      level,
    ])
      expect(await alex.op(op)).toBe("ack");
    expect(await stored(code)).toEqual(before);
    expect(await bo.settled("lobby")).toEqual([]);

    const pick = pawn(0, 1);
    expect(await alex.op(pick)).toBe("ack");
    const picked = await stored(code);
    await bo.settled("lobby");
    expect(await alex.op(pick)).toBe("ack");
    expect(await stored(code)).toEqual(picked);
    expect(await bo.settled("lobby")).toEqual([]);

    await alex.op({ type: "start", fillBots: false });
    const cam = (await arrive(code, "Cam")).inbox;
    const bot = (await lobbyOf(code)).seats.find(
      (entry) => entry.control === "bot",
    )?.seat;
    const claim = { type: "claim-seat", seat: bot };
    expect(await cam.op(claim)).toBe("ack");
    const claimed = await stored(code);
    await bo.settled("lobby");
    expect(await cam.op(claim)).toBe("ack");
    expect(await stored(code)).toEqual(claimed);
    expect(await bo.settled("lobby")).toEqual([]);
    expect(await cam.op({ type: "claim-seat", seat: null })).toBe("ack");
    expect((await lobbyOf(code)).waiting[0].wants).toBeNull();
  }, 20_000);

  it("asks one device to slow down, whatever its connection, and nobody else", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    const bo = await arrive(code, "Bo");
    const cam = (await arrive(code, "Cam")).inbox;
    const { burst, every } = CHANGE_LIMITS.device;
    for (let count = 0; count < burst; count++) {
      // One connection may not send this many messages at once.
      if (count === burst / 2) bo.inbox = await connect(bo.credentials);
      expect(await bo.inbox.op(pawn(1, count))).toBe("ack");
    }
    await cam.settled("lobby");
    const before = await stored(code);
    expect(await bo.inbox.op(pawn(1, burst))).toBe("rate-limited");
    expect(await stored(code)).toEqual(before);
    expect(await cam.settled("lobby")).toEqual([]);
    // The connection stays, and a new one or a sleep changes nothing.
    expect(bo.inbox.socket.readyState).toBe(WebSocket.OPEN);
    await drop(bo.inbox);
    const again = await connect(bo.credentials);
    expect(await again.op(pawn(1, burst))).toBe("rate-limited");
    await evictDurableObject(roomOf(code));
    expect(await again.op(pawn(1, burst))).toBe("rate-limited");
    expect(
      await cam.op({ type: "choose-pawn", seat: 2, pawn: PAWNS[10] }),
    ).toBe("ack");
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    await rest(code, every);
    expect(await again.op(pawn(1, burst))).toBe("ack");
    expect(await again.op(pawn(1, burst + 1))).toBe("rate-limited");
  }, 20_000);

  it("never holds up a leader who fills the table, or eight people who choose", async () => {
    const alex = await connect(await create());
    for (const seat of [1, 2, 3, 4, 5, 6, 7]) {
      expect(await alex.op({ type: "add-bot", seat })).toBe("ack");
      for (const difficulty of ["hard", "easy"])
        expect(
          await alex.op({ type: "bot-difficulty", seat, difficulty }),
        ).toBe("ack");
    }
    for (const lineMonopoly of [false, true])
      expect(
        await alex.op({ type: "settings", config: config({ lineMonopoly }) }),
      ).toBe("ack");
    expect(await alex.op({ type: "start", fillBots: true })).toBe("ack");

    const table = await create();
    const people = [await connect(table)];
    for (const name of ["Bo", "Cam", "Dee", "Eve", "Fay", "Gus", "Hal"])
      people.push((await arrive(table.roomCode, name)).inbox);
    for (let round = 0; round < 4; round++)
      for (const [seat, person] of people.entries()) {
        // Everyone moves on to the figurine after their neighbour's.
        const free = PAWNS.filter((_pawn, index) => index % 8 === seat);
        const answer = await person.op({
          type: "choose-pawn",
          seat,
          pawn: free[round % free.length],
        });
        expect(["ack", "pawn-taken"]).toContain(answer);
      }
    expect(await people[0].op({ type: "start", fillBots: false })).toBe("ack");
  }, 20_000);

  it("does not count the moves of a match", async () => {
    const host = await create({ bots: 1 });
    const code = host.roomCode;
    const alex = await connect(host);
    expect(await alex.op({ type: "start", fillBots: false })).toBe("ack");
    const before = await meta(code, "allowances");
    await run(
      code,
      "UPDATE state SET json=json_set(json,'$.activeSeat',0,'$.pending',json(?))",
      JSON.stringify({ kind: "roll", seat: 0, deadline: Date.now() + 30_000 }),
    );
    const { seq } = await alex.sync();
    alex.send({
      type: "intent",
      id: "roll",
      atSeq: seq,
      action: { type: "Roll" },
    });
    await alex.next("ack");
    expect(await meta(code, "allowances")).toEqual(before);
  });
});

describe("Asking for the state again", () => {
  it("tells the others about an arrival only, and always answers", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    await alex.settled("lobby");
    const bo = (await arrive(code, "Bo")).inbox;
    const news = await alex.settled("lobby");
    expect(news.length).toBeGreaterThan(0);
    const again = await bo.sync();
    expect(again.you.seat).toBe(1);
    expect(again.lobby.seats[1].name).toBe("Bo");
    expect(await alex.settled("lobby")).toEqual([]);
    bo.send({ type: "sync", lastSeq: null });
    await bo.next("welcome");
    expect(await alex.settled("presence")).toEqual([]);
  });

  it("sends past events again every few seconds, and the state itself in between", async () => {
    const host = await create({ bots: 1 });
    const code = host.roomCode;
    const alex = await connect(host);
    expect(await alex.op({ type: "start", fillBots: false })).toBe("ack");
    const { seq } = await alex.sync();
    expect(seq).toBeGreaterThan(0);
    const first = await alex.sync(0);
    expect(first.snapshot).toBeNull();
    // A second screen of the same person shares the pause.
    const second = await connect(host);
    for (const inbox of [alex, second]) {
      const soon = await inbox.sync(0);
      expect(soon.snapshot).not.toBeNull();
      expect(soon.seq).toBe(seq);
    }
    // Nothing was missed: there is nothing to send again.
    expect((await alex.sync(seq)).snapshot).toBeNull();
    await runInDurableObject(roomOf(code), (instance) => {
      const { replayedAt } = instance as unknown as {
        replayedAt: Map<string, number>;
      };
      for (const [person, at] of replayedAt) replayedAt.set(person, at - 5_000);
    });
    expect((await second.sync(0)).snapshot).toBeNull();
  }, 20_000);
});

describe("The leader removes someone from the lobby", () => {
  it("frees every place of that device, locks the room and closes its screens", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    const bo = await arrive(code, "Bo");
    const cam = (await arrive(code, "Cam")).inbox;
    expect(await bo.inbox.op({ type: "add-local", seat: 5, name: "Zoe" })).toBe(
      "ack",
    );
    expect(await alex.op({ type: "add-bot", seat: 3 })).toBe("ack");
    const screen = await connect(bo.credentials);
    await cam.settled("lobby");

    // Not the leader's own place, a bot, a shared screen or an open place.
    for (const seat of [0, 3, 5, 6])
      expect(await alex.op({ type: "remove-player", seat })).toBe(
        "not-removable",
      );
    expect(await cam.op({ type: "remove-player", seat: 1 })).toBe("host-only");
    expect(await places(code)).toContain("Bo");

    expect(await alex.op({ type: "remove-player", seat: 1 }, "out")).toBe(
      "ack",
    );
    for (const inbox of [bo.inbox, screen])
      expect(await inbox.closed).toEqual({
        code: NOT_ADMITTED_CODE,
        reason: REMOVED_REASON,
      });
    const lobby = await lobbyOf(code);
    expect(lobby).toMatchObject({ hostSeat: 0, locked: true });
    expect(await places(code)).toEqual([
      "Alex",
      null,
      "Cam",
      expect.any(String),
      null,
      null,
      null,
      null,
    ]);
    expect((await cam.settled("lobby")).at(-1)).toMatchObject({
      lobby: { locked: true },
    });
    expect(Object.keys(await timers(code))).toEqual(["cleanup"]);
    // The same request sent twice is still one removal.
    expect(await alex.op({ type: "remove-player", seat: 1 }, "out")).toBe(
      "duplicate",
    );
    // With the code they ask like anybody else, and the leader decides.
    const back = await arrive(code, "Bo");
    expect(await waiting(code)).toEqual(["Bo"]);
    expect(await places(code)).not.toContain("Bo");
    expect(back.inbox.socket.readyState).toBe(WebSocket.OPEN);
  }, 20_000);

  it("tells someone who was offline as soon as they come back", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    const bo = await arrive(code, "Bo");
    await drop(bo.inbox);
    expect(await alex.op({ type: "remove-player", seat: 1 })).toBe("ack");
    const removed = { code: NOT_ADMITTED_CODE, reason: REMOVED_REASON };
    expect(await farewell(bo.credentials)).toEqual(removed);
    expect(await places(code)).not.toContain("Bo");

    // The room is locked now. The same goes for someone turned away at the door.
    const cam = await arrive(code, "Cam");
    await drop(cam.inbox);
    const [{ id }] = (await lobbyOf(code)).waiting;
    expect(await alex.op({ type: "deny", member: id })).toBe("ack");
    expect(await farewell(cam.credentials)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: "Not admitted",
    });

    // Coming back with the code is a new start, whatever the old page hears.
    const back = await arrive(code, "Bo");
    expect(await alex.op({ type: "lock", locked: false })).toBe("ack");
    expect(await farewell(bo.credentials)).toEqual(removed);
    expect((await lobbyOf(code)).seats[1]).toMatchObject({
      name: "Bo",
      online: true,
    });
    expect(back.inbox.socket.readyState).toBe(WebSocket.OPEN);
    // Nobody else learns anything, and the room forgets it all when it goes.
    const stranger = { ...bo.credentials, token: "0".repeat(64) };
    expect((await reach(stranger)).status).toBe(401);
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind='cleanup'");
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
    expect((await reach(bo.credentials)).status).toBe(401);
  }, 20_000);

  it("remembers only the last people who were sent away", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    const bo = await arrive(code, "Bo");
    await drop(bo.inbox);
    for (let count = 0; count < 40; count++)
      await run(
        code,
        "INSERT INTO meta(k,v) VALUES(?,?)",
        `removed:${count}`,
        JSON.stringify(REMOVED_REASON),
      );
    expect(await alex.op({ type: "remove-player", seat: 1 })).toBe("ack");
    const kept = await run(code, "SELECT k FROM meta WHERE k LIKE 'removed:%'");
    expect(kept).toHaveLength(32);
    expect(kept).toContainEqual({ k: "removed:39" });
    expect(kept).not.toContainEqual({ k: "removed:0" });
    expect(await farewell(bo.credentials)).toMatchObject({
      reason: REMOVED_REASON,
    });
  }, 20_000);

  it("gives the free place to someone already accepted, and leaves a match alone", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    const bo = await arrive(code, "Bo");
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    const cam = (await arrive(code, "Cam")).inbox;
    // People hold every place: a bot would give up its own.
    for (const seat of [2, 3, 4, 5, 6, 7])
      expect(await alex.op({ type: "add-local", seat, name: `P${seat}` })).toBe(
        "ack",
      );
    const member = (await lobbyOf(code)).waiting[0].id;
    expect(await alex.op({ type: "admit", member })).toBe("ack");
    // The table is full: Cam is accepted and waits for a place.
    expect(await waiting(code)).toEqual(["Cam"]);
    const before = await stored(code);
    expect(await alex.op({ type: "admit", member })).toBe("ack");
    expect(await stored(code)).toEqual(before);
    expect(await alex.op({ type: "remove-player", seat: 1 })).toBe("ack");
    expect((await cam.next("welcome")).you.seat).toBe(1);
    expect(await bo.inbox.closed).toMatchObject({ code: NOT_ADMITTED_CODE });
    expect((await lobbyOf(code)).seats[1]).toMatchObject({
      name: "Cam",
      online: true,
    });
    expect(await alex.op({ type: "start", fillBots: false })).toBe("ack");
    const seat = (await lobbyOf(code)).seats.find(
      (entry) => entry.name === "Cam",
    )?.seat;
    expect(await alex.op({ type: "remove-player", seat })).toBe(
      "game-already-started",
    );
  }, 20_000);
});

describe("After a restart that dropped every connection", () => {
  /** A running match: Alex, Bo with Zoe on the same screen, Cam and a bot. */
  async function table(options: Record<string, unknown> = {}) {
    const host = await create(options);
    const code = host.roomCode;
    const alex = await connect(host);
    const bo = await arrive(code, "Bo");
    const cam = await arrive(code, "Cam");
    expect(await bo.inbox.op({ type: "add-local", seat: 3, name: "Zoe" })).toBe(
      "ack",
    );
    expect(await alex.op({ type: "add-bot", seat: 4 })).toBe("ack");
    expect(await alex.op({ type: "start", fillBots: false })).toBe("ack");
    return { code, host, bo: bo.credentials, cam: cam.credentials };
  }
  /** No close callback runs, so the room does not learn who was there. */
  async function restart(code: string): Promise<void> {
    await evictDurableObject(roomOf(code), { webSockets: "close" });
    expect(await graces(code)).toEqual([]);
  }
  const graces = async (code: string) =>
    Object.keys(await timers(code))
      .filter((kind) => kind.startsWith("grace:"))
      .sort();
  async function endGraces(code: string): Promise<void> {
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind LIKE 'grace:%'");
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
  }
  const absent = async (code: string) =>
    (await lobbyOf(code)).seats
      .filter((entry) => entry.absent)
      .map((entry) => entry.seat);

  it("counts whoever does not come back within a minute as gone", async () => {
    const { code, host, bo, cam } = await table();
    await restart(code);
    const before = Date.now();
    await connect(host);
    // Neither Alex, who is back, nor the bot.
    expect(await graces(code)).toEqual(["grace:1", "grace:2", "grace:3"]);
    const started = (await timers(code))["grace:2"];
    expect(started).toBeGreaterThanOrEqual(before + 60_000);
    // Bo is back in time, with everyone on that screen, and nothing changed.
    const back = await connect(bo);
    expect(await graces(code)).toEqual(["grace:2"]);
    // Other people coming back do not give Cam another minute.
    expect((await timers(code))["grace:2"]).toBe(started);
    await endGraces(code);
    expect(await absent(code)).toEqual([2]);
    expect(await lobbyOf(code)).toMatchObject({ hostSeat: 0 });
    expect((await lobbyOf(code)).seats[1]).toMatchObject({
      name: "Bo",
      online: true,
    });
    expect(back.socket.readyState).toBe(WebSocket.OPEN);
    // Someone who is gone does not get a second minute, but can still return.
    await connect(bo);
    expect(await graces(code)).toEqual([]);
    await connect(cam);
    expect(await absent(code)).toEqual([]);
  }, 20_000);

  it("passes the lead on when the leader does not come back", async () => {
    const { code, host, bo } = await table();
    await restart(code);
    await connect(bo);
    expect(await lobbyOf(code)).toMatchObject({ hostSeat: 0 });
    expect(await graces(code)).toEqual(["grace:0", "grace:2"]);
    await endGraces(code);
    expect(await lobbyOf(code)).toMatchObject({ hostSeat: 1 });

    // The results only wait for whoever leads now.
    await connect(host);
    await run(
      code,
      "UPDATE state SET json=json_set(json,'$.matchDeadline',1) WHERE id=1",
    );
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind='match-end'");
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
    expect(await lobbyOf(code)).toMatchObject({ status: "finished" });
    await restart(code);
    await connect(host);
    expect(Object.keys(await timers(code)).sort()).toEqual([
      "cleanup",
      "grace:1",
    ]);
    await endGraces(code);
    expect(await lobbyOf(code)).toMatchObject({ hostSeat: 0 });
    expect(Object.keys(await timers(code))).toEqual(["cleanup"]);
  }, 20_000);

  it("lets a room nobody comes back to fall asleep and expire", async () => {
    const { code } = await table({
      config: config({ timeLimitMinutes: null }),
    });
    await restart(code);
    const { state } = await stored(code);
    await run(code, "UPDATE timers SET fire_at=1");
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
    expect(Object.keys(await timers(code)).sort()).toEqual([
      "abandoned",
      "grace:0",
      "grace:1",
      "grace:2",
      "grace:3",
    ]);
    const { abandoned } = await timers(code);
    await endGraces(code);
    expect(await timers(code)).toEqual({ abandoned });
    const before = JSON.parse(String(state[0].json));
    const after = JSON.parse(String((await stored(code)).state[0].json));
    expect(after).toEqual({
      ...before,
      pause: expect.objectContaining({ kind: "paused", unattended: true }),
    });
    await run(code, "UPDATE timers SET fire_at=1");
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
    expect(
      await runInDurableObject(roomOf(code), (_instance, durable) =>
        durable.storage.getAlarm(),
      ),
    ).toBeNull();
  }, 20_000);

  it("keeps a pause for a week once everyone is gone, and leaves a lobby alone", async () => {
    const { code, host } = await table();
    await run(
      code,
      "UPDATE state SET json=json_set(json,'$.pause',json(?)) WHERE id=1",
      JSON.stringify({ kind: "paused", requestedBy: 0, startedAt: Date.now() }),
    );
    const paused = async () =>
      (
        await run(
          code,
          "SELECT json_extract(json,'$.pause.kind') AS kind FROM state",
        )
      )[0].kind;
    await restart(code);
    const alex = await connect(host);
    expect(Object.keys(await timers(code)).sort()).toEqual([
      "grace:1",
      "grace:2",
      "grace:3",
    ]);
    await endGraces(code);
    expect(await paused()).toBe("paused");
    await drop(alex);
    await vi.waitFor(async () =>
      expect(await graces(code)).toEqual(["grace:0"]),
    );
    const { abandoned } = await timers(code);
    expect(abandoned).toBeGreaterThan(Date.now() + 7 * DAY - 60_000);
    expect(abandoned).toBeLessThanOrEqual(Date.now() + 7 * DAY);
    await endGraces(code);
    expect(await paused()).toBe("paused");
    expect(await timers(code)).toEqual({ abandoned });
    // Whoever comes back finds the pause; the next departure starts a new week.
    await drop(await connect(host));
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("abandoned"),
    );
    expect(await paused()).toBe("paused");
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind='abandoned'");
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
    expect((await reach(host)).status).toBe(401);

    const lobby = await create();
    await connect(lobby);
    await arrive(lobby.roomCode, "Bo");
    await restart(lobby.roomCode);
    await connect(lobby);
    expect(Object.keys(await timers(lobby.roomCode))).toEqual(["cleanup"]);
    expect((await lobbyOf(lobby.roomCode)).seats[1].name).toBe("Bo");
  }, 20_000);
});

describe("Leaving a paused match on purpose", () => {
  const quit = ({ roomCode, token }: RoomCredentials) =>
    exports.default.fetch(
      new Request(`${origin}/api/rooms/${roomCode}/leave`, {
        method: "POST",
        headers: { Origin: origin, Authorization: `Bearer ${token}` },
      }),
    );
  const pausedMatch = async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    const { credentials: bo, inbox } = await arrive(code, "Bo");
    expect(await alex.op({ type: "start", fillBots: true })).toBe("ack");
    await run(
      code,
      "UPDATE state SET json=json_set(json,'$.pause',json(?)) WHERE id=1",
      JSON.stringify({ kind: "paused", requestedBy: 0, startedAt: Date.now() }),
    );
    return { code, host, alex, bo, inbox };
  };
  const pauseOf = async (code: string) =>
    (
      await run(
        code,
        "SELECT json_extract(json,'$.pause.kind') AS kind FROM state",
      )
    )[0].kind;
  const endGraces = async (code: string) => {
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind LIKE 'grace:%'");
    await runDurableObjectAlarm(roomOf(code));
  };

  it("keeps the pause for a week, even once every player chose to leave", async () => {
    const { code, host, bo } = await pausedMatch();
    expect((await quit(host)).status).toBe(200);
    expect((await quit(bo)).status).toBe(200);
    await endGraces(code);
    expect(await pauseOf(code)).toBe("paused");
    const { abandoned, ...others } = await timers(code);
    expect(others).toEqual({});
    expect(abandoned).toBeGreaterThan(Date.now() + 7 * DAY - 60_000);
    await connect(bo);
    expect(await pauseOf(code)).toBe("paused");
  }, 20_000);

  it("keeps the seat of a player who quits, and says so", async () => {
    const { code, host } = await pausedMatch();
    const left = await quit(host);
    expect(await left.json()).toEqual({ ok: true, seatKept: true });
    await endGraces(code);
    expect((await lobbyOf(code)).seats[0].absent).toBe(true);
    await connect(host);
    const seat = (await lobbyOf(code)).seats[0];
    expect(seat).toMatchObject({ name: "Alex", control: "human" });
    expect(seat.absent).not.toBe(true);

    // Nothing is kept in a room whose match has not started.
    const lobby = await create();
    await connect(lobby);
    const gone = await quit(lobby);
    expect(await gone.json()).toEqual({ ok: true, seatKept: false });
    const { webSocket } = await reach(lobby);
    if (!webSocket) throw new Error("Socket expected");
    const inbox = new Inbox(webSocket);
    inbox.send({ type: "sync", lastSeq: null });
    expect((await inbox.closed).reason).toBe("Left room");
    expect(inbox.messages).toEqual([]);
  }, 20_000);

  it("waits for the player who only disconnected", async () => {
    const { code, host, bo, inbox } = await pausedMatch();
    expect((await quit(host)).status).toBe(200);
    await drop(inbox);
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("grace:1"),
    );
    await endGraces(code);
    expect(await pauseOf(code)).toBe("paused");
    expect(Object.keys(await timers(code))).toEqual(["abandoned"]);

    await connect(host);
    await connect(bo);
    expect(await pauseOf(code)).toBe("paused");
  }, 20_000);
});

describe("A running match that everybody leaves", () => {
  const match = async (options: Record<string, unknown> = {}) => {
    const host = await create(options);
    const code = host.roomCode;
    const alex = await connect(host);
    const { credentials: bo, inbox } = await arrive(code, "Bo");
    expect(await alex.op({ type: "start", fillBots: true })).toBe("ack");
    return { code, host, alex, bo, inbox };
  };
  const stateOf = async (code: string) =>
    JSON.parse(String((await stored(code)).state[0].json)) as GameState;
  const seqOf = async (code: string) =>
    Number((await stored(code)).state[0].seq);
  const pauseOf = async (code: string) => (await stateOf(code)).pause;
  const paused = (code: string) =>
    vi.waitFor(async () => {
      const pause = await pauseOf(code);
      expect(pause).toMatchObject({ kind: "paused", unattended: true });
      if (pause?.kind !== "paused") throw new Error("Pause expected");
      return pause;
    });
  const save = (code: string, state: GameState) =>
    run(code, "UPDATE state SET json=? WHERE id=1", JSON.stringify(state));
  /** The match is paused, and all of it happened this much earlier. */
  const pass = async (code: string, milliseconds: number) => {
    const state = await stateOf(code);
    if (state.pause?.kind !== "paused" || !state.pending)
      throw new Error("Paused match expected");
    const { vote } = state.pause;
    await save(code, {
      ...state,
      presentedSince: (state.presentedSince ?? 0) - milliseconds,
      pause: {
        ...state.pause,
        startedAt: state.pause.startedAt - milliseconds,
        ...(vote && {
          vote: { ...vote, deadline: vote.deadline - milliseconds },
        }),
      },
      pending: {
        ...state.pending,
        deadline: state.pending.deadline - milliseconds,
      },
      matchDeadline: (state.matchDeadline ?? 0) - milliseconds,
    });
    await run(code, "UPDATE timers SET fire_at=fire_at-?", milliseconds);
  };
  const quit = ({ roomCode, token }: RoomCredentials) =>
    exports.default.fetch(
      new Request(`${origin}/api/rooms/${roomCode}/leave`, {
        method: "POST",
        headers: { Origin: origin, Authorization: `Bearer ${token}` },
      }),
    );
  async function act(code: string, inbox: Inbox, type: string) {
    const id = crypto.randomUUID();
    const atSeq = await seqOf(code);
    inbox.send({ type: "intent", id, atSeq, action: { type } });
    await inbox.next("ack");
  }
  const told = async (inbox: Inbox) =>
    (await inbox.settled("events")).flatMap((message) =>
      message.type === "events" ? message.events : [],
    );

  it("pauses at once when the last one goes, and tells who still watches", async () => {
    const { code, alex, inbox } = await match();
    const watcher = await arrive(code, "Cam");
    await watcher.inbox.settled("events");
    await drop(alex);
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("grace:0"),
    );
    // Bo still plays: Alex has a minute to come back, and the match goes on.
    expect(await pauseOf(code)).toBeNull();
    expect(await told(watcher.inbox)).toEqual([]);
    const { pending, matchDeadline } = await stateOf(code);
    const before = Date.now();
    await drop(inbox);
    const pause = await paused(code);
    expect(pause.startedAt).toBeGreaterThanOrEqual(before);
    expect(pause.startedAt).toBeLessThanOrEqual(Date.now());
    expect(await told(watcher.inbox)).toEqual([
      { type: "PauseChanged", pause, pauseCooldownUntil: 0 },
    ]);
    expect(await stateOf(code)).toMatchObject({ pending, matchDeadline });
    expect(Object.keys(await timers(code)).sort()).toEqual([
      "abandoned",
      "grace:0",
      "grace:1",
    ]);
    // Somebody who only watches does not make it go on.
    await connect(watcher.credentials);
    expect(await pauseOf(code)).toEqual(pause);
  }, 20_000);

  it("goes on by itself for whoever is soon back, with the time that was left", async () => {
    const { code, host, alex, bo, inbox } = await match();
    const watcher = await arrive(code, "Cam");
    await drop(inbox);
    await drop(alex);
    const { startedAt } = await paused(code);
    const left = ((await stateOf(code)).matchDeadline ?? 0) - startedAt;
    await pass(code, 55_000);
    await watcher.inbox.settled("events");

    const before = Date.now();
    const response = await reach(host);
    if (!response.webSocket) throw new Error("Socket expected");
    const back = new Inbox(response.webSocket);
    // The page has to be there, not only its connection.
    expect(await pauseOf(code)).not.toBeNull();
    // Its first picture is a match that goes on.
    expect((await back.sync()).snapshot?.pause).toBeNull();
    expect((await told(watcher.inbox)).map(({ type }) => type)).toEqual([
      "GameResumed",
    ]);
    const resumed = await stateOf(code);
    expect(resumed.matchDeadline).toBeGreaterThanOrEqual(before + left);
    expect(resumed.matchDeadline).toBeLessThanOrEqual(Date.now() + left);
    const kinds = Object.keys(await timers(code));
    expect(kinds).toContain("match-end");
    expect(kinds).toContain("grace:1");
    expect(kinds).not.toContain("abandoned");
    // The other one is back too: nothing left to go on with.
    const seq = await seqOf(code);
    await connect(bo);
    expect(await seqOf(code)).toBe(seq);
  }, 20_000);

  it("asks whoever comes back after a minute, or later", async () => {
    const { code, host, alex, inbox } = await match();
    await drop(inbox);
    await drop(alex);
    const { startedAt } = await paused(code);
    const left = ((await stateOf(code)).matchDeadline ?? 0) - startedAt;
    await pass(code, 60_000);
    await runDurableObjectAlarm(roomOf(code));
    expect(Object.keys(await timers(code))).toEqual(["abandoned"]);

    const back = await connect(host);
    expect((await back.sync()).snapshot?.pause).toMatchObject({
      unattended: true,
    });
    // A reload of that page is no new absence.
    await drop(back);
    const again = await connect(host);
    expect((await again.sync()).snapshot?.pause).toMatchObject({
      unattended: true,
    });
    await act(code, again, "ResumeGame");
    const resumed = await stateOf(code);
    expect(resumed.pause).toBeNull();
    expect((resumed.matchDeadline ?? 0) - Date.now()).toBeGreaterThan(
      left - 5_000,
    );
    expect((await lobbyOf(code)).seats[0].absent).not.toBe(true);
  }, 20_000);

  it("never ends by itself a pause that players asked for", async () => {
    const { code, host, alex, inbox } = await match();
    await act(code, alex, "RequestPause");
    const id = crypto.randomUUID();
    inbox.send({
      type: "intent",
      id,
      atSeq: await seqOf(code),
      action: { type: "VotePause", accept: true },
    });
    await inbox.next("ack");
    const agreed = await pauseOf(code);
    expect(agreed).toMatchObject({ kind: "paused" });
    await drop(inbox);
    await drop(alex);
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("abandoned"),
    );
    const back = await connect(host);
    expect((await back.sync()).snapshot?.pause).toEqual(agreed);
  }, 20_000);

  it("keeps an open vote for whoever is soon back", async () => {
    const { code, alex, bo, inbox } = await match();
    await act(code, alex, "RequestPause");
    const vote = await pauseOf(code);
    if (vote?.kind !== "vote") throw new Error("Vote expected");
    await drop(alex);
    await drop(inbox);
    const pause = await paused(code);
    expect(await timers(code)).not.toHaveProperty("pause-vote");
    // Longer than the whole vote.
    await pass(code, 40_000);
    const back = await connect(bo);
    const again = await pauseOf(code);
    if (again?.kind !== "vote") throw new Error("Vote expected");
    expect(again).toEqual({ ...vote, deadline: expect.any(Number) });
    const left = vote.deadline - pause.startedAt;
    expect(again.deadline).toBeGreaterThan(Date.now() + left - 5_000);
    expect(again.deadline).toBeLessThanOrEqual(Date.now() + left);
    expect((await timers(code))["pause-vote"]).toBe(again.deadline);
    // Bo still agrees or not, and Alex can too.
    const id = crypto.randomUUID();
    back.send({
      type: "intent",
      id,
      atSeq: await seqOf(code),
      action: { type: "VotePause", accept: true },
    });
    await back.next("ack");
    expect(await pauseOf(code)).toMatchObject({
      kind: "paused",
      requestedBy: 0,
    });
  }, 20_000);

  it("pauses at once for the last one who quits on purpose, and lets them come back", async () => {
    const { code, host, bo, inbox } = await match();
    expect((await quit(host)).status).toBe(200);
    expect(await pauseOf(code)).toBeNull();
    // Bo's connection is cut by their own departure, and closes later.
    expect(await (await quit(bo)).json()).toEqual({ ok: true, seatKept: true });
    expect(await pauseOf(code)).toMatchObject({ unattended: true });
    await inbox.closed;
    const back = await connect(bo);
    expect((await back.sync()).snapshot?.pause).toBeNull();
  }, 20_000);

  it("waits for a player who has another window open, or shares their screen", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    expect(await alex.op({ type: "add-local", seat: 1, name: "Zoe" })).toBe(
      "ack",
    );
    const window = await connect(host);
    expect(await alex.op({ type: "start", fillBots: true })).toBe("ack");
    await drop(window);
    await alex.settled("events");
    expect(await pauseOf(code)).toBeNull();
    expect(Object.keys(await timers(code))).not.toContain("grace:0");
    await drop(alex);
    await paused(code);
    // Zoe's place comes back with the same screen.
    const back = await connect(host);
    expect((await back.sync()).snapshot?.pause).toBeNull();
    expect(Object.keys(await timers(code)).join()).not.toContain("grace");
  }, 20_000);

  it("knows after a restart, with the first screen or the first alarm", async () => {
    const { code, host } = await match();
    const watcher = (await arrive(code, "Cam")).credentials;
    const restart = () =>
      evictDurableObject(roomOf(code), { webSockets: "close" });
    // A deploy: the player is back first, and nothing happened.
    const seq = await seqOf(code);
    await restart();
    await connect(host);
    expect(await pauseOf(code)).toBeNull();
    expect(await seqOf(code)).toBe(seq);
    // Somebody who watches is back first: they see a pause, until a player is.
    await restart();
    const screen = await connect(watcher);
    expect((await screen.sync()).snapshot?.pause).toMatchObject({
      unattended: true,
    });
    await connect(host);
    expect((await told(screen)).map(({ type }) => type)).toEqual([
      "GameResumed",
    ]);
    // Nobody is back: the first alarm pauses, and plays nothing.
    await restart();
    const before = await stateOf(code);
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind<>'match-end'");
    await runDurableObjectAlarm(roomOf(code));
    expect(await stateOf(code)).toEqual({
      ...before,
      pause: expect.objectContaining({ kind: "paused", unattended: true }),
    });
  }, 20_000);

  it("dates the pause of a match saved before the room paused at once", async () => {
    const { code, alex, inbox } = await match();
    await drop(inbox);
    await drop(alex);
    await paused(code);
    const leftAt = Date.now() - 40_000;
    await save(code, {
      ...(await stateOf(code)),
      pause: null,
      presentedSince: leftAt - 10_000,
    });
    await run(
      code,
      "UPDATE timers SET fire_at=? WHERE kind='grace:0'",
      leftAt + 60_000,
    );
    await run(
      code,
      "UPDATE timers SET fire_at=? WHERE kind='grace:1'",
      leftAt + 50_000,
    );
    await runDurableObjectAlarm(roomOf(code));
    expect(await pauseOf(code)).toMatchObject({
      startedAt: leftAt,
      unattended: true,
    });
  }, 20_000);

  it("lets a roll that waits for its beacon keep its place", async () => {
    const { code, host, alex, inbox } = await match();
    const { activeSeat } = await stateOf(code);
    const atSeq = await seqOf(code);
    await run(
      code,
      "INSERT INTO meta(k,v) VALUES('pendingDice',?)",
      JSON.stringify({
        commitment: { mode: "drand", context: "test", availableAt: 1 },
        seat: activeSeat,
        action: { type: "Roll" },
        intentId: "pending",
        atSeq,
      }),
    );
    await drop(inbox);
    await drop(alex);
    await vi.waitFor(async () =>
      expect(Object.keys(await timers(code)).sort()).toEqual([
        "grace:0",
        "grace:1",
        "match-end",
      ]),
    );
    expect(await seqOf(code)).toBe(atSeq);
    const back = await connect(host);
    expect(await pauseOf(code)).toBeNull();
    expect(await timers(code)).toHaveProperty("randomness");
    // The roll is over, and the next departure pauses as usual.
    await run(code, "DELETE FROM meta WHERE k='pendingDice'");
    await drop(back);
    await paused(code);
  }, 20_000);

  it("pauses after a roll whose beacon came once everybody was gone", async () => {
    const { code, alex, inbox } = await match();
    const { activeSeat } = await stateOf(code);
    const atSeq = await seqOf(code);
    const landed = await runInDurableObject(roomOf(code), async (instance) => {
      const room = instance as unknown as {
        commitDice(pending: unknown): void;
        finishDice(): Promise<void>;
        readState(): { state: GameState; seq: number };
        webSocketClose(socket: WebSocket): Promise<void>;
        ctx: DurableObjectState;
      };
      room.commitDice({
        commitment: {
          mode: "secure",
          context: "test",
          committedAt: 1,
          availableAt: 1,
        },
        seat: activeSeat,
        action: { type: "Roll" },
        intentId: null,
        atSeq,
      });
      for (const socket of room.ctx.getWebSockets())
        await room.webSocketClose(socket);
      // Everybody is gone, and the roll keeps its place until it lands.
      expect(room.readState()).toMatchObject({
        seq: atSeq,
        state: { pause: null },
      });
      await room.finishDice();
      // Read here: the platform still has its own closes to tell the room.
      return room.readState().state;
    });
    const { lastRoll, pause } = landed;
    expect(lastRoll?.seat).toBe(activeSeat);
    expect(pause).toMatchObject({ kind: "paused", unattended: true });
    await Promise.all([alex.closed, inbox.closed]);
  }, 20_000);

  it("stops going on by itself when a page only reloads, again and again", async () => {
    const { code, host, alex, inbox } = await match();
    await drop(inbox);
    let page = alex;
    const reload = async () => {
      await drop(page);
      await vi.waitFor(async () =>
        expect(await timers(code)).toHaveProperty("grace:0"),
      );
      page = await connect(host);
      return pauseOf(code);
    };
    for (let count = 1; count <= 5; count += 1)
      expect(await reload(), `reload ${count}`).toBeNull();
    const seq = await seqOf(code);
    expect(await reload()).toMatchObject({ unattended: true });
    expect(await reload()).toMatchObject({ unattended: true });
    // One pause was stored, and nothing for the reload after it.
    expect(await seqOf(code)).toBe(seq + 1);
    await act(code, page, "ResumeGame");
    expect(await pauseOf(code)).toBeNull();
  }, 20_000);
});

describe("Arriving at a full room", () => {
  it("lets a newcomer take the place in line of someone who never connected", async () => {
    const host = await create();
    const code = host.roomCode;
    const alex = await connect(host);
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    const names = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8"];
    const line = [];
    for (const name of names) line.push(await join(code, name));
    // Everyone still has a moment to open the room.
    expect((await post(`/${code}/join`, { name: "Zoe" })).status).toBe(409);
    await connect(line[0]);
    await run(code, "UPDATE members SET joined_at=joined_at-10000");
    expect((await post(`/${code}/join`, { name: "Zoe" })).status).toBe(200);
    expect(await waiting(code)).toEqual([
      "B1",
      "B3",
      "B4",
      "B5",
      "B6",
      "B7",
      "B8",
      "Zoe",
    ]);
    expect((await reach(line[1])).status).toBe(401);
    // Someone who came once keeps their place in line while they are away.
    for (const credentials of line.slice(2))
      await drop(await connect(credentials));
    const [{ id }] = await run(code, "SELECT id FROM members WHERE name='Zoe'");
    await run(code, "DELETE FROM meta WHERE k=?", `arriving:${id}`);
    await run(code, "UPDATE members SET joined_at=joined_at-10000");
    expect((await post(`/${code}/join`, { name: "Yan" })).status).toBe(409);
  }, 20_000);

  it("refuses a name nobody could see and tidies the others", async () => {
    const { roomCode: code } = await create();
    const unseen = await post(`/${code}/join`, { name: "\u200b" });
    expect(unseen.status).toBe(400);
    expect(await unseen.json()).toEqual({ error: "invalid-room" });
    await join(code, "\u202eAnna");
    expect((await places(code))[1]).toBe("Anna");
  });

  it("tells a visitor whether the room exists, its phase and its lock", async () => {
    const { roomCode: code } = await create();
    const look = async () => {
      const response = await exports.default.fetch(
        new Request(`${origin}/api/rooms/${code}`),
      );
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      return response.json();
    };
    expect(await look()).toEqual({ status: "lobby", locked: false });
    await run(code, "INSERT OR REPLACE INTO meta(k,v) VALUES('locked','true')");
    expect(await look()).toEqual({ status: "lobby", locked: true });
  });
});

describe("How long a room lasts", () => {
  it("sets a match to one day at most, and keeps what a room already had", async () => {
    const longer = LONGEST_MATCH_MINUTES + 60;
    const host = await create({ config: config({ timeLimitMinutes: longer }) });
    const code = host.roomCode;
    const alex = await connect(host);
    const minutes = async () => (await lobbyOf(code)).config.timeLimitMinutes;
    const set = (options: Record<string, unknown>) =>
      alex.op({ type: "settings", config: config(options) });
    expect(await minutes()).toBe(LONGEST_MATCH_MINUTES);
    expect(await set({ timeLimitMinutes: null })).toBe("ack");
    expect(await minutes()).toBeNull();
    expect(await set({ timeLimitMinutes: longer })).toBe("ack");
    expect(await minutes()).toBe(LONGEST_MATCH_MINUTES);

    // A room saved with a longer match, before there was a limit.
    await run(
      code,
      "UPDATE meta SET v=json_set(v,'$.config.timeLimitMinutes',?) WHERE k='room'",
      longer,
    );
    await evictDurableObject(roomOf(code));
    expect(await set({ timeLimitMinutes: longer, lineMonopoly: false })).toBe(
      "ack",
    );
    expect(await lobbyOf(code)).toMatchObject({
      config: { timeLimitMinutes: longer, lineMonopoly: false },
    });
    expect(await alex.op({ type: "start", fillBots: true })).toBe("ack");
    await evictDurableObject(roomOf(code));
    expect((await alex.sync()).snapshot?.config.timeLimitMinutes).toBe(longer);
  });

  it("keeps a match without an end for a week after everyone left", async () => {
    const host = await create({ config: config({ timeLimitMinutes: null }) });
    const code = host.roomCode;
    const alex = await connect(host);
    expect(await alex.op({ type: "start", fillBots: true })).toBe("ack");
    expect(await timers(code)).not.toHaveProperty("abandoned");
    const left = Date.now();
    await drop(alex);
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("abandoned"),
    );
    const { abandoned } = await timers(code);
    expect(abandoned).toBeGreaterThanOrEqual(left + 7 * DAY);
    expect(abandoned).toBeLessThan(left + 7 * DAY + 60_000);
    // The other alarms of an empty room do not push it back.
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind LIKE 'grace:%'");
    await runDurableObjectAlarm(roomOf(code));
    expect((await timers(code)).abandoned).toBe(abandoned);

    // Coming back keeps the match, and leaving again starts a new week.
    const back = await connect(host);
    expect(await timers(code)).not.toHaveProperty("abandoned");
    await drop(back);
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("abandoned"),
    );
    await run(code, "UPDATE timers SET fire_at=1 WHERE kind='abandoned'");
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
    expect((await reach(host)).status).toBe(401);
    const gone = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${code}`),
    );
    expect(gone.status).toBe(404);
  }, 20_000);

  it("stops the clock of a timed match, and keeps it for a week, once everyone left", async () => {
    const host = await create({ bots: 1 });
    const code = host.roomCode;
    const alex = await connect(host);
    expect(await alex.op({ type: "start", fillBots: false })).toBe("ack");
    await drop(alex);
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("grace:0"),
    );
    const kinds = Object.keys(await timers(code));
    expect(kinds).toContain("abandoned");
    expect(kinds).not.toContain("match-end");
  });
});
