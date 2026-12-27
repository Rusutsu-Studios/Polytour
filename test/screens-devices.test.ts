import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GameState, Seat } from "../src/shared/engine/index.js";
import type {
  LobbyState,
  RoomCredentials,
  ServerMessage,
} from "../src/shared/protocol/index.js";
import {
  LINK_LIFETIME,
  MAX_LINKED_DEVICES,
  MAX_SCREENS,
  NOT_ADMITTED_CODE,
  PROTOCOL_VERSION,
  REMOVED_REASON,
  RoomConfigSchema,
  SEAT_GIVEN_CODE,
  UNLINKED_REASON,
} from "../src/shared/protocol/index.js";
import { ROOM_ADMISSION_KEY } from "../src/worker/room-admission.js";

const origin = "https://example.test";
const sockets: WebSocket[] = [];

class Inbox {
  readonly messages: ServerMessage[] = [];
  /** Every frame as it came, for what must never be in any of them. */
  readonly frames: string[] = [];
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
      this.frames.push(String(event.data));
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
  private async answer(id: string): Promise<string> {
    const reply = await this.find(
      (
        message,
      ): message is Extract<ServerMessage, { type: "ack" | "reject" }> =>
        (message.type === "ack" || message.type === "reject") &&
        message.id === id,
    );
    return reply.type === "reject" ? reply.reason : "ack";
  }
  /** "ack", or why the room refused this operation. */
  op(op: Record<string, unknown>): Promise<string> {
    const id = crypto.randomUUID();
    this.send({ type: "lobby", id, op });
    return this.answer(id);
  }
  /** "ack", or why the room refused this move. */
  act(atSeq: number, type: string, seat?: Seat): Promise<string> {
    const id = crypto.randomUUID();
    this.send({
      type: "intent",
      id,
      atSeq,
      action: { type },
      ...(seat === undefined ? {} : { seat }),
    });
    return this.answer(id);
  }
  /** The code that adds a device to this seat. */
  async link(seat: Seat) {
    expect(await this.op({ type: "link-device", seat })).toBe("ack");
    return this.next("link");
  }
  /** What arrived so far, once everything the room already sent is here. */
  async settled(): Promise<ServerMessage[]> {
    this.send({ type: "ping", t: 1 });
    await this.next("pong");
    return this.messages.splice(0);
  }
  /** The last lobby this device was told, by a broadcast, since last asked. */
  async news(): Promise<LobbyState | null> {
    const lobbies = (await this.settled()).filter(
      (message) => message.type === "lobby",
    );
    return lobbies.at(-1)?.lobby ?? null;
  }
}

