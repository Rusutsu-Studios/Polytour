import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAWNS } from "../src/shared/board/index.js";
import type { Seat } from "../src/shared/engine/index.js";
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
import { ROOM_ADMISSION_KEY } from "../src/worker/room-admission.js";

const origin = "https://example.test";
const DAY = 86_400_000;
const sockets: WebSocket[] = [];

class Inbox {
  readonly messages: ServerMessage[] = [];
  readonly closed: Promise<{ code: number; reason: string }>;
  readonly socket: WebSocket;
  private waiters: (() => void)[] = [];
  constructor(socket: WebSocket) {
    this.socket = socket;
    this.closed = new Promise((resolve) =>
      socket.addEventListener("close", ({ code, reason }) =>
        resolve({ code, reason }),
      ),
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

beforeEach(async () => {
  vi.spyOn(env.ROOM_CREATION_RATE_LIMIT, "limit").mockResolvedValue({
    success: true,
  });
  await runInDurableObject(
    env.MATCHMAKER.getByName("room-admission"),
    (_instance, state) => state.storage.delete(ROOM_ADMISSION_KEY),
  );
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
    for (let count = 0; count < burst; count++)
      expect(await bo.inbox.op(pawn(1, count))).toBe("ack");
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
    expect((await reach(bo.credentials)).status).toBe(401);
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

  it("leaves a timed match to its own end", async () => {
    const host = await create({ bots: 1 });
    const code = host.roomCode;
    const alex = await connect(host);
    expect(await alex.op({ type: "start", fillBots: false })).toBe("ack");
    await drop(alex);
    await vi.waitFor(async () =>
      expect(await timers(code)).toHaveProperty("grace:0"),
    );
    const kinds = Object.keys(await timers(code));
    expect(kinds).toContain("match-end");
    expect(kinds).not.toContain("abandoned");
  });
});
