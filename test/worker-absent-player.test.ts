import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  GameState,
  PublicState,
  Seat,
} from "../src/shared/engine/index.js";
import type {
  LobbyState,
  RoomCredentials,
  ServerMessage,
} from "../src/shared/protocol/index.js";
import {
  OPENED_ELSEWHERE_CODE,
  SEAT_GIVEN_CODE,
} from "../src/shared/protocol/index.js";
import { ROOM_ADMISSION_KEY } from "../src/worker/room-admission.js";

const origin = "https://example.test";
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
  /** The first lobby broadcast that shows this. */
  async lobby(test: (lobby: LobbyState) => boolean): Promise<LobbyState> {
    const message = await this.find(
      (entry): entry is Extract<ServerMessage, { type: "lobby" }> =>
        entry.type === "lobby" && test(entry.lobby),
    );
    return message.lobby;
  }
  /** "ack", or why the room refused this operation. */
  async op(op: Record<string, unknown>): Promise<string> {
    const id = crypto.randomUUID();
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
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await exports.default.fetch(
    new Request(`${origin}/api/rooms${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  expect(response.ok).toBe(true);
  return response.json<T>();
}
const join = (code: string, name: string) =>
  post<RoomCredentials>(`/${code}/join`, { name });
async function upgrade(credentials: RoomCredentials): Promise<Inbox> {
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
  if (!response.webSocket) throw new Error("Socket expected");
  return new Inbox(response.webSocket);
}
async function connect(credentials: RoomCredentials) {
  const inbox = await upgrade(credentials);
  inbox.send({ type: "sync", lastSeq: null });
  return { inbox, welcome: await inbox.next("welcome") };
}
/** The room's own view: over HTTP it only tells its phase and its lock. */
function lobbyOf(code: string): Promise<LobbyState> {
  return runInDurableObject(env.GAME_ROOM.getByName(code), (instance) =>
    (instance as unknown as { lobby(): LobbyState }).lobby(),
  );
}
const absentSeats = async (code: string) =>
  (await lobbyOf(code)).seats
    .filter((entry) => entry.absent)
    .map((entry) => entry.seat);

const roomOf = (code: string) => env.GAME_ROOM.getByName(code);
function read(code: string) {
  return runInDurableObject(roomOf(code), (_instance, durable) => {
    const sql = durable.storage.sql;
    return {
      state: JSON.parse(
        sql.exec<{ json: string }>("SELECT json FROM state WHERE id=1").one()
          .json,
      ) as GameState,
      timers: Object.fromEntries(
        sql
          .exec<{ kind: string; fire_at: number }>(
            "SELECT kind,fire_at FROM timers",
          )
          .toArray()
          .map(({ kind, fire_at }) => [kind, fire_at]),
      ),
      meta: sql
        .exec<{ k: string }>("SELECT k FROM meta ORDER BY k")
        .toArray()
        .map(({ k }) => k),
      locals: sql
        .exec<{ seat: Seat; controller: Seat }>(
          "SELECT seat,controller FROM local_seats ORDER BY seat",
        )
        .toArray(),
    };
  });
}
function edit(code: string, change: (state: GameState) => GameState) {
  return runInDurableObject(roomOf(code), (_instance, durable) => {
    const sql = durable.storage.sql;
    const { json } = sql
      .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
      .one();
    sql.exec(
      "UPDATE state SET json=? WHERE id=1",
      JSON.stringify(change(JSON.parse(json) as GameState)),
    );
  });
}
/** Puts this seat in front of a roll whose time ends at `deadline`. */
const turnOf = (code: string, seat: Seat, deadline: number) =>
  edit(code, (state) => ({
    ...state,
    activeSeat: seat,
    pending: { kind: "roll", seat, deadline },
  }));
/** Moves everything the room timed about its devices this far into the past. */
function pass(code: string, milliseconds: number) {
  return runInDurableObject(roomOf(code), (_instance, durable) => {
    for (const socket of durable.getWebSockets()) {
      const attachment = socket.deserializeAttachment() as {
        presentAt: number;
      };
      attachment.presentAt -= milliseconds;
      socket.serializeAttachment(attachment);
    }
    const sql = durable.storage.sql;
    for (const { k, v } of sql
      .exec<{ k: string; v: string }>(
        "SELECT k,v FROM meta WHERE k LIKE 'missed:%'",
      )
      .toArray()) {
      const missed = JSON.parse(v) as { since: number; last: number };
      missed.since -= milliseconds;
      missed.last -= milliseconds;
      sql.exec("UPDATE meta SET v=? WHERE k=?", JSON.stringify(missed), k);
    }
  });
}
/** Lets this person's whole decision run out, as its alarm would. */
async function expire(code: string, seat: Seat, seconds = 30): Promise<void> {
  await pass(code, seconds * 1_000);
  await turnOf(code, seat, Date.now() - 1);
  await runInDurableObject(roomOf(code), (_instance, durable) => {
    durable.storage.sql.exec("DELETE FROM timers WHERE kind='bot'");
    durable.storage.sql.exec(
      "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('decision',?)",
      Date.now() - 1,
    );
  });
  expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
}
async function drop(inbox: Inbox): Promise<void> {
  inbox.socket.close(1000);
  await inbox.closed;
}
/** Ends every reconnect grace that is running. */
async function endGrace(code: string): Promise<void> {
  await vi.waitFor(async () =>
    expect(
      Object.keys((await read(code)).timers).some((kind) =>
        kind.startsWith("grace:"),
      ),
    ).toBe(true),
  );
  await runInDurableObject(roomOf(code), (_instance, durable) =>
    durable.storage.sql.exec(
      "UPDATE timers SET fire_at=? WHERE kind LIKE 'grace:%'",
      Date.now() - 1,
    ),
  );
  expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
}

/** Keeps the room from playing the turn of someone who is gone, however slow the test is. */
async function holdBot(code: string): Promise<void> {
  await runInDurableObject(roomOf(code), async (_instance, durable) => {
    const later = Date.now() + 60_000;
    durable.storage.sql.exec(
      "UPDATE timers SET fire_at=? WHERE kind='bot'",
      later,
    );
    await durable.storage.setAlarm(later);
  });
}

/** A running match: the creator Alex, then these people, one device each. */
async function match(
  names: readonly string[],
  locals: readonly { by: number; name: string }[] = [],
  bots = 0,
) {
  const host = await post<RoomCredentials>("", { name: "Alex", bots });
  const code = host.roomCode;
  const credentials = [host];
  for (const name of names) credentials.push(await join(code, name));
  const inboxes: Inbox[] = [];
  for (const entry of credentials) inboxes.push((await connect(entry)).inbox);
  for (const { by, name } of locals) {
    const seat = (await lobbyOf(code)).seats.find((entry) => !entry.control);
    expect(
      await inboxes[by].op({ type: "add-local", seat: seat?.seat, name }),
    ).toBe("ack");
  }
  expect(await inboxes[0].op({ type: "start", fillBots: false })).toBe("ack");
  return { code, credentials, inboxes };
}
async function wait(code: string, name: string) {
  const credentials = await join(code, name);
  const { inbox, welcome } = await connect(credentials);
  expect(welcome.you.seat).toBeNull();
  return { credentials, inbox, member: welcome.you.member };
}
const playerOf = (state: PublicState | null, seat: Seat) =>
  state?.players.find((player) => player.seat === seat);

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

describe("A friend takes the place of a player who is gone", () => {
  it("keeps the seat through the grace, then hands it over with its turn and tells the former player", async () => {
    const { code, credentials, inboxes } = await match(["Bo", "Cam"]);
    const [alex, bo] = inboxes;
    const dee = await wait(code, "Dee");
    const give = () =>
      alex.op({ type: "replace-bot", member: dee.member, seat: 1 });
    // Bo is there, then only just disconnected: the place stays theirs.
    expect(await give()).toBe("player-present");
    await drop(bo);
    expect(await dee.inbox.op({ type: "claim-seat", seat: 1 })).toBe(
      "player-present",
    );
    expect(await give()).toBe("player-present");
    expect(await absentSeats(code)).toEqual([]);

    await turnOf(code, 1, Date.now() + 5_000);
    await endGrace(code);
    await holdBot(code);
    const told = await alex.lobby(({ seats }) => seats[1].absent === true);
    expect(told.seats[1]).toMatchObject({ name: "Bo", control: "human" });
    expect(told.hostSeat).toBe(0);
    expect(await dee.inbox.op({ type: "claim-seat", seat: 1 })).toBe("ack");
    expect((await lobbyOf(code)).waiting[0].wants).toBe(1);

    const before = playerOf((await read(code)).state, 1);
    const asked = Date.now();
    expect(await give()).toBe("ack");
    const { you, snapshot } = await dee.inbox.next("welcome");
    expect(you).toEqual({ seat: 1, member: null });
    expect(playerOf(snapshot, 1)).toEqual({ ...before, name: "Dee" });
    const after = await read(code);
    // The room no longer plays this turn: Dee gets the whole time to choose.
    expect(after.state.pending).toMatchObject({ kind: "roll", seat: 1 });
    expect(after.timers.bot).toBeUndefined();
    expect(after.timers.decision).toBeGreaterThanOrEqual(asked + 30_000);
    expect(after.timers["grace:1"]).toBeUndefined();
    expect(
      after.meta.filter((key) => /^(takeover|missed|claim):/.test(key)),
    ).toEqual([]);
    expect(await absentSeats(code)).toEqual([]);

    // Bo's token opens nothing any more, but says who plays there now, even
    // after the room slept.
    await evictDurableObject(roomOf(code));
    const back = await upgrade(credentials[1]);
    back.send({ type: "sync", lastSeq: null });
    expect(await back.closed).toEqual({ code: SEAT_GIVEN_CODE, reason: "Dee" });
    expect(back.messages).toEqual([]);
    const left = await exports.default.fetch(
      new Request(`${origin}/api/rooms/${code}/leave`, {
        method: "POST",
        headers: {
          Origin: origin,
          Authorization: `Bearer ${credentials[1].token}`,
        },
      }),
    );
    expect(left.status).toBe(401);
    // They can come back with the code and wait like anybody else.
    const again = await wait(code, "Bo");
    expect(await again.inbox.op({ type: "claim-seat", seat: 1 })).toBe(
      "player-present",
    );
  });

  it("counts a connected player as gone after two silent decisions, and any sign of life keeps their place", async () => {
    const { code, inboxes } = await match(["Bo"]);
    const [alex, bo] = inboxes;
    const cam = await wait(code, "Cam");
    const missed = async () => (await lobbyOf(code)).seats[1].missed ?? 0;
    const give = () =>
      alex.op({ type: "replace-bot", member: cam.member, seat: 1 });
    await expire(code, 1);
    expect(await missed()).toBe(1);
    expect(await absentSeats(code)).toEqual([]);
    expect(await give()).toBe("player-present");
    // An abandoned screen still syncs and measures its connection by itself.
    bo.send({ type: "ping", t: 1 });
    await bo.next("pong");
    bo.send({ type: "sync", lastSeq: null });
    await bo.next("welcome");
    expect(await missed()).toBe(1);
    // One decision each, but not in a row without a sign from Bo.
    bo.send({ type: "here" });
    await vi.waitFor(async () => expect(await missed()).toBe(0));
    await expire(code, 1);
    bo.send({
      type: "intent",
      id: "late",
      atSeq: 0,
      action: { type: "Roll" },
    });
    await bo.next("reject");
    expect(await missed()).toBe(0);
    await expire(code, 1);
    await expire(code, 1);
    expect(await absentSeats(code)).toEqual([1]);

    // Bo touches the screen right before the leader confirms.
    expect(await cam.inbox.op({ type: "claim-seat", seat: 1 })).toBe("ack");
    bo.send({ type: "here" });
    await vi.waitFor(async () => expect(await absentSeats(code)).toEqual([]));
    expect(await give()).toBe("player-present");
    expect((await lobbyOf(code)).waiting[0].wants).toBeNull();

    // This time nobody answers: the open screen learns who took the place.
    await expire(code, 1);
    await expire(code, 1);
    expect(await give()).toBe("ack");
    expect(await bo.closed).toEqual({ code: SEAT_GIVEN_CODE, reason: "Cam" });
    expect((await cam.inbox.next("welcome")).you.seat).toBe(1);
    const lobby = await lobbyOf(code);
    expect(lobby.seats[1]).toMatchObject({ name: "Cam", online: true });
    expect((await read(code)).timers["grace:1"]).toBeUndefined();
  });

  it("waits a whole minute when decisions are short, however many run out", async () => {
    const { code, inboxes } = await match(["Bo"]);
    const [alex, bo] = inboxes;
    const cam = await wait(code, "Cam");
    await edit(code, (state) => ({
      ...state,
      config: { ...state.config, decisionSeconds: 10 },
    }));
    const give = () =>
      alex.op({ type: "replace-bot", member: cam.member, seat: 1 });
    for (let count = 1; count <= 5; count++) {
      await expire(code, 1, 10);
      // Bo's own screen can ask from the first one.
      expect((await lobbyOf(code)).seats[1].missed).toBe(count);
      expect(await give()).toBe("player-present");
    }
    await expire(code, 1, 10);
    expect(await absentSeats(code)).toEqual([1]);
    // Any click starts the minute over.
    bo.send({ type: "here" });
    await vi.waitFor(async () => expect(await absentSeats(code)).toEqual([]));
    await expire(code, 1, 10);
    await expire(code, 1, 10);
    expect(await give()).toBe("player-present");
    // The silence counts, not the number of decisions.
    await pass(code, 40_000);
    await expire(code, 1, 10);
    expect(await give()).toBe("ack");
  });

  it("does not hold a turn that ran out in an empty room against whoever returns", async () => {
    const { code, credentials, inboxes } = await match(["Bo"]);
    for (const inbox of inboxes) await drop(inbox);
    await turnOf(code, 1, Date.now() - 1);
    const { inbox } = await connect(credentials[1]);
    await runInDurableObject(roomOf(code), (_instance, durable) =>
      durable.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('decision',?)",
        Date.now() - 1,
      ),
    );
    await runDurableObjectAlarm(roomOf(code));
    // The server played that turn. A double may give the same seat another roll.
    expect((await read(code)).state.lastRoll).toMatchObject({ seat: 1 });
    expect((await lobbyOf(code)).seats[1].missed).toBeUndefined();
    expect(inbox.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("counts the silence from the last click, not from the start of that turn", async () => {
    const { code, inboxes } = await match(["Bo"]);
    const [, bo] = inboxes;
    // Bo looks at a city at the end of a turn that then runs out.
    await turnOf(code, 1, Date.now() + 1_000);
    bo.send({ type: "consider", tile: 1 });
    // A ping is no sign of life; its answer says the room read the message.
    bo.send({ type: "ping", t: 1 });
    await bo.next("pong");
    await expire(code, 1, 1);
    expect((await lobbyOf(code)).seats[1].missed).toBe(1);
    await expire(code, 1);
    // Two turns ran out, but Bo touched the game 31 seconds ago.
    expect((await lobbyOf(code)).seats[1].missed).toBe(2);
    expect(await absentSeats(code)).toEqual([]);
    await expire(code, 1);
    expect(await absentSeats(code)).toEqual([1]);
  });

  it("does not ask somebody who moved just after their time ran out", async () => {
    const { code, inboxes } = await match(["Bo"]);
    const [, bo] = inboxes;
    await turnOf(code, 1, Date.now() - 1);
    bo.send({ type: "here" });
    bo.send({ type: "ping", t: 1 });
    await bo.next("pong");
    await runInDurableObject(roomOf(code), (_instance, durable) =>
      durable.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('decision',?)",
        Date.now() - 1,
      ),
    );
    await runDurableObjectAlarm(roomOf(code));
    // The server played that turn. A double may give the same seat another roll.
    expect((await read(code)).state.lastRoll).toMatchObject({ seat: 1 });
    expect((await lobbyOf(code)).seats[1].missed).toBeUndefined();
  });

  it("starts over after a break everybody agreed to", async () => {
    const { code, inboxes } = await match(["Bo"]);
    const [alex, bo] = inboxes;
    const act = async (inbox: Inbox, action: Record<string, unknown>) => {
      const id = crypto.randomUUID();
      const atSeq = await runInDurableObject(
        roomOf(code),
        (_instance, durable) =>
          durable.storage.sql
            .exec<{ seq: number }>("SELECT seq FROM state WHERE id=1")
            .one().seq,
      );
      inbox.send({ type: "intent", id, atSeq, action });
      await inbox.find(
        (message): message is ServerMessage =>
          message.type === "ack" && message.id === id,
      );
    };
    // Bo asks for the break and walks off while Alex has not answered yet.
    await act(bo, { type: "RequestPause" });
    await expire(code, 1);
    expect((await lobbyOf(code)).seats[1].missed).toBe(1);
    await act(alex, { type: "VotePause", accept: true });
    expect((await read(code)).state.pause?.kind).toBe("paused");
    expect((await lobbyOf(code)).seats[1].missed).toBeUndefined();
  });

  it("starts over from a count an earlier version stored without its times", async () => {
    const { code } = await match(["Bo"]);
    await runInDurableObject(roomOf(code), (_instance, durable) =>
      durable.storage.sql.exec("INSERT INTO meta(k,v) VALUES('missed:1','2')"),
    );
    expect(await absentSeats(code)).toEqual([]);
    await turnOf(code, 1, Date.now() - 1);
    await runInDurableObject(roomOf(code), (_instance, durable) => {
      durable.storage.sql.exec(
        "INSERT OR REPLACE INTO timers(kind,fire_at) VALUES('decision',?)",
        Date.now() - 1,
      );
      // Such a room also has sockets without a time.
      for (const socket of durable.getWebSockets()) {
        const { presentAt: _unknown, ...attachment } =
          socket.deserializeAttachment() as Record<string, unknown>;
        socket.serializeAttachment(attachment);
      }
    });
    await runDurableObjectAlarm(roomOf(code));
    expect((await lobbyOf(code)).seats[1].missed).toBe(1);
    expect(await absentSeats(code)).toEqual([]);
  });

  it("keeps the place of a player who comes back just before the swap", async () => {
    const { code, credentials, inboxes } = await match(["Bo", "Cam"]);
    const [alex, bo] = inboxes;
    const dee = await wait(code, "Dee");
    await drop(bo);
    await endGrace(code);
    expect(await dee.inbox.op({ type: "claim-seat", seat: 1 })).toBe("ack");
    // The new socket alone is enough, before it even synchronizes.
    const returned = await upgrade(credentials[1]);
    expect(
      await alex.op({ type: "replace-bot", member: dee.member, seat: 1 }),
    ).toBe("player-present");
    expect(
      await alex.op({ type: "replace-bot-local", name: "Eve", seat: 1 }),
    ).toBe("player-present");
    returned.send({ type: "sync", lastSeq: null });
    expect((await returned.next("welcome")).you.seat).toBe(1);
    const { waiting, seats } = await lobbyOf(code);
    expect(waiting[0].wants).toBeNull();
    expect(seats[1]).toMatchObject({ name: "Bo", online: true });
  });

  it("hands the lead to the next person around the table and leaves it there", async () => {
    const { code, credentials, inboxes } = await match(["Bo", "Cam"]);
    const [alex, bo, cam] = inboxes;
    const dee = await wait(code, "Dee");
    await drop(alex);
    expect((await lobbyOf(code)).hostSeat).toBe(0);
    expect(
      await bo.op({ type: "replace-bot", member: dee.member, seat: 0 }),
    ).toBe("host-only");
    await endGrace(code);
    await bo.lobby(({ hostSeat }) => hostSeat === 1);
    // The former leader is an ordinary player again.
    const alexBack = (await connect(credentials[0])).inbox;
    expect((await lobbyOf(code)).hostSeat).toBe(1);
    expect(await alexBack.op({ type: "return-to-lobby" })).toBe("host-only");

    // Everyone goes, one after the other. Nobody is there to take the lead,
    // and the person who only watches never does.
    for (const inbox of [alexBack, bo, cam]) await drop(inbox);
    await endGrace(code);
    expect(await absentSeats(code)).toEqual([0, 1, 2]);
    expect((await lobbyOf(code)).hostSeat).toBe(1);
    expect(await dee.inbox.op({ type: "claim-seat", seat: 1 })).toBe("ack");
    // The first one back leads, and can give a place at once.
    const first = await connect(credentials[2]);
    expect(first.welcome.lobby.hostSeat).toBe(2);
    expect(await first.inbox.op({ type: "transfer-host", seat: 0 })).toBe(
      "not-transferable",
    );
    expect(
      await first.inbox.op({
        type: "replace-bot",
        member: dee.member,
        seat: 1,
      }),
    ).toBe("ack");
    expect((await dee.inbox.next("welcome")).you.seat).toBe(1);
  });

  it("passes the lead from a connected leader who stopped answering, and from finished results", async () => {
    const { code, credentials, inboxes } = await match(["Bo"]);
    const [alex, bo] = inboxes;
    await expire(code, 0);
    await expire(code, 0);
    expect(await lobbyOf(code)).toMatchObject({ hostSeat: 1 });
    alex.send({ type: "here" });
    await vi.waitFor(async () => expect(await absentSeats(code)).toEqual([]));
    expect(await alex.op({ type: "lock", locked: true })).toBe("host-only");

    await edit(code, (state) => ({ ...state, matchDeadline: Date.now() - 1 }));
    await runInDurableObject(roomOf(code), (_instance, durable) =>
      durable.storage.sql.exec(
        "UPDATE timers SET fire_at=? WHERE kind='match-end'",
        Date.now() - 1,
      ),
    );
    expect(await runDurableObjectAlarm(roomOf(code))).toBe(true);
    expect((await lobbyOf(code)).status).toBe("finished");
    await drop(bo);
    await endGrace(code);
    expect(await lobbyOf(code)).toMatchObject({ hostSeat: 0 });
    // The results wait for a leader who is there, however short the absence.
    const back = (await connect(credentials[1])).inbox;
    await drop(back);
    expect(await alex.op({ type: "transfer-host", seat: 1 })).toBe(
      "not-transferable",
    );
    expect(await absentSeats(code)).toEqual([]);
    expect(await alex.op({ type: "return-to-lobby" })).toBe("ack");
    expect(
      (
        await runInDurableObject(roomOf(code), (_instance, durable) =>
          durable.storage.sql
            .exec<{ k: string }>(
              "SELECT k FROM meta WHERE k LIKE 'takeover:%' OR k LIKE 'missed:%'",
            )
            .toArray(),
        )
      ).length,
    ).toBe(0);
  });

  it("gives the places of a shared screen one by one, and bots play for those left on it", async () => {
    // Bo's device also plays Zoe (seat 2) and Max (seat 3).
    const { code, credentials, inboxes } = await match(
      ["Bo"],
      [
        { by: 1, name: "Zoe" },
        { by: 1, name: "Max" },
      ],
    );
    const [alex, bo] = inboxes;
    const cam = await wait(code, "Cam");
    const dee = await wait(code, "Dee");
    // Two decisions in a row without a sign from the device, whoever owed them.
    await expire(code, 2);
    await expire(code, 1);
    expect(await absentSeats(code)).toEqual([1, 2, 3]);
    // A local player's place alone: the device keeps the others and its token.
    expect(
      await alex.op({ type: "replace-bot", member: cam.member, seat: 2 }),
    ).toBe("ack");
    expect((await cam.inbox.next("welcome")).you.seat).toBe(2);
    expect((await read(code)).locals).toEqual([{ seat: 3, controller: 1 }]);
    expect(await absentSeats(code)).toEqual([1, 3]);
    await drop(bo);
    expect((await connect(credentials[1])).welcome.you.seat).toBe(1);
    expect(await absentSeats(code)).toEqual([]);

    await expire(code, 1);
    await expire(code, 3);
    expect(
      await alex.op({ type: "replace-bot", member: dee.member, seat: 1 }),
    ).toBe("ack");
    const changed = await alex.find(
      (message): message is Extract<ServerMessage, { type: "events" }> =>
        message.type === "events" &&
        message.events.some(
          (event) => event.type === "PlayerControlChanged" && event.seat === 1,
        ),
    );
    expect(
      changed.events.filter((event) => event.type === "PlayerControlChanged"),
    ).toEqual([
      { type: "PlayerControlChanged", seat: 1, control: "human", name: "Dee" },
      { type: "PlayerControlChanged", seat: 3, control: "bot" },
    ]);
    const { state, locals } = await read(code);
    expect(locals).toEqual([]);
    expect(
      state.players.map((player) => [player.name, player.control]),
    ).toEqual([
      ["Alex", "human"],
      ["Dee", "human"],
      ["Cam", "human"],
      ["Max", "bot"],
    ]);
    const lobby = await lobbyOf(code);
    expect(
      lobby.seats.slice(0, 4).map((seat) => [seat.name, seat.control]),
    ).toEqual(state.players.map((player) => [player.name, player.control]));
    expect(lobby.seats.every((seat) => seat.controller === null)).toBe(true);
    // Dee does not act for Max; a friend beside the leader can take that bot.
    dee.inbox.send({
      type: "intent",
      id: "not-mine",
      atSeq: changed.toSeq,
      action: { type: "Roll" },
      seat: 3,
    });
    expect((await dee.inbox.next("reject")).reason).toBe("not-your-seat");
    expect(
      await alex.op({ type: "replace-bot-local", seat: 3, name: "Eve" }),
    ).toBe("ack");
    expect((await read(code)).locals).toEqual([{ seat: 3, controller: 0 }]);
  });

  it("lets a friend wait at a table of eight people, and refuses a swap during a pause vote", async () => {
    const { code, inboxes } = await match(["B", "C", "D", "E", "F", "G", "H"]);
    const [alex, b] = inboxes;
    const ivy = await wait(code, "Ivy");
    await drop(b);
    await endGrace(code);
    await edit(code, (state) => ({
      ...state,
      pause: {
        kind: "vote",
        requestedBy: 2,
        requiredSeats: [0, 1, 2],
        acceptedSeats: [2],
        deadline: Date.now() + 30_000,
      },
    }));
    const give = () =>
      alex.op({ type: "replace-bot", member: ivy.member, seat: 1 });
    expect(await give()).toBe("pause-in-progress");
    const startedAt = Date.now() - 90_000;
    await edit(code, (state) => ({
      ...state,
      activeSeat: 1,
      pending: { kind: "roll", seat: 1, deadline: startedAt + 1_000 },
      pause: { kind: "paused", requestedBy: 2, startedAt },
    }));
    expect(await give()).toBe("ack");
    // The whole choice, counted from the moment the game resumes.
    expect((await read(code)).state.pending?.deadline).toBeGreaterThanOrEqual(
      startedAt + 30_000,
    );
  });

  it("works in a match saved before absences were tracked", async () => {
    const { code, credentials, inboxes } = await match(["Bo", "Cam"]);
    // The previous version knew one thing: who the room was playing for.
    for (const inbox of inboxes) await drop(inbox);
    await runInDurableObject(roomOf(code), (_instance, durable) => {
      const sql = durable.storage.sql;
      sql.exec(
        "DELETE FROM meta WHERE k='host' OR k LIKE 'missed:%' OR k LIKE 'replaced:%'",
      );
      sql.exec("DELETE FROM timers WHERE kind LIKE 'grace:%'");
      sql.exec("INSERT OR REPLACE INTO meta(k,v) VALUES('takeover:0','true')");
    });
    await evictDurableObject(roomOf(code));
    expect(await absentSeats(code)).toEqual([0]);
    const { inbox, welcome } = await connect(credentials[1]);
    expect(welcome.lobby.hostSeat).toBe(1);
    expect(
      await inbox.op({ type: "replace-bot-local", seat: 0, name: "Dee" }),
    ).toBe("ack");
    expect((await lobbyOf(code)).seats[0]).toMatchObject({
      name: "Dee",
      controller: 1,
      online: true,
    });
  });
});

describe("a player who opens the room again", () => {
  const isClosed = (inbox: Inbox) => inbox.socket.readyState !== WebSocket.OPEN;
  /** Everybody was heard from this long ago; whoever comes next is newer. */
  const silence = (code: string, milliseconds: number) =>
    runInDurableObject(roomOf(code), (_instance, durable) => {
      for (const socket of durable.getWebSockets()) {
        const attachment = socket.deserializeAttachment() as {
          rateAt: number;
        };
        attachment.rateAt -= milliseconds;
        socket.serializeAttachment(attachment);
      }
    });

  it("always gets in, in place of the connection silent for the longest", async () => {
    const { code, credentials, inboxes } = await match(["Bo"]);
    const [alex, first] = inboxes;
    await silence(code, 60_000);
    const second = await connect(credentials[1]);
    await silence(code, 60_000);
    // Bo comes back to the first window.
    first.send({ type: "ping", t: 1 });
    await first.next("pong");
    const third = await connect(credentials[1]);
    expect(third.welcome.you.seat).toBe(1);
    expect(await second.inbox.closed).toEqual({
      code: OPENED_ELSEWHERE_CODE,
      reason: "Opened elsewhere",
    });
    expect([alex, first, third.inbox].some(isClosed)).toBe(false);
    // Bo never left: nobody starts counting their absence.
    expect((await lobbyOf(code)).seats[1].online).toBe(true);
    expect(
      Object.keys((await read(code)).timers).filter((kind) =>
        kind.startsWith("grace:"),
      ),
    ).toEqual([]);
  });

  it("is not kept out by connections that never asked for the room", async () => {
    const { code, credentials, inboxes } = await match(["Bo"]);
    const [, bo] = inboxes;
    await silence(code, 60_000);
    const dead = await upgrade(credentials[1]);
    const { inbox, welcome } = await connect(credentials[1]);
    expect(welcome.you.seat).toBe(1);
    expect((await dead.closed).code).toBe(OPENED_ELSEWHERE_CODE);
    expect([bo, inbox].some(isClosed)).toBe(false);
  });

  it("gives way with one connection only, never one about to ask", async () => {
    const { code, credentials, inboxes } = await match(["Bo"]);
    await drop(inboxes[1]);
    const cut = await upgrade(credentials[1]);
    await silence(code, 60_000);
    // A page can open two connections almost at once and use the later one.
    const later = await upgrade(credentials[1]);
    const back = await connect(credentials[1]);
    expect(back.welcome.you.seat).toBe(1);
    expect((await cut.closed).code).toBe(OPENED_ELSEWHERE_CODE);
    expect([later, back.inbox].some(isClosed)).toBe(false);
    expect((await lobbyOf(code)).seats[1].online).toBe(true);
    expect((await read(code)).timers["grace:1"]).toBeUndefined();
  });

  it("also comes back while waiting for a place", async () => {
    const { code } = await match(["Bo"]);
    const cam = await wait(code, "Cam");
    await silence(code, 60_000);
    const second = await connect(cam.credentials);
    const third = await connect(cam.credentials);
    expect((await cam.inbox.closed).code).toBe(OPENED_ELSEWHERE_CODE);
    expect([second.inbox, third.inbox].some(isClosed)).toBe(false);
    expect((await lobbyOf(code)).waiting).toHaveLength(1);
  });
});