function post(path: string, body?: unknown, headers = {}) {
  return exports.default.fetch(
    new Request(`${origin}/api/rooms${path}`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}
async function enter(path: string, body: unknown): Promise<RoomCredentials> {
  const response = await post(path, body);
  expect(response.ok).toBe(true);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  return response.json<RoomCredentials>();
}
async function refusal(path: string, body: unknown = {}) {
  const response = await post(path, body);
  expect(response.ok).toBe(false);
  const { error } = await response.json<{ error: string }>();
  return `${response.status} ${error}`;
}
const create = (options: Record<string, unknown> = {}) =>
  enter("", { name: "Alex", ...options });
const createOnTv = () => enter("", { screen: true });
const join = (code: string, name: string) => enter(`/${code}/join`, { name });
const addScreen = (code: string) => enter(`/${code}/screen`, {});
const scan = (code: string, key: string) => enter(`/${code}/link`, { key });
const leave = (credentials: RoomCredentials) =>
  post(`/${credentials.roomCode}/leave`, undefined, {
    Authorization: `Bearer ${credentials.token}`,
  });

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
async function upgrade(credentials: RoomCredentials): Promise<Inbox> {
  const response = await reach(credentials);
  expect(response.status).toBe(101);
  if (!response.webSocket) throw new Error("Socket expected");
  return new Inbox(response.webSocket);
}
async function connect(credentials: RoomCredentials, lastSeq?: number) {
  const inbox = await upgrade(credentials);
  const welcome = await inbox.sync(lastSeq ?? null);
  return { inbox, welcome, credentials };
}
/** What a connection that is only there to say goodbye answers. */
async function farewell(credentials: RoomCredentials) {
  const inbox = await upgrade(credentials);
  inbox.send({ type: "sync", lastSeq: null });
  const closed = await inbox.closed;
  expect(inbox.messages).toEqual([]);
  return closed;
}
/** "seated", or why this capability opens nothing any more. */
async function seatedOrGone(credentials: RoomCredentials): Promise<string> {
  const inbox = await upgrade(credentials);
  inbox.send({ type: "sync", lastSeq: null });
  return Promise.race([
    inbox.next("welcome").then(() => "seated"),
    inbox.closed.then(({ reason }) => reason),
  ]);
}
async function drop(inbox: Inbox): Promise<void> {
  inbox.socket.close(1000);
  await inbox.closed;
}
/** One more device for the player of `owner`, connected. */
async function addPhone(owner: Inbox, code: string, seat: Seat) {
  return connect(await scan(code, (await owner.link(seat)).key));
}

const roomOf = (code: string) => env.GAME_ROOM.getByName(code);
const lobbyOf = (code: string): Promise<LobbyState> =>
  runInDurableObject(roomOf(code), (instance) =>
    (instance as unknown as { lobby(): LobbyState }).lobby(),
  );
const seatOf = async (code: string, seat: Seat) =>
  (await lobbyOf(code)).seats[seat];
function run(code: string, sql: string, ...values: (string | number)[]) {
  return runInDurableObject(roomOf(code), (_instance, durable) =>
    durable.storage.sql.exec(sql, ...values).toArray(),
  );
}
const timers = async (code: string) =>
  Object.fromEntries(
    (await run(code, "SELECT kind,fire_at FROM timers")).map((row) => [
      String(row.kind),
      Number(row.fire_at),
    ]),
  );
/** Everything the room keeps, as text. */
const stored = (code: string) =>
  runInDurableObject(roomOf(code), (_instance, durable) =>
    JSON.stringify(
      durable.storage.sql
        .exec<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'",
        )
        .toArray()
        .map(({ name }) => [
          name,
          durable.storage.sql.exec(`SELECT * FROM "${name}"`).toArray(),
        ]),
    ),
  );
async function game(code: string) {
  const [row] = await run(code, "SELECT seq,json FROM state WHERE id=1");
  return {
    seq: Number(row.seq),
    state: JSON.parse(String(row.json)) as GameState,
  };
}
/** Puts this seat in front of a roll whose time ends at `deadline`. */
async function turnOf(
  code: string,
  seat: Seat,
  deadline = Date.now() + 30_000,
): Promise<number> {
  await run(
    code,
    "UPDATE state SET json=json_set(json,'$.activeSeat',?,'$.pending',json(?))",
    seat,
    JSON.stringify({ kind: "roll", seat, deadline }),
  );
  return (await game(code)).seq;
}
/** Lets this person's whole decision run out, as its alarm would. */
async function expire(code: string, seat: Seat): Promise<void> {
  await runInDurableObject(roomOf(code), (_instance, durable) => {
    for (const socket of durable.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as {
        presentAt: number;
      };
      attachment.presentAt -= 30_000;
      socket.serializeAttachment(attachment);
    }
    durable.storage.sql.exec(
      "UPDATE meta SET v=json_set(v,'$.since',v->>'$.since'-30000,'$.last',v->>'$.last'-30000) WHERE k LIKE 'missed:%'",
    );
  });
  await turnOf(code, seat, Date.now() - 1);
  await run(code, "DELETE FROM timers WHERE kind='bot'");
  await run(
    code,
    "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('decision',?)",
    Date.now() - 1,
  );
  expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
}
/** Lets everything the room is waiting for with this name happen now. */
async function ring(code: string, kind: string): Promise<void> {
  await run(
    code,
    "UPDATE timers SET fire_at=? WHERE kind=?",
    Date.now() - 1,
    kind,
  );
  expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
}
/** Moves the arrival of every screen and device this far into the past. */
async function age(code: string, milliseconds: number): Promise<void> {
  for (const table of ["screens", "devices"])
    await run(code, `UPDATE ${table} SET joined_at=joined_at-?`, milliseconds);
}

/** Alex on a computer, then these people, in a match unless told otherwise. */
async function table(names: readonly string[], started = true) {
  const host = await create();
  const code = host.roomCode;
  const alex = (await connect(host)).inbox;
  const guests: { credentials: RoomCredentials; inbox: Inbox }[] = [];
  for (const name of names) guests.push(await connect(await join(code, name)));
  const start = async () =>
    expect(await alex.op({ type: "start", fillBots: false })).toBe("ack");
  if (started) await start();
  return { code, host, alex, guests, start };
}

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

describe("A television shows a room", () => {
  it("opens a room without a place, and whoever joins first leads it", async () => {
    const credentials = await createOnTv();
    const code = credentials.roomCode;
    expect(credentials).toEqual({
      roomCode: code,
      seat: null,
      token: expect.stringMatching(/^[a-f0-9]{64}$/),
      screen: true,
    });
    const tv = await connect(credentials);
    const id = tv.welcome.you.screen;
    expect(tv.welcome.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(tv.welcome.you).toEqual({ seat: null, member: null, screen: id });
    expect(tv.welcome.lobby).toMatchObject({
      status: "lobby",
      locked: false,
      waiting: [],
      screens: [{ id, online: true }],
      tv: true,
    });
    expect(tv.welcome.lobby.seats.every((seat) => !seat.control)).toBe(true);

    const bo = await connect(await join(code, "Bo"));
    const seat = bo.credentials.seat as Seat;
    expect(bo.welcome.lobby.hostSeat).toBe(seat);
    expect((await tv.inbox.news())?.seats[seat]).toMatchObject({
      name: "Bo",
      online: true,
    });
    const cam = await connect(await join(code, "Cam"));
    expect(await cam.inbox.op({ type: "lock", locked: true })).toBe(
      "host-only",
    );
    expect(await bo.inbox.op({ type: "lock", locked: true })).toBe("ack");

    // Everyone goes home: the television still offers the room to the next one.
    expect((await leave(cam.credentials)).status).toBe(200);
    expect((await leave(bo.credentials)).status).toBe(200);
    expect(await lobbyOf(code)).toMatchObject({
      locked: false,
      screens: [{ id, online: true }],
    });
    const dee = await connect(await join(code, "Dee"));
    expect(dee.welcome.lobby.hostSeat).toBe(dee.credentials.seat);
    expect(await dee.inbox.op({ type: "add-bot", seat: 3 })).toBe("ack");
    expect(await dee.inbox.op({ type: "start", fillBots: false })).toBe("ack");
    expect(
      (await tv.inbox.next("events")).events.some(
        (event) => event.type === "GameCreated",
      ),
    ).toBe(true);
  });

  it("asks for a room with its own settings, but neither with a name nor with bots", async () => {
    const config = RoomConfigSchema.parse({ timeLimitMinutes: 60 });
    const { roomCode } = await enter("", { screen: true, config });
    expect((await lobbyOf(roomCode)).config).toMatchObject({
      timeLimitMinutes: 60,
    });
    // Its players look up at the board, then down at their phone.
    const seconds = async (options: Record<string, unknown>) =>
      (await lobbyOf((await enter("", options)).roomCode)).config
        .decisionSeconds;
    expect(await seconds({ screen: true })).toBe(60);
    expect(await seconds({ name: "Alex" })).toBe(30);
    expect(await seconds({ screen: true, config })).toBe(30);
    for (const body of [
      { screen: true, name: "Alex" },
      { screen: true, bots: 2 },
      { screen: false },
      { name: "Alex", screen: false },
      {},
    ])
      expect(await refusal("", body)).toBe("400 invalid-room");
  });

  it("leaves nothing behind when nobody ever joins", async () => {
    const before = Date.now();
    const credentials = await createOnTv();
    const code = credentials.roomCode;
    const { inbox } = await connect(credentials);
    const all = await timers(code);
    expect(Object.keys(all)).toEqual(["cleanup"]);
    expect(all.cleanup).toBeGreaterThanOrEqual(before + 7_200_000);
    expect(all.cleanup).toBeLessThanOrEqual(Date.now() + 7_200_000);
    await ring(code, "cleanup");
    expect(await inbox.closed).toEqual({ code: 1000, reason: "Room expired" });
    expect(await refusal(`/${code}/join`, { name: "Bo" })).toBe(
      "404 room-not-found",
    );
    expect(await stored(code)).toBe("[]");
    // Neither new route brings the tables of a room back.
    expect(await refusal(`/${code}/screen`)).toBe("404 room-not-found");
    expect(await refusal(`/${code}/link`, { key: "a".repeat(32) })).toBe(
      "404 room-not-found",
    );
    await evictDurableObject(roomOf(code));
    expect(await refusal(`/${code}/screen`)).toBe("404 room-not-found");
    expect(await stored(code)).toBe("[]");
    expect((await reach(credentials)).status).toBe(401);
  });

  it("joins a match with the code and follows it like everyone else", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    expect(await refusal("/not-a-code/screen")).toBe("400 invalid-room");
    const tv = await connect(await addScreen(code));
    expect(tv.welcome.snapshot?.players).toHaveLength(2);
    expect(tv.welcome.snapshot).not.toHaveProperty("deck");
    expect(await guests[0].inbox.news()).toMatchObject({
      tv: true,
      screens: [{ online: true }],
    });
    const seq = await turnOf(code, 0);
    expect(await alex.act(seq, "Roll")).toBe("ack");
    const shown = await tv.inbox.next("events");
    expect(shown.fromSeq).toBe(seq + 1);
    expect(shown.events.some((event) => event.type === "DiceRolled")).toBe(
      true,
    );

    // It was turned off for a while: only what it missed comes again.
    await drop(tv.inbox);
    expect((await guests[0].inbox.news())?.tv).toBeUndefined();
    const now = (await game(code)).seq;
    const again = await connect(tv.credentials, seq);
    expect(again.welcome).toMatchObject({ seq: now, snapshot: null });
    expect(await again.inbox.next("events")).toMatchObject({
      fromSeq: seq + 1,
      toSeq: now,
    });
    expect(again.welcome.you.screen).toBe(tv.welcome.you.screen);
  });

  it("waits at the door of a locked room until the leader lets it in", async () => {
    const { code, alex, guests } = await table(["Bo"], false);
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    const tv = await connect(await addScreen(code));
    const id = tv.welcome.you.screen;
    expect(await lobbyOf(code)).toMatchObject({
      screens: [{ id, online: true, asks: true }],
    });
    // It shows nothing yet, so phones do not count on it.
    expect(await lobbyOf(code)).not.toHaveProperty("tv");
    const admit = { type: "admit", member: id };
    expect(await tv.inbox.op(admit)).toBe("not-seated");
    expect(await guests[0].inbox.op(admit)).toBe("host-only");
    expect(await alex.op(admit)).toBe("ack");
    expect(await alex.op(admit)).toBe("ack");
    expect(await lobbyOf(code)).toMatchObject({
      tv: true,
      screens: [{ id, online: true }],
    });
    expect((await lobbyOf(code)).screens?.[0]).not.toHaveProperty("asks");

    // Refused, a second one is gone for good; opening the door lets a third in.
    const second = await connect(await addScreen(code));
    expect(
      await alex.op({
        type: "remove-screen",
        screen: second.welcome.you.screen,
      }),
    ).toBe("ack");
    expect(await second.inbox.closed).toMatchObject({
      code: NOT_ADMITTED_CODE,
    });
    await addScreen(code);
    expect(await alex.op({ type: "lock", locked: false })).toBe("ack");
    expect(
      (await lobbyOf(code)).screens?.some((screen) => "asks" in screen),
    ).toBe(false);
  });

  it("hides the code on every screen while its leader is filmed", async () => {
    const { code, alex, guests } = await table(["Bo"], false);
    const filmed = async () => (await lobbyOf(code)).streamer;
    const film = { type: "lock", locked: true, streamer: true };
    expect(await guests[0].inbox.op(film)).toBe("host-only");
    expect(await lobbyOf(code)).not.toHaveProperty("streamer");
    // The room can be closed already: the code is still to hide.
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    expect(await alex.op(film)).toBe("ack");
    expect(await lobbyOf(code)).toMatchObject({ locked: true, streamer: true });
    // Whoever arrives knows it with the first message, even at the door.
    const cam = await connect(await join(code, "Cam"));
    expect(cam.welcome.lobby.streamer).toBe(true);
    const tv = await connect(await addScreen(code));
    expect(tv.welcome.lobby.streamer).toBe(true);
    // A lock that says nothing about it changes nothing.
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    expect(await filmed()).toBe(true);
    // Streamer off leaves the door closed; an open door hides nothing.
    expect(await alex.op({ type: "lock", locked: true, streamer: false })).toBe(
      "ack",
    );
    expect(await lobbyOf(code)).toMatchObject({ locked: true });
    expect(await filmed()).toBeUndefined();
    expect(await alex.op(film)).toBe("ack");
    expect(await alex.op({ type: "lock", locked: false })).toBe("ack");
    expect(await lobbyOf(code)).toMatchObject({ locked: false });
    expect(await filmed()).toBeUndefined();
    // Only the leader speaks for the room, never a screen that shows it.
    expect(await tv.inbox.op(film)).toBe("not-seated");
  });

  it("closes the door behind a filmed television, without a dead end", async () => {
    const created = await enter("", { screen: true });
    const code = created.roomCode;
    const tv = await connect(created);
    expect(await tv.inbox.op({ type: "lock", locked: false })).toBe(
      "not-seated",
    );
    expect(await tv.inbox.op({ type: "lock", locked: true })).toBe("ack");
    expect(await tv.inbox.op({ type: "lock", locked: true })).toBe("ack");
    expect(await lobbyOf(code)).toMatchObject({ locked: true });
    // Nobody could let the first person in: they sit down, and lead.
    const first = await connect(await join(code, "Alex"));
    expect(first.credentials.seat).toBe(0);
    expect(await lobbyOf(code)).toMatchObject({ locked: true, hostSeat: 0 });
    const second = await connect(await join(code, "Bo"));
    expect(second.credentials.seat).toBeNull();
    expect((await lobbyOf(code)).waiting).toMatchObject([
      { name: "Bo", approved: false },
    ]);
    // One at the door has no say about the door.
    const other = await connect(await addScreen(code));
    expect(await other.inbox.op({ type: "lock", locked: true })).toBe(
      "not-seated",
    );
    expect(
      await first.inbox.op({
        type: "admit",
        member: second.welcome.you.member,
      }),
    ).toBe("ack");
    expect((await lobbyOf(code)).seats[1]).toMatchObject({ name: "Bo" });
  });

  it("knows a television that comes back, and only the leader puts it out", async () => {
    const { code, alex, guests } = await table(["Bo"], false);
    const tv = await connect(await addScreen(code));
    const id = tv.welcome.you.screen;
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    await drop(tv.inbox);
    // It typed the code again: still the same television, already let in.
    const again = await enter(`/${code}/screen`, {
      token: tv.credentials.token,
    });
    expect(again).toEqual(tv.credentials);
    const back = await connect(again);
    expect(back.welcome.you.screen).toBe(id);
    expect((await lobbyOf(code)).screens).toEqual([{ id, online: true }]);
    const remove = { type: "remove-screen", screen: id };
    expect(await guests[0].inbox.op(remove)).toBe("host-only");
    expect(
      await alex.op({ type: "remove-screen", screen: "0123456789abcdef" }),
    ).toBe("screen-not-found");
    expect(await alex.op(remove)).toBe("ack");
    expect(await back.inbox.closed).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: REMOVED_REASON,
    });
    expect(await lobbyOf(code)).not.toHaveProperty("screens");
    expect(await lobbyOf(code)).not.toHaveProperty("tv");
    await evictDurableObject(roomOf(code));
    expect(await farewell(tv.credentials)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: REMOVED_REASON,
    });
  });

  it("leaves by itself, on every connection, without touching a place", async () => {
    const { code, alex } = await table(["Bo"], false);
    const credentials = await addScreen(code);
    const tv = await connect(credentials);
    const twin = await connect(credentials);
    expect((await leave(credentials)).status).toBe(200);
    for (const { inbox } of [tv, twin])
      expect(await inbox.closed).toEqual({ code: 1008, reason: "Left room" });
    expect((await reach(credentials)).status).toBe(401);
    expect((await leave(credentials)).status).toBe(401);
    const news = await alex.news();
    expect(news?.screens).toBeUndefined();
    expect(news?.seats.filter((seat) => seat.control)).toHaveLength(2);
  });

  it("makes way for another once turned off, and hears so when it comes back", async () => {
    const { code, alex } = await table([], false);
    const all: Awaited<ReturnType<typeof connect>>[] = [];
    while (all.length < MAX_SCREENS)
      all.push(await connect(await addScreen(code)));
    await age(code, 11_000);
    expect(await refusal(`/${code}/screen`)).toBe("409 too-many-screens");
    await drop(all[1].inbox);
    const next = await connect(await addScreen(code));
    expect((await lobbyOf(code)).screens).toHaveLength(MAX_SCREENS);
    // Nobody lost a screen that is on, and the new one had time to connect.
    for (const { inbox } of [all[0], all[2], all[3], next])
      expect(inbox.socket.readyState).toBe(WebSocket.OPEN);
    await drop(next.inbox);
    expect(await refusal(`/${code}/screen`)).toBe("409 too-many-screens");
    expect(await farewell(all[1].credentials)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: REMOVED_REASON,
    });
    expect((await alex.news())?.screens).toHaveLength(MAX_SCREENS);
  });

  it("keeps its place, even turned off, when a stranger knocks at a locked room", async () => {
    const { code, alex } = await table([], false);
    const known: Awaited<ReturnType<typeof connect>>[] = [];
    while (known.length < MAX_SCREENS - 1)
      known.push(await connect(await addScreen(code)));
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    const stranger = await connect(await addScreen(code));
    await age(code, 11_000);
    await drop(known[0].inbox);
    expect(await refusal(`/${code}/screen`)).toBe("409 too-many-screens");

    // One that only asked makes way for the next one that asks.
    await drop(stranger.inbox);
    const next = await connect(await addScreen(code));
    const listed = (await lobbyOf(code)).screens ?? [];
    expect(listed.map((screen) => screen.id)).toEqual(
      [...known, next].map(({ welcome }) => welcome.you.screen),
    );
    expect(listed.map((screen) => screen.asks === true)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    // Back from the power cut, the first television is still let in.
    const again = await connect(known[0].credentials);
    expect(again.welcome.you.screen).toBe(known[0].welcome.you.screen);
  });

  it("can neither play, nor run the room, nor take a place", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const tv = (await connect(await addScreen(code))).inbox;
    const seq = await turnOf(code, 0);
    const before = await stored(code);
    await alex.settled();
    await guests[0].inbox.settled();
    for (const type of ["Roll", "RequestPause", "ResumeGame", "Decline"]) {
      expect(await tv.act(seq, type)).toBe("not-seated");
      expect(await tv.act(seq, type, 0)).toBe("not-seated");
    }
    for (const op of [
      { type: "claim-seat", seat: 1 },
      { type: "claim-seat", seat: null },
      { type: "link-device", seat: 0 },
      { type: "unlink-devices" },
      { type: "return-to-lobby" },
      { type: "transfer-host", seat: 1 },
      { type: "lock", locked: false },
      { type: "remove-screen", screen: "0123456789abcdef" },
    ])
      expect(await tv.op(op)).toBe("not-seated");
    // Neither of these is ever answered.
    tv.send({ type: "display", tv: true });
    tv.send({ type: "here" });
    tv.send({ type: "consider", tile: 3, seat: 0 });
    tv.send({ type: "debug-info" });
    expect((await tv.next("room-diagnostics")).value.peers).toEqual([]);
    await tv.settled();
    expect(await stored(code)).toBe(before);
    expect(await alex.settled()).toEqual([]);
    expect(await guests[0].inbox.settled()).toEqual([]);
  });

  it("does not keep a match going without its players", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const tv = (await connect(await addScreen(code))).inbox;
    await turnOf(code, 0);
    await drop(guests[0].inbox);
    await drop(alex);
    await vi.waitFor(async () => {
      const all = await timers(code);
      expect(all["grace:0"]).toBeDefined();
      expect(all["grace:1"]).toBeDefined();
      expect(all.decision).toBeUndefined();
    });
    // The match waits for them at once, and the television says so to the empty
    // room.
    expect((await game(code)).state.pause).toMatchObject({
      kind: "paused",
      unattended: true,
    });
    const told = (await tv.settled()).filter(({ type }) => type === "events");
    expect(JSON.stringify(told)).toContain("unattended");
    await ring(code, "grace:0");
    await ring(code, "grace:1");
    expect(Object.keys(await timers(code))).toEqual(["abandoned"]);
    expect(tv.socket.readyState).toBe(WebSocket.OPEN);
  });
});

describe("A player comes back", () => {
  it("resumes a match everybody left, from the phone they had added", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const { credentials: phone, inbox } = await addPhone(alex, code, 0);
    await turnOf(code, 0);
    await drop(guests[0].inbox);
    await drop(inbox);
    await drop(alex);
    await vi.waitFor(async () =>
      expect((await game(code)).state.pause).toMatchObject({
        unattended: true,
      }),
    );
    // They come back later than the minute in which it goes on by itself.
    await run(
      code,
      "UPDATE state SET json=json_set(json,'$.pause.startedAt',?)",
      Date.now() - 60_000,
    );

    const back = await connect(phone);
    expect(back.welcome.you.seat).toBe(0);
    expect(back.welcome.snapshot?.pause).toMatchObject({ unattended: true });
    const { seq } = await game(code);
    expect(await back.inbox.act(seq, "ResumeGame")).toBe("ack");
    expect((await game(code)).state.pause ?? null).toBeNull();
    expect((await seatOf(code, 0)).online).toBe(true);
    expect((await game(code)).state.players[0].control).toBe("human");
  });

  it("comes back to a match from whichever device quit it", async () => {
    const { code, host, alex, guests, start } = await table(["Bo"], false);
    expect(await alex.op({ type: "add-local", seat: 2, name: "Sam" })).toBe(
      "ack",
    );
    const { credentials: phone, inbox } = await addPhone(alex, code, 0);
    await start();
    const quit = async (credentials: RoomCredentials) =>
      (await leave(credentials)).json();
    // The phone is in a pocket: it plays for both, and the computer may return.
    expect(await quit(host)).toEqual({ ok: true, seatKept: true });
    expect((await alex.closed).reason).toBe("Left room");
    expect(await seatOf(code, 0)).toMatchObject({ online: true });
    expect(await seatOf(code, 2)).toMatchObject({ controller: 0 });
    expect(await inbox.act(await turnOf(code, 2), "Roll", 2)).toBe("ack");
    // Its battery dies. The computer is all that is left, and it still opens.
    await drop(inbox);
    const computer = await connect(host);
    expect(computer.welcome.you).toEqual({ seat: 0, member: null });
    expect((await lobbyOf(code)).hostSeat).toBe(0);
    expect(await computer.inbox.act(await turnOf(code, 0), "Roll")).toBe("ack");
    // The same goes for the phone, and for whoever quits last.
    await connect(phone);
    expect(await quit(phone)).toEqual({ ok: true, seatKept: true });
    expect(await quit(host)).toEqual({ ok: true, seatKept: true });
    expect((await seatOf(code, 0)).online).toBe(false);
    expect((await connect(phone)).welcome.you).toMatchObject({
      seat: 0,
      linked: true,
    });
    expect((await seatOf(code, 0)).online).toBe(true);
    expect(await guests[0].inbox.settled()).not.toEqual([]);
  });

  it("plays on two windows of one phone, the older asleep behind", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const asleep = guests[0];
    const front = await connect(asleep.credentials);
    expect(front.welcome.you.seat).toBe(1);
    expect((await seatOf(code, 1)).devices).toBeUndefined();
    expect(await front.inbox.act(await turnOf(code, 1), "Roll")).toBe("ack");
    // The browser puts the old one away: the player never left.
    await alex.settled();
    await drop(asleep.inbox);
    expect((await seatOf(code, 1)).online).toBe(true);
    expect((await timers(code))["grace:1"]).toBeUndefined();
  });
});

describe("A player adds a device to their place", () => {
  it("plays the same place in the lobby, with a code nobody else sees", async () => {
    const { code, alex, guests } = await table(["Bo"], false);
    const bo = guests[0].inbox;
    const tv = (await connect(await addScreen(code))).inbox;
    const before = Date.now();
    const link = await bo.link(1);
    expect(link).toMatchObject({
      seat: 1,
      key: expect.stringMatching(/^[a-f0-9]{32}$/),
    });
    expect(link.expiresAt).toBeGreaterThanOrEqual(before + LINK_LIFETIME);
    expect(link.expiresAt).toBeLessThanOrEqual(Date.now() + LINK_LIFETIME);
    const credentials = await scan(code, link.key);
    expect(credentials).toEqual({
      roomCode: code,
      seat: 1,
      token: expect.stringMatching(/^[a-f0-9]{64}$/),
      linked: true,
    });
    const phone = await connect(credentials);
    expect(phone.welcome.you).toEqual({ seat: 1, member: null, linked: true });
    // The room stores neither the code nor a token, and tells nobody.
    const kept = await stored(code);
    for (const secret of [link.key, credentials.token])
      expect(kept).not.toContain(secret);
    for (const inbox of [alex, tv, bo, phone.inbox]) await inbox.settled();
    for (const inbox of [alex, tv, phone.inbox])
      expect(inbox.frames.join()).not.toContain(link.key);
    for (const inbox of [alex, tv, bo, phone.inbox])
      expect(inbox.frames.join()).not.toContain(credentials.token);

    const shown = await seatOf(code, 1);
    expect(shown).toMatchObject({ name: "Bo", online: true, devices: 2 });
    expect(await seatOf(code, 0)).not.toHaveProperty("devices");
    // The phone changes what its player may change, and nothing else.
    expect(
      await phone.inbox.op({ type: "add-local", seat: 2, name: "Sam" }),
    ).toBe("ack");
    expect(await seatOf(code, 2)).toMatchObject({ controller: 1 });
    expect(await phone.inbox.op({ type: "lock", locked: true })).toBe(
      "host-only",
    );
    // Two windows of one device are still one device.
    await connect(credentials);
    expect((await seatOf(code, 1)).devices).toBe(2);
  });

  it("answers from either device, during a match too, and only once", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const bo = guests[0].inbox;
    const phone = await addPhone(bo, code, 1);
    expect(phone.welcome.snapshot?.players).toHaveLength(2);
    const seq = await turnOf(code, 1);
    await Promise.all([alex, bo, phone.inbox].map((each) => each.settled()));
    expect(await phone.inbox.act(seq, "Roll")).toBe("ack");
    expect(await bo.act(seq, "Roll")).toBe("stale");
    const seen = await Promise.all(
      [alex, bo, phone.inbox].map(async (each) =>
        (await each.settled()).filter((message) => message.type === "events"),
      ),
    );
    expect(seen[0].length).toBeGreaterThan(0);
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
    expect(
      seen[0].flatMap((batch) =>
        batch.events.filter((event) => event.type === "DiceRolled"),
      ),
    ).toHaveLength(1);

    // Both at the very same moment: one is taken, the other is told why.
    const next = await turnOf(code, 1);
    const answers = await Promise.all([
      bo.act(next, "Roll"),
      phone.inbox.act(next, "Roll"),
    ]);
    expect(answers.filter((answer) => answer === "ack")).toHaveLength(1);
    expect(["stale", "randomness-pending"]).toContain(
      answers.find((answer) => answer !== "ack"),
    );
    expect(phone.inbox.socket.readyState).toBe(WebSocket.OPEN);
    // What one of them looks at shows on the other, and on nobody's twice.
    expect(await phone.inbox.act(0, "Roll", 0)).toBe("not-your-seat");
  });

  it("takes a code once, and never an old, a replaced or a foreign one", async () => {
    const { code, alex, guests } = await table(["Bo"], false);
    const bo = guests[0].inbox;
    const path = `/${code}/link`;
    const first = await bo.link(1);
    await connect(await scan(code, first.key));
    expect(await refusal(path, { key: first.key })).toBe("409 link-expired");

    const second = await bo.link(1);
    const third = await bo.link(1);
    expect(await refusal(path, { key: second.key })).toBe("409 link-expired");
    await run(code, "UPDATE links SET expires_at=?", Date.now());
    expect(await refusal(path, { key: third.key })).toBe("409 link-expired");

    for (const body of [
      {},
      null,
      { key: "short" },
      { key: "A".repeat(32) },
      { key: "f".repeat(32) },
      { key: "f".repeat(32), seat: 0 },
    ])
      expect(await refusal(path, body)).toBe("409 link-expired");
    expect(await refusal("/ABC/link", { key: "f".repeat(32) })).toBe(
      "400 invalid-room",
    );

    // Two phones scan the same code at once: the place gets one of them.
    const { key } = await bo.link(1);
    const both = await Promise.all([scan(code, key), scan(code, key)]);
    const answers = await Promise.all(both.map(seatedOrGone));
    expect(answers.sort()).toEqual([UNLINKED_REASON, "seated"].sort());
    expect(await refusal(path, { key })).toBe("409 link-expired");

    for (const seat of [0, 2])
      expect(await bo.op({ type: "link-device", seat })).toBe("not-your-seat");
    // A code of another room opens nothing here.
    const other = await table([], false);
    const elsewhere = await other.alex.link(0);
    expect(await refusal(path, { key: elsewhere.key })).toBe(
      "409 link-expired",
    );
    expect(await alex.op({ type: "lock", locked: true })).toBe("ack");
    const waiting = await connect(await join(code, "Cam"));
    expect(await waiting.inbox.op({ type: "link-device", seat: 0 })).toBe(
      "not-seated",
    );
    // The lock is for newcomers: Bo is already in the room.
    expect((await scan(code, (await bo.link(1)).key)).seat).toBe(1);
  });

  it("scans again when the answer got lost, until a device has connected", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const bo = guests[0].inbox;
    const { key } = await bo.link(1);
    // The network went, or the page of a scanner closed before it connected.
    const lost = await scan(code, key);
    const phone = await connect(await scan(code, key));
    expect(phone.welcome.you).toMatchObject({ seat: 1, linked: true });
    expect(await farewell(lost)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: UNLINKED_REASON,
    });
    expect(await run(code, "SELECT * FROM devices")).toHaveLength(1);
    // Now it has served, even once that phone is away.
    await drop(phone.inbox);
    expect(await refusal(`/${code}/link`, { key })).toBe("409 link-expired");
    expect(alex.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("gives up the place in line of whoever scans their own code after all", async () => {
    const { code, guests } = await table(["Bo"]);
    const bo = guests[0].inbox;
    // Their phone scanned the code of the room first, during the match.
    const waiting = await connect(await join(code, "Bo"));
    const asleep = await join(code, "Bo");
    const other = await connect(await join(code, "Cam"));
    expect((await lobbyOf(code)).waiting).toHaveLength(3);
    for (const line of [waiting.credentials, asleep]) {
      const { key } = await bo.link(1);
      const linked = await enter(`/${code}/link`, { key, waiting: line.token });
      expect(linked.seat).toBe(1);
      await connect(linked);
    }
    expect(await waiting.inbox.closed).toEqual({
      code: 1008,
      reason: "Left room",
    });
    expect(await farewell(asleep)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: "Left room",
    });
    expect((await lobbyOf(code)).waiting).toMatchObject([{ name: "Cam" }]);
    // It says nothing about people who have a seat, or about anybody else.
    const { key } = await bo.link(1);
    const third = await enter(`/${code}/link`, {
      key,
      waiting: guests[0].credentials.token,
    });
    expect(third.seat).toBe(1);
    expect(bo.socket.readyState).toBe(WebSocket.OPEN);
    expect(other.inbox.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("dies with the place it was for", async () => {
    const { code, alex, guests } = await table(["Bo", "Cam"], false);
    const [bo, cam] = guests;
    const removed = await bo.inbox.link(1);
    const phone = await addPhone(cam.inbox, code, 2);
    const left = await cam.inbox.link(2);
    expect(await alex.op({ type: "remove-player", seat: 1 })).toBe("ack");
    expect(await alex.op({ type: "lock", locked: false })).toBe("ack");
    await drop(phone.inbox);
    expect((await leave(cam.credentials)).status).toBe(200);
    // Other people sit there now: neither code may lead to them.
    expect((await join(code, "Dee")).seat).toBe(1);
    expect((await join(code, "Eve")).seat).toBe(2);
    for (const { key } of [removed, left])
      expect(await refusal(`/${code}/link`, { key })).toBe("409 link-expired");
    expect(await run(code, "SELECT * FROM links")).toEqual([]);
    expect(await run(code, "SELECT * FROM devices")).toEqual([]);
  });

  it("keeps four devices at most, and the last one asleep makes way", async () => {
    const { code, alex } = await table([], false);
    const phones: Awaited<ReturnType<typeof connect>>[] = [];
    while (phones.length < MAX_LINKED_DEVICES)
      phones.push(await addPhone(alex, code, 0));
    expect((await seatOf(code, 0)).devices).toBe(MAX_LINKED_DEVICES + 1);
    await age(code, 11_000);
    const { key } = await alex.link(0);
    expect(await refusal(`/${code}/link`, { key })).toBe(
      "409 too-many-devices",
    );
    // The refusal does not use the code up: one phone goes, the next comes in.
    await drop(phones[1].inbox);
    const next = await connect(await scan(code, key));
    expect((await seatOf(code, 0)).devices).toBe(MAX_LINKED_DEVICES + 1);
    expect(await farewell(phones[1].credentials)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: UNLINKED_REASON,
    });
    // One that has just been added is not taken for one that is gone.
    await drop(next.inbox);
    expect(
      await refusal(`/${code}/link`, { key: (await alex.link(0)).key }),
    ).toBe("409 too-many-devices");
  });

  it("disconnects the devices a player added, with every code they could have shown", async () => {
    const { code, alex, guests } = await table(["Bo"], false);
    const bo = guests[0].inbox;
    expect(await alex.op({ type: "add-local", seat: 2, name: "Sam" })).toBe(
      "ack",
    );
    const lost = await addPhone(alex, code, 0);
    const kept = await addPhone(alex, code, 0);
    const friend = await addPhone(bo, code, 1);
    // The lost phone could have asked for codes of its own.
    const own = await lost.inbox.link(0);
    const local = await lost.inbox.link(2);
    expect(await kept.inbox.op({ type: "unlink-devices" })).toBe("ack");
    expect(await lost.inbox.closed).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: UNLINKED_REASON,
    });
    for (const { key } of [own, local])
      expect(await refusal(`/${code}/link`, { key })).toBe("409 link-expired");
    // It stays out after the room slept, and nobody else lost anything.
    await evictDurableObject(roomOf(code));
    expect(await farewell(lost.credentials)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: UNLINKED_REASON,
    });
    expect((await seatOf(code, 0)).devices).toBe(2);
    expect((await seatOf(code, 1)).devices).toBe(2);
    // The device the player came with is theirs whoever asks.
    expect(await alex.op({ type: "unlink-devices" })).toBe("ack");
    expect((await kept.inbox.closed).reason).toBe(UNLINKED_REASON);
    expect(alex.socket.readyState).toBe(WebSocket.OPEN);
    expect(friend.inbox.socket.readyState).toBe(WebSocket.OPEN);
    expect(await seatOf(code, 0)).not.toHaveProperty("devices");
  });

  it("moves with its player to an empty corner, and so does a code already shown", async () => {
    const { code, alex, start } = await table([], false);
    // A bot has held the corner Bo would have had until the match starts.
    for (const seat of [1, 2, 3])
      expect(await alex.op({ type: "add-bot", seat })).toBe("ack");
    const bo = await connect(await join(code, "Bo"));
    expect(bo.credentials.seat).toBe(4);
    const phone = await addPhone(bo.inbox, code, 4);
    const shown = await bo.inbox.link(4);
    expect(await alex.op({ type: "remove-bot", seat: 2 })).toBe("ack");
    await start();
    const moved = await phone.inbox.next("welcome");
    expect(moved.you).toEqual({ seat: 2, member: null, linked: true });
    expect((await bo.inbox.next("welcome")).you).toEqual({
      seat: 2,
      member: null,
    });
    expect((await scan(code, shown.key)).seat).toBe(2);
    await drop(phone.inbox);
    const again = await connect(phone.credentials);
    expect(again.welcome.you.seat).toBe(2);
    expect(await again.inbox.act(await turnOf(code, 2), "Roll")).toBe("ack");
  });

  it("comes back after a while without missing an event", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const phone = await addPhone(guests[0].inbox, code, 1);
    await drop(phone.inbox);
    const seq = await turnOf(code, 0);
    expect(await alex.act(seq, "Roll")).toBe("ack");
    const now = (await game(code)).seq;
    const again = await connect(phone.credentials, seq);
    expect(again.welcome).toMatchObject({
      seq: now,
      snapshot: null,
      you: { seat: 1, linked: true },
    });
    expect(await again.inbox.next("events")).toMatchObject({
      fromSeq: seq + 1,
      toSeq: now,
    });
    // The computer of the same player may ask for the same at the same time.
    expect((await guests[0].inbox.sync(seq)).snapshot).toBeNull();
  });

  it("gets no code for a device its player disconnects at that moment", async () => {
    const { code, alex } = await table([], false);
    const phone = await addPhone(alex, code, 0);
    await runInDurableObject(roomOf(code), async (instance, durable) => {
      type Own = { device: string | null };
      const room = instance as unknown as {
        offerLink(socket: WebSocket, id: string, seat: Seat): Promise<void>;
        handleLobby(
          socket: WebSocket,
          attachment: Own,
          message: unknown,
        ): Promise<void>;
      };
      const [mine, added] = [true, false].map((first) =>
        durable
          .getWebSockets()
          .find(
            (socket) =>
              ((socket.deserializeAttachment() as Own).device === null) ===
              first,
          ),
      ) as [WebSocket, WebSocket];
      const asked = room.offerLink(added, "late", 0);
      await room.handleLobby(mine, mine.deserializeAttachment() as Own, {
        type: "lobby",
        id: "unlink",
        op: { type: "unlink-devices" },
      });
      await asked;
    });
    expect((await phone.inbox.closed).reason).toBe(UNLINKED_REASON);
    expect(await run(code, "SELECT * FROM links")).toEqual([]);
  });

  it("stays the same device while the room sleeps", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const tv = await connect(await addScreen(code));
    const phone = await addPhone(guests[0].inbox, code, 1);
    guests[0].inbox.send({ type: "display", tv: true });
    await guests[0].inbox.settled();
    const before = await lobbyOf(code);
    await evictDurableObject(roomOf(code));
    expect(await lobbyOf(code)).toEqual(before);
    expect((await phone.inbox.sync()).you).toMatchObject({ linked: true });
    expect((await tv.inbox.sync()).you.screen).toBe(tv.welcome.you.screen);
    expect(await tv.inbox.act(0, "Roll")).toBe("not-seated");
    expect(await alex.op({ type: "unlink-devices" })).toBe("ack");
    expect(phone.inbox.socket.readyState).toBe(WebSocket.OPEN);
  });
});

describe("A player who shared a screen takes their own phone", () => {
  it("leaves that screen in the lobby", async () => {
    const { code, alex } = await table(["Bo"], false);
    expect(await alex.op({ type: "add-local", seat: 2, name: "Sam" })).toBe(
      "ack",
    );
    const { key } = await alex.link(2);
    // Nothing changes before their phone connects, even when a scan came to
    // nothing: they still have the screen they share.
    const lost = await scan(code, key);
    expect(await (await leave(lost)).json()).toEqual({
      ok: true,
      seatKept: false,
    });
    await scan(code, key);
    const credentials = await scan(code, key);
    expect(credentials).toMatchObject({ seat: 2, linked: true });
    expect(await seatOf(code, 2)).toMatchObject({
      name: "Sam",
      controller: 0,
      online: true,
    });
    expect(await run(code, "SELECT * FROM devices")).toHaveLength(1);
    const sam = await connect(credentials);
    expect(await seatOf(code, 2)).toMatchObject({
      name: "Sam",
      controller: null,
      online: true,
    });
    expect((await alex.news())?.seats[2]).toMatchObject({ controller: null });
    expect(await run(code, "SELECT * FROM devices")).toEqual([]);
    expect(await refusal(`/${code}/link`, { key })).toBe("409 link-expired");
    // They are a player like any other now: the phone is all they have.
    expect(sam.welcome.you).toEqual({ seat: 2, member: null });
    expect(await seatOf(code, 2)).not.toHaveProperty("devices");
    expect(await alex.op({ type: "link-device", seat: 2 })).toBe(
      "not-your-seat",
    );
    expect(await alex.op({ type: "remove-local", seat: 2 })).toBe("not-local");
    expect(await alex.op({ type: "transfer-host", seat: 2 })).toBe("ack");
    expect((await leave(sam.credentials)).status).toBe(200);
    expect(await seatOf(code, 2)).toMatchObject({ control: null });
    expect((await lobbyOf(code)).seats[0].name).toBe("Alex");
  });

  it("plays on during a match, on the shared screen until the phone connects", async () => {
    const { code, alex, start } = await table([], false);
    expect(await alex.op({ type: "add-local", seat: 1, name: "Sam" })).toBe(
      "ack",
    );
    await start();
    const credentials = await scan(code, (await alex.link(1)).key);
    expect((await timers(code))["grace:1"]).toBeUndefined();
    expect(await alex.act(await turnOf(code, 1), "Roll", 1)).toBe("ack");
    const sam = await connect(credentials);
    const seq = await turnOf(code, 1);
    expect(await alex.act(seq, "Roll", 1)).toBe("not-your-seat");
    expect((await timers(code))["grace:1"]).toBeUndefined();
    expect(await sam.inbox.act(seq, "Roll")).toBe("ack");
    // Alex goes away alone.
    await drop(alex);
    await vi.waitFor(async () =>
      expect((await timers(code))["grace:0"]).toBeDefined(),
    );
    expect((await timers(code))["grace:1"]).toBeUndefined();
  });

  it("ends the requests for a place its player has just taken back", async () => {
    const { code, alex, start } = await table([], false);
    expect(await alex.op({ type: "add-local", seat: 1, name: "Sam" })).toBe(
      "ack",
    );
    await start();
    const { key } = await alex.link(1);
    const cam = await connect(await join(code, "Cam"));
    // Nobody at that screen has answered for more than a minute.
    for (let count = 0; count < 3; count++) await expire(code, 1);
    expect(await cam.inbox.op({ type: "claim-seat", seat: 1 })).toBe("ack");
    const sam = await connect(await scan(code, key));
    expect((await lobbyOf(code)).waiting[0].wants).toBeNull();
    // Sam goes away much later: that is no reason to bring the request back.
    await drop(sam.inbox);
    await vi.waitFor(async () =>
      expect((await timers(code))["grace:1"]).toBeDefined(),
    );
    await ring(code, "grace:1");
    const later = await lobbyOf(code);
    expect(later.seats[1].absent).toBe(true);
    expect(later.waiting[0].wants).toBeNull();
  });
});

describe("Devices of one player come and go", () => {
  it("counts them as away once all of them are, and back with any of them", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const bo = guests[0].inbox;
    const phone = await addPhone(bo, code, 1);
    await alex.settled();
    await drop(bo);
    await vi.waitFor(async () =>
      expect(await seatOf(code, 1)).not.toHaveProperty("devices"),
    );
    const said = await alex.settled();
    expect(said.filter((message) => message.type === "presence")).toEqual([]);
    expect(said.some((message) => message.type === "lobby")).toBe(true);
    expect((await seatOf(code, 1)).online).toBe(true);
    expect((await timers(code))["grace:1"]).toBeUndefined();

    await drop(phone.inbox);
    expect(await alex.next("presence")).toMatchObject({
      seat: 1,
      status: "away",
    });
    await vi.waitFor(async () =>
      expect((await timers(code))["grace:1"]).toBeDefined(),
    );
    await ring(code, "grace:1");
    expect((await seatOf(code, 1)).absent).toBe(true);

    await connect(phone.credentials);
    expect(await seatOf(code, 1)).toMatchObject({ online: true });
    expect(await seatOf(code, 1)).not.toHaveProperty("absent");
    expect((await timers(code))["grace:1"]).toBeUndefined();
  });

  it("hands everything over to the phone when the computer leaves", async () => {
    const { code, host, alex, guests } = await table(["Bo"], false);
    expect(await alex.op({ type: "add-local", seat: 2, name: "Sam" })).toBe(
      "ack",
    );
    const phone = await addPhone(alex, code, 0);
    const other = await addPhone(alex, code, 0);
    const shown = await alex.link(0);
    await phone.inbox.settled();
    expect(await (await leave(host)).json()).toEqual({
      ok: true,
      seatKept: false,
    });
    expect(await alex.closed).toEqual({ code: 1008, reason: "Left room" });
    expect(await farewell(host)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: "Left room",
    });
    // Nor does the code it showed as it left let anyone in.
    expect(await refusal(`/${code}/link`, { key: shown.key })).toBe(
      "409 link-expired",
    );
    // The phone learns that the place is its own from now on.
    expect((await phone.inbox.next("welcome")).you).toEqual({
      seat: 0,
      member: null,
    });
    const lobby = await lobbyOf(code);
    expect(lobby.hostSeat).toBe(0);
    expect(lobby.seats[0]).toMatchObject({
      name: "Alex",
      online: true,
      devices: 2,
    });
    expect(lobby.seats[2]).toMatchObject({ controller: 0, online: true });
    // The other phone cannot be the one that stays when this one says so.
    expect(await phone.inbox.op({ type: "unlink-devices" })).toBe("ack");
    expect((await other.inbox.closed).reason).toBe(UNLINKED_REASON);
    // It is the last one: leaving frees the place and Sam's with it.
    expect((await leave(phone.credentials)).status).toBe(200);
    expect(await lobbyOf(code)).toMatchObject({ hostSeat: 1 });
    expect((await seatOf(code, 0)).control).toBeNull();
    expect((await seatOf(code, 2)).control).toBeNull();
    expect(guests[0].inbox.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("closes only the phone that leaves", async () => {
    const { code, alex } = await table(["Bo"], false);
    const phone = await addPhone(alex, code, 0);
    const twin = await connect(phone.credentials);
    expect((await leave(phone.credentials)).status).toBe(200);
    for (const { inbox } of [phone, twin])
      expect(await inbox.closed).toEqual({ code: 1008, reason: "Left room" });
    // A tab of it that slept hears why, instead of a room that does not answer.
    expect(await farewell(phone.credentials)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: "Left room",
    });
    expect(alex.socket.readyState).toBe(WebSocket.OPEN);
    expect((await alex.news())?.seats[0]).toMatchObject({
      name: "Alex",
      online: true,
    });
  });

  it("tells a phone that slept that its player left the lobby", async () => {
    const { code, host, alex } = await table(["Bo"], false);
    const phone = await addPhone(alex, code, 0);
    await drop(phone.inbox);
    expect((await leave(host)).status).toBe(200);
    expect((await seatOf(code, 0)).control).toBeNull();
    // Without a reason it would only see a room that does not answer.
    expect(await farewell(phone.credentials)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: "Left room",
    });
    // So does another tab of the computer.
    expect(await farewell(host)).toEqual({
      code: NOT_ADMITTED_CODE,
      reason: "Left room",
    });
  });

  it("puts out every device of a player the leader removes or replaces", async () => {
    const lobby = await table(["Bo"], false);
    const first = await addPhone(lobby.guests[0].inbox, lobby.code, 1);
    expect(await lobby.alex.op({ type: "remove-player", seat: 1 })).toBe("ack");
    const removed = { code: NOT_ADMITTED_CODE, reason: REMOVED_REASON };
    expect(await first.inbox.closed).toEqual(removed);
    expect(await lobby.guests[0].inbox.closed).toEqual(removed);
    expect(await farewell(first.credentials)).toEqual(removed);

    const { code, alex, guests } = await table(["Bo"]);
    const phone = await addPhone(guests[0].inbox, code, 1);
    const { key } = await guests[0].inbox.link(1);
    const cam = await connect(await join(code, "Cam"));
    await drop(phone.inbox);
    await drop(guests[0].inbox);
    await vi.waitFor(async () =>
      expect((await timers(code))["grace:1"]).toBeDefined(),
    );
    await ring(code, "grace:1");
    expect(
      await alex.op({
        type: "replace-bot",
        member: cam.welcome.you.member,
        seat: 1,
      }),
    ).toBe("ack");
    expect(await refusal(`/${code}/link`, { key })).toBe("409 link-expired");
    for (const credentials of [guests[0].credentials, phone.credentials])
      expect(await farewell(credentials)).toEqual({
        code: SEAT_GIVEN_CODE,
        reason: "Cam",
      });
    expect(await seatOf(code, 1)).toMatchObject({ name: "Cam", online: true });
    expect(await seatOf(code, 1)).not.toHaveProperty("devices");
  });
});

describe("A computer shows the board while a phone answers", () => {
  it("takes the answers whenever no other device of its player is there", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const bo = guests[0].inbox;
    const show = (tv: boolean) => bo.send({ type: "display", tv });
    show(true);
    await vi.waitFor(async () =>
      expect(await alex.news()).toMatchObject({
        tv: true,
        seats: { 1: { tvOnly: true } },
      }),
    );
    // Saying it twice is no news.
    show(true);
    await bo.settled();
    expect(await alex.settled()).toEqual([]);

    const phone = await addPhone(bo, code, 1);
    const both = await alex.news();
    expect(both?.tv).toBe(true);
    expect(both?.seats[1]).toMatchObject({ devices: 2 });
    expect(both?.seats[1]).not.toHaveProperty("tvOnly");

    await drop(phone.inbox);
    await vi.waitFor(async () =>
      expect((await bo.news())?.seats[1].tvOnly).toBe(true),
    );
    // It really can answer: the room knows one player, not a display.
    expect(await bo.act(await turnOf(code, 1), "Roll")).toBe("ack");

    const back = await connect(phone.credentials);
    expect((await bo.news())?.seats[1]).not.toHaveProperty("tvOnly");
    // Two televisions and no hand: either of them answers.
    back.inbox.send({ type: "display", tv: true });
    await back.inbox.settled();
    expect(await seatOf(code, 1)).toMatchObject({ devices: 2, tvOnly: true });
    show(false);
    await bo.settled();
    expect(await seatOf(code, 1)).not.toHaveProperty("tvOnly");
    expect((await lobbyOf(code)).tv).toBe(true);
  });

  it("does so for the players who share that screen", async () => {
    const { code, alex } = await table([], false);
    expect(await alex.op({ type: "add-local", seat: 1, name: "Sam" })).toBe(
      "ack",
    );
    alex.send({ type: "display", tv: true });
    await alex.settled();
    expect(await seatOf(code, 1)).toMatchObject({ tvOnly: true });
    const sam = await connect(await scan(code, (await alex.link(1)).key));
    expect(sam.welcome.lobby.seats[1]).not.toHaveProperty("tvOnly");
    expect(sam.welcome.lobby.seats[0]).toMatchObject({ tvOnly: true });
  });

  it("notices that one of two windows of the same computer closed", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const window = guests[0].inbox;
    const onTv = await connect(guests[0].credentials);
    onTv.inbox.send({ type: "display", tv: true });
    await onTv.inbox.settled();
    expect(await seatOf(code, 1)).not.toHaveProperty("tvOnly");
    await alex.settled();
    await drop(window);
    await vi.waitFor(async () =>
      expect((await onTv.inbox.news())?.seats[1].tvOnly).toBe(true),
    );
  });

  it("answers although one of its connections was given up before it opened", async () => {
    const { code, guests } = await table(["Bo"]);
    const phone = await addPhone(guests[0].inbox, code, 1);
    // The computer reloads: its first connection never says a word.
    await drop(guests[0].inbox);
    await upgrade(guests[0].credentials);
    const bo = (await connect(guests[0].credentials)).inbox;
    bo.send({ type: "display", tv: true });
    await bo.settled();
    expect(await seatOf(code, 1)).not.toHaveProperty("tvOnly");
    await drop(phone.inbox);
    await vi.waitFor(async () =>
      expect((await bo.news())?.seats[1].tvOnly).toBe(true),
    );
    // A phone on its way counts from the moment it asks for the room.
    const back = await upgrade(phone.credentials);
    expect(await seatOf(code, 1)).toMatchObject({ tvOnly: true });
    await back.sync();
    expect((await bo.news())?.seats[1]).not.toHaveProperty("tvOnly");
  });

  it("tells the others when the table is no longer on a television", async () => {
    const { alex, guests } = await table(["Bo"]);
    const bo = guests[0].inbox;
    bo.send({ type: "display", tv: true });
    await bo.settled();
    expect((await alex.news())?.tv).toBe(true);
    await drop(bo);
    // Phones around it would otherwise go on without a board.
    await vi.waitFor(async () => {
      const lobby = await alex.news();
      expect(lobby).not.toBeNull();
      expect(lobby?.tv).toBeUndefined();
    });
  });

  it("answers for a phone that died without a word, until it moves again", async () => {
    const { code, alex, guests } = await table(["Bo"]);
    const bo = guests[0].inbox;
    const phone = await addPhone(bo, code, 1);
    bo.send({ type: "display", tv: true });
    await bo.settled();
    expect(await seatOf(code, 1)).not.toHaveProperty("tvOnly");
    // Its battery is empty: the connection still looks open for a long while.
    await expire(code, 1);
    await vi.waitFor(async () =>
      expect((await bo.news())?.seats[1].tvOnly).toBe(true),
    );
    // The computer answers, and keeps answering: the phone is still silent.
    expect(await bo.act(await turnOf(code, 1), "Roll")).toBe("ack");
    expect(await seatOf(code, 1)).toMatchObject({ tvOnly: true });
    expect(await seatOf(code, 1)).not.toHaveProperty("missed");
    phone.inbox.send({ type: "ping", t: 1 });
    await phone.inbox.next("pong");
    expect(await seatOf(code, 1)).toMatchObject({ tvOnly: true });
    await alex.settled();
    phone.inbox.send({ type: "here" });
    await phone.inbox.settled();
    expect((await alex.news())?.seats[1]).not.toHaveProperty("tvOnly");
    // A computer on its own, or two phones, have no television to fall back on.
    bo.send({ type: "display", tv: false });
    await bo.settled();
    await expire(code, 1);
    expect(await seatOf(code, 1)).not.toHaveProperty("tvOnly");
  });
});

describe("A room from before screens and devices", () => {
  it("wakes up, plays on, and accepts both", async () => {
    const { code, host, alex, guests } = await table(["Bo"]);
    const seq = await turnOf(code, 1);
    // The previous build has none of these tables, and fewer attachment fields.
    await runInDurableObject(roomOf(code), (_instance, durable) => {
      for (const name of ["screens", "devices", "links"])
        durable.storage.sql.exec(`DROP TABLE ${name}`);
      for (const socket of durable.getWebSockets()) {
        const {
          screen: _screen,
          device: _device,
          ...saved
        } = socket.deserializeAttachment() as Record<string, unknown>;
        socket.serializeAttachment(saved);
      }
    });
    await evictDurableObject(roomOf(code));
    const lobby = await lobbyOf(code);
    expect(lobby).toMatchObject({ status: "playing", hostSeat: 0 });
    expect(lobby).not.toHaveProperty("screens");
    expect(lobby).not.toHaveProperty("tv");
    for (const seat of lobby.seats) {
      expect(seat).not.toHaveProperty("devices");
      expect(seat).not.toHaveProperty("tvOnly");
    }
    expect((await guests[0].inbox.sync()).you).toEqual({
      seat: 1,
      member: null,
    });
    expect(await guests[0].inbox.act(seq, "Roll")).toBe("ack");
    const tv = await connect(await addScreen(code));
    expect(tv.welcome.snapshot?.players).toHaveLength(2);
    const phone = await addPhone(guests[0].inbox, code, 1);
    expect((await seatOf(code, 1)).devices).toBe(2);
    expect(await phone.inbox.act(await turnOf(code, 1), "Roll")).toBe("ack");
    // A new connection of the same device takes its own old one's place.
    const again = await connect(host);
    expect((await seatOf(code, 0)).online).toBe(true);
    expect(await seatOf(code, 0)).not.toHaveProperty("devices");
    await drop(alex);
    expect(again.inbox.socket.readyState).toBe(WebSocket.OPEN);
    expect(await timers(code)).not.toHaveProperty("grace:0");
  });

  it("does not write anything more for the tables it already has", async () => {
    const { code } = await table([], false);
    const written = await runInDurableObject(
      roomOf(code),
      (instance, durable) => {
        const { sql } = durable.storage;
        const exec = vi.spyOn(sql, "exec");
        (
          instance as unknown as { createPeopleTables(): void }
        ).createPeopleTables();
        const rows = exec.mock.results.reduce(
          (sum, { value }) =>
            sum + (value as SqlStorageCursor<never>).rowsWritten,
          0,
        );
        exec.mockRestore();
        return rows;
      },
    );
    expect(written).toBe(0);
  });
});
