import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BOT_TIMING } from "../src/shared/board/index.js";
import {
  animationBudget,
  decisionWindow,
  type GameEvent,
  type GameState,
  type PendingDecision,
  type Seat,
} from "../src/shared/engine/index.js";
import type {
  LobbyState,
  RoomCredentials,
  ServerMessage,
} from "../src/shared/protocol/index.js";
import {
  MUSIC_LATE_LIMIT,
  STEP_VERSION,
} from "../src/shared/protocol/index.js";
import { ROOM_ADMISSION_KEY } from "../src/worker/room-admission.js";

const origin = "https://example.test";
const sockets: WebSocket[] = [];

class Device {
  private messages: ServerMessage[] = [];
  private waiters: (() => void)[] = [];
  readonly socket: WebSocket;
  readonly closed: Promise<void>;
  constructor(socket: WebSocket) {
    this.socket = socket;
    this.closed = new Promise((resolve) =>
      socket.addEventListener("close", () => resolve()),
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
  async next<T extends ServerMessage["type"]>(type: T) {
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
  async sync() {
    this.send({ type: "sync", lastSeq: null });
    return this.next("welcome");
  }
  async op(op: Record<string, unknown>): Promise<void> {
    this.send({ type: "lobby", id: crypto.randomUUID(), op });
    await this.next("ack");
  }
  /** Once the room has read all this device sent: what it was told since. */
  async heard(): Promise<ServerMessage[]> {
    this.send({ type: "ping", t: 1 });
    await this.next("pong");
    return this.messages.splice(0);
  }
  /** The news of the others, without the lobby and the match. */
  async news() {
    return (await this.heard()).filter(
      ({ type }) => type === "shown" || type === "skip",
    );
  }
  /** How late the music of a television is, as often as it was told since. */
  async music() {
    return (await this.heard()).flatMap((message) =>
      message.type === "music" ? [[message.startsAt, message.late]] : [],
    );
  }
  /** Whether both sides are there, as far as this device was told since. */
  async inStep(): Promise<boolean | null> {
    const lobby = (await this.heard())
      .filter((message) => message.type === "lobby")
      .at(-1)?.lobby;
    return lobby ? lobby.inStep === true : null;
  }
}

async function enter(path: string, body: unknown): Promise<RoomCredentials> {
  const response = await exports.default.fetch(
    new Request(`${origin}/api/rooms${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  expect(response.ok).toBe(true);
  return response.json<RoomCredentials>();
}
async function connect({ roomCode, token }: RoomCredentials) {
  const response = await exports.default.fetch(
    new Request(`${origin}/ws/room/${roomCode}`, {
      headers: {
        Upgrade: "websocket",
        Origin: origin,
        "Sec-WebSocket-Protocol": `polytour, seat.${token}`,
      },
    }),
  );
  if (!response.webSocket) throw new Error("Socket expected");
  const device = new Device(response.webSocket);
  return { device, welcome: await device.sync() };
}
const roomOf = (code: string) => env.GAME_ROOM.getByName(code);
const lobbyOf = (code: string): Promise<LobbyState> =>
  runInDurableObject(roomOf(code), (instance) =>
    (instance as unknown as { lobby(): LobbyState }).lobby(),
  );
/**
 * Adds these events to the match, as if this seat had just played them, and
 * leaves its next decision open. Returns the number of the first one.
 */
async function play(code: string, seat: number, events: GameEvent[]) {
  const seq = await seqOf(code);
  await runInDurableObject(roomOf(code), async (instance, durable) => {
    const row = durable.storage.sql
      .exec<{ json: string }>("SELECT json FROM state WHERE id=1")
      .one();
    const state = JSON.parse(row.json) as GameState;
    const decision: PendingDecision = {
      kind: "roll",
      seat: seat as Seat,
      deadline:
        Date.now() +
        animationBudget(events) +
        decisionWindow(state.config, "roll"),
    };
    const room = instance as unknown as {
      persist(state: GameState, events: GameEvent[]): void;
      scheduleAlarm(): Promise<void>;
    };
    room.persist({ ...state, activeSeat: seat as Seat, pending: decision }, [
      ...events,
      { type: "DecisionOpened", pending: decision },
    ]);
    await room.scheduleAlarm();
  });
  return seq + 1;
}
const card: GameEvent = {
  type: "CardDrawn",
  seat: 0,
  card: "Shield",
  kept: false,
};
const dice: GameEvent = {
  type: "DiceRolled",
  seat: 0,
  dice: [1, 2],
  isDouble: false,
  purpose: "move",
};
const botTimer = (code: string) =>
  runInDurableObject(roomOf(code), async (_instance, durable) => ({
    at: Number(
      durable.storage.sql
        .exec("SELECT fire_at FROM timers WHERE kind='bot'")
        .toArray()[0]?.fire_at,
    ),
    alarm: await durable.storage.getAlarm(),
  }));
const seqOf = (code: string) =>
  runInDurableObject(roomOf(code), (_instance, durable) =>
    Number(
      durable.storage.sql.exec("SELECT seq FROM state WHERE id=1").one().seq,
    ),
  );
/** Everything the room keeps, with the time of its alarm. */
const stored = (code: string) =>
  runInDurableObject(roomOf(code), async (_instance, durable) => {
    const { sql } = durable.storage;
    const tables = sql
      .exec<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'",
      )
      .toArray();
    return JSON.stringify([
      await durable.storage.getAlarm(),
      ...tables.map(({ name }) =>
        sql.exec(`SELECT * FROM "${name}"`).toArray(),
      ),
    ]);
  });

/** Alex and Bo in a match, and a television that joined with the code. */
async function table() {
  const host = await enter("", { name: "Alex" });
  const code = host.roomCode;
  const alex = (await connect(host)).device;
  const guest = await enter(`/${code}/join`, { name: "Bo" });
  const bo = (await connect(guest)).device;
  const tv = await connect(await enter(`/${code}/screen`, {}));
  await alex.op({ type: "start", fillBots: false });
  return { code, alex, bo, tv: tv.device, welcome: tv.welcome };
}
/** The same, with the two phones and the television in step. */
async function inStep() {
  const devices = await table();
  const { alex, bo, tv } = devices;
  tv.send({ type: "step", as: "tv" });
  for (const phone of [alex, bo]) {
    phone.send({ type: "step", as: "controller" });
    await phone.heard();
  }
  for (const device of [alex, bo, tv]) await device.heard();
  return { ...devices, seq: await seqOf(devices.code) };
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

describe("A television and phones in step", () => {
  it("says that both are there, and that one of them is gone", async () => {
    const { code, alex, bo, tv, welcome } = await table();
    expect(welcome.stepVersion).toBe(STEP_VERSION);
    tv.send({ type: "step", as: "tv" });
    await tv.heard();
    // A television alone has nobody to tell.
    expect(await lobbyOf(code)).not.toHaveProperty("inStep");
    await alex.heard();
    await bo.heard();
    alex.send({ type: "step", as: "controller" });
    expect(await alex.inStep()).toBe(true);
    expect(await bo.inStep()).toBe(true);
    // The second phone changes nothing for the others.
    bo.send({ type: "step", as: "controller" });
    expect(await bo.inStep()).toBeNull();
    expect(await alex.inStep()).toBeNull();

    // Turned off, or in the background: nobody looks at it.
    tv.send({ type: "step", as: null });
    await tv.heard();
    expect(await alex.inStep()).toBe(false);
    tv.send({ type: "step", as: "tv" });
    await tv.heard();
    expect(await alex.inStep()).toBe(true);
    tv.socket.close(1000);
    await vi.waitFor(async () => expect(await alex.inStep()).toBe(false));
  });

  it("notices the last phone that leaves", async () => {
    const { alex, bo, tv } = await inStep();
    alex.socket.close(1000);
    await alex.closed;
    expect(await bo.inStep()).not.toBe(false);
    bo.socket.close(1000);
    await vi.waitFor(async () => expect(await tv.inStep()).toBe(false));
  });

  it("passes on what the television has shown, once, and keeps nothing", async () => {
    const { code, alex, bo, tv, seq } = await inStep();
    const before = await stored(code);
    tv.send({ type: "shown", seq });
    tv.send({ type: "shown", seq });
    // Older than what it told, and not played yet.
    tv.send({ type: "shown", seq: seq - 1 });
    tv.send({ type: "shown", seq: seq + 1 });
    expect(await tv.news()).toEqual([]);
    for (const phone of [alex, bo])
      expect(await phone.news()).toEqual([{ type: "shown", seq }]);
    // Only a television says what is on it.
    alex.send({ type: "shown", seq });
    await alex.heard();
    expect(await bo.news()).toEqual([]);
    expect(await stored(code)).toBe(before);
  });

  it("passes on for everybody what any player has read", async () => {
    const { code, alex, bo, tv } = await inStep();
    const seq = await play(code, 0, [card]);
    const before = await stored(code);
    // Not on the television yet.
    bo.send({ type: "skip", seq });
    await bo.heard();
    expect(await tv.news()).toEqual([]);
    tv.send({ type: "shown", seq });
    await tv.heard();
    await alex.heard();
    bo.send({ type: "skip", seq });
    bo.send({ type: "skip", seq });
    expect(await bo.news()).toEqual([{ type: "shown", seq }]);
    for (const device of [alex, tv])
      expect(await device.news()).toEqual([{ type: "skip", seq }]);
    // The remote does the same as a phone.
    tv.send({ type: "skip", seq });
    await tv.heard();
    expect(await bo.news()).toEqual([{ type: "skip", seq }]);
    expect(await stored(code)).toBe(before);
  });

  it("tells a second television, which does not repeat it", async () => {
    const { code, alex, tv, seq } = await inStep();
    const second = (await connect(await enter(`/${code}/screen`, {}))).device;
    second.send({ type: "step", as: "tv" });
    await second.heard();
    tv.send({ type: "shown", seq });
    await tv.heard();
    expect(await second.news()).toEqual([{ type: "shown", seq }]);
    expect(await alex.news()).toEqual([{ type: "shown", seq }]);
  });

  it("still passes on once the television that told it is gone", async () => {
    const { code, alex, bo, tv } = await inStep();
    const second = (await connect(await enter(`/${code}/screen`, {}))).device;
    second.send({ type: "step", as: "tv" });
    await second.heard();
    const seq = await play(code, 0, [card]);
    tv.send({ type: "shown", seq });
    await tv.heard();
    await bo.heard();
    tv.socket.close(1000);
    await tv.closed;
    alex.send({ type: "skip", seq });
    await alex.heard();
    expect(await second.news()).toEqual([
      { type: "shown", seq },
      { type: "skip", seq },
    ]);
    expect(await bo.news()).toEqual([{ type: "skip", seq }]);
  });

  it("tells a phone that comes back from its board where the television is", async () => {
    const { code, alex, bo, tv } = await inStep();
    bo.send({ type: "step", as: null });
    await bo.heard();
    const seq = await play(code, 0, [card]);
    tv.send({ type: "shown", seq });
    await tv.heard();
    expect(await bo.news()).toEqual([]);
    bo.send({ type: "step", as: "controller" });
    expect(await bo.news()).toEqual([{ type: "shown", seq }]);
    // The same when it was the only phone: the television has told it already.
    alex.socket.close(1000);
    await alex.closed;
    bo.send({ type: "step", as: null });
    bo.send({ type: "step", as: "controller" });
    expect(await bo.news()).toEqual([{ type: "shown", seq }]);
  });

  it("never reaches a computer, nor a page from before", async () => {
    const { code, alex, bo, tv } = await table();
    tv.send({ type: "step", as: "tv" });
    await tv.heard();
    alex.send({ type: "step", as: "controller" });
    await alex.heard();
    const seq = await play(code, 0, [card]);
    await bo.heard();
    tv.send({ type: "shown", seq });
    await tv.heard();
    alex.send({ type: "skip", seq });
    await alex.heard();
    expect(await tv.news()).toEqual([{ type: "skip", seq }]);
    expect(await bo.news()).toEqual([]);
    // Nor does it speak for the table: it closes its own cards.
    bo.send({ type: "skip", seq });
    await bo.heard();
    expect(await tv.news()).toEqual([]);
    expect(bo.socket.readyState).toBe(WebSocket.OPEN);
  });

  it("says nothing without a television", async () => {
    const { code, alex, bo } = await table();
    alex.send({ type: "step", as: "controller" });
    bo.send({ type: "step", as: "controller" });
    // A computer that shows its own board is no television.
    bo.send({ type: "step", as: "tv" });
    await bo.heard();
    await alex.heard();
    expect(await lobbyOf(code)).not.toHaveProperty("inStep");
    alex.send({ type: "skip", seq: await seqOf(code) });
    await alex.heard();
    expect(await bo.news()).toEqual([]);
  });

  it("does not count a television at the door, nor let a visitor pass on", async () => {
    const host = await enter("", { name: "Alex" });
    const code = host.roomCode;
    const alex = (await connect(host)).device;
    await alex.op({ type: "lock", locked: true });
    const { device: tv, welcome } = await connect(
      await enter(`/${code}/screen`, {}),
    );
    alex.send({ type: "step", as: "controller" });
    tv.send({ type: "step", as: "tv" });
    await tv.heard();
    await alex.heard();
    expect(await lobbyOf(code)).not.toHaveProperty("inStep");
    await alex.op({ type: "admit", member: welcome.you.screen });
    tv.send({ type: "step", as: "tv" });
    await tv.heard();
    expect(await alex.inStep()).toBe(true);

    await alex.op({ type: "lock", locked: false });
    await alex.op({ type: "add-bot", seat: 1 });
    await alex.op({ type: "start", fillBots: false });
    const { device: visitor, welcome: place } = await connect(
      await enter(`/${code}/join`, { name: "Zed" }),
    );
    expect(place.you.seat).toBeNull();
    visitor.send({ type: "step", as: "controller" });
    const seq = await seqOf(code);
    await visitor.heard();
    await tv.heard();
    visitor.send({ type: "skip", seq });
    await visitor.heard();
    expect(await tv.news()).toEqual([]);
    tv.send({ type: "shown", seq });
    await tv.heard();
    expect(await visitor.news()).toEqual([{ type: "shown", seq }]);
  });

  describe("the music of the television", () => {
    const piece = 1_798_000_000_000;
    const next = piece + 171_000;
    const music = (startsAt: number, late: number) => ({
      type: "music",
      startsAt,
      late,
    });

    it("reaches the phones, in order, and is kept nowhere", async () => {
      const { code, alex, bo, tv } = await inStep();
      const before = await stored(code);
      tv.send(music(piece, 812));
      // Again, as after a reconnection of the last phone: they know.
      tv.send(music(piece, 812));
      tv.send(music(piece, 1_430));
      tv.send(music(next, -60));
      expect(await tv.music()).toEqual([]);
      for (const phone of [alex, bo])
        expect(await phone.music()).toEqual([
          [piece, 812],
          [piece, 1_430],
          [next, -60],
        ]);
      expect(await stored(code)).toBe(before);
    });

    it("reaches them before the match too", async () => {
      const host = await enter("", { name: "Alex" });
      const alex = (await connect(host)).device;
      const screen = await enter(`/${host.roomCode}/screen`, {});
      const tv = (await connect(screen)).device;
      tv.send({ type: "step", as: "tv" });
      await tv.heard();
      alex.send({ type: "step", as: "controller" });
      await alex.heard();
      tv.send(music(piece, 640));
      await tv.heard();
      expect(await alex.music()).toEqual([[piece, 640]]);
    });

    it("is told to a phone that arrives, or comes back, later", async () => {
      const { code, alex, bo, tv } = await inStep();
      const phone = await enter(`/${code}/join`, { name: "Zed" });
      tv.send(music(piece, 812));
      tv.send(music(next, 700));
      await tv.heard();
      const late = (await connect(phone)).device;
      expect(await late.music()).toEqual([]);
      late.send({ type: "step", as: "controller" });
      expect(await late.music()).toEqual([[next, 700]]);
      // The others have heard it already.
      for (const other of [alex, bo])
        expect(await other.music()).toHaveLength(2);
      bo.send({ type: "step", as: null });
      bo.send({ type: "step", as: "controller" });
      expect(await bo.music()).toEqual([[next, 700]]);
    });

    it("comes from one television for each piece", async () => {
      const { code, alex, tv } = await inStep();
      const second = (await connect(await enter(`/${code}/screen`, {}))).device;
      second.send({ type: "step", as: "tv" });
      await second.heard();
      tv.send(music(piece, 812));
      await tv.heard();
      // Two that disagree would send the phones back and forth.
      second.send(music(piece, 300));
      await second.heard();
      tv.send(music(piece, 900));
      await tv.heard();
      expect(await alex.music()).toEqual([
        [piece, 812],
        [piece, 900],
      ]);
      // Neither television moves for the other one.
      expect(await second.music()).toEqual([]);
      expect(await tv.music()).toEqual([]);
      second.send(music(next, 300));
      await second.heard();
      tv.send(music(next, 850));
      await tv.heard();
      expect(await alex.music()).toEqual([[next, 300]]);
      // Turned off, it leads no longer.
      second.send({ type: "step", as: null });
      await second.heard();
      tv.send(music(next, 850));
      await tv.heard();
      expect(await alex.music()).toEqual([[next, 850]]);
    });

    it("tells a phone that arrives of the piece that plays, not of an older word", async () => {
      const { code, alex, bo, tv } = await inStep();
      const second = (await connect(await enter(`/${code}/screen`, {}))).device;
      second.send({ type: "step", as: "tv" });
      await second.heard();
      // Before the match, the second one led.
      second.send(music(next, 300));
      await second.heard();
      // The piece of a match may have started for everybody long before that.
      tv.send(music(piece, 812));
      await tv.heard();
      expect(await alex.music()).toEqual([
        [next, 300],
        [piece, 812],
      ]);
      bo.send({ type: "step", as: null });
      await bo.heard();
      bo.send({ type: "step", as: "controller" });
      expect(await bo.music()).toEqual([[piece, 812]]);
    });

    it("still comes from a television whose lost connection lingers", async () => {
      const { code, alex, bo } = await inStep();
      const pass = await enter(`/${code}/screen`, {});
      const lost = (await connect(pass)).device;
      lost.send({ type: "step", as: "tv" });
      await lost.heard();
      lost.send(music(piece, 812));
      await lost.heard();
      // Its network dropped: the room has not noticed, and keeps both for now.
      const back = (await connect(pass)).device;
      expect(lost.socket.readyState).toBe(WebSocket.OPEN);
      back.send({ type: "step", as: "tv" });
      await back.heard();
      back.send(music(piece, 1_460));
      await back.heard();
      expect(await alex.music()).toEqual([
        [piece, 812],
        [piece, 1_460],
      ]);
      bo.send({ type: "step", as: null });
      await bo.heard();
      bo.send({ type: "step", as: "controller" });
      expect(await bo.music()).toEqual([[piece, 1_460]]);
    });

    it("comes from nobody else, and reaches no computer", async () => {
      const { alex, bo, tv } = await table();
      tv.send(music(piece, 812));
      await tv.heard();
      expect(await alex.music()).toEqual([]);
      tv.send({ type: "step", as: "tv" });
      await tv.heard();
      alex.send({ type: "step", as: "controller" });
      await alex.heard();
      // Alex has a phone, and Bo a computer with a board of its own.
      alex.send(music(piece, 100));
      await alex.heard();
      bo.send(music(piece, 100));
      await bo.heard();
      expect(await tv.music()).toEqual([]);
      tv.send(music(piece, 812));
      await tv.heard();
      expect(await alex.music()).toEqual([[piece, 812]]);
      expect(await bo.music()).toEqual([]);
    });

    it("does no harm when the last phone has just left", async () => {
      const { code, alex, bo, tv } = await inStep();
      for (const phone of [alex, bo]) {
        phone.send({ type: "step", as: null });
        await phone.heard();
      }
      const before = await stored(code);
      tv.send(music(piece, 812));
      await tv.heard();
      for (const phone of [alex, bo]) expect(await phone.music()).toEqual([]);
      expect(await stored(code)).toBe(before);
      expect(tv.socket.readyState).toBe(WebSocket.OPEN);
    });

    it.each([
      ["far too late", { late: MUSIC_LATE_LIMIT + 1 }],
      ["far too early", { late: -MUSIC_LATE_LIMIT - 1 }],
      ["not whole", { late: 1.5 }],
      ["at no time", { startsAt: 0 }],
      ["at a time that is no number", { startsAt: "now" }],
      ["more than that", { volume: 1 }],
    ])("is refused when it is %s", async (_, wrong) => {
      const { alex, tv } = await inStep();
      tv.send({ ...music(piece, 812), ...wrong });
      await tv.heard();
      expect(await alex.music()).toEqual([]);
    });

    it("shares the limit of every other message", async () => {
      const { alex, tv } = await inStep();
      for (let late = 0; late < 60; late += 1) tv.send(music(piece, late));
      await tv.closed;
      expect((await alex.music()).length).toBeLessThan(45);
    });
  });

  describe("before a bot", () => {
    /** Anna with a phone and a television, against a bot that plays next. */
    async function solo() {
      const host = await enter("", { name: "Anna", bots: 1 });
      const code = host.roomCode;
      const anna = (await connect(host)).device;
      const tv = (await connect(await enter(`/${code}/screen`, {}))).device;
      await anna.op({ type: "start", fillBots: false });
      anna.send({ type: "step", as: "controller" });
      tv.send({ type: "step", as: "tv" });
      await tv.heard();
      await anna.heard();
      const lot: GameEvent = {
        type: "MoneyTransferred",
        from: 1,
        to: null,
        amount: 10_000,
        reason: "Card",
      } as GameEvent;
      const seq = await play(code, 1, [dice, card, lot]);
      return { code, anna, tv, seq: seq + 1, left: animationBudget([lot]) };
    }

    it("lets it answer sooner once its card has been read", async () => {
      const { code, anna, tv, seq, left } = await solo();
      const planned = await botTimer(code);
      expect(planned.at - Date.now()).toBeGreaterThan(8_000);
      tv.send({ type: "shown", seq });
      await tv.heard();
      expect(await botTimer(code)).toEqual(planned);
      const before = Date.now();
      anna.send({ type: "skip", seq });
      await anna.heard();
      const { at, alarm } = await botTimer(code);
      // What follows the card still plays, and the bot still thinks.
      expect(at).toBeGreaterThanOrEqual(before + left + BOT_TIMING.roll);
      expect(at).toBeLessThanOrEqual(Date.now() + left + BOT_TIMING.roll);
      expect(alarm).toBe(at);
    });

    it("keeps its time while somebody has a board of their own", async () => {
      const { code, anna, tv, seq } = await solo();
      const friend = (
        await connect(await enter(`/${code}/join`, { name: "Bo" }))
      ).device;
      await friend.heard();
      const planned = await botTimer(code);
      tv.send({ type: "shown", seq });
      await tv.heard();
      anna.send({ type: "skip", seq });
      await anna.heard();
      expect(await tv.news()).toEqual([{ type: "skip", seq }]);
      expect(await botTimer(code)).toEqual(planned);
    });

    it("keeps its time for a throw, which nobody passes on", async () => {
      const { code, anna, tv, seq } = await solo();
      const planned = await botTimer(code);
      tv.send({ type: "shown", seq: seq - 1 });
      await tv.heard();
      anna.send({ type: "skip", seq: seq - 1 });
      await anna.heard();
      expect(await botTimer(code)).toEqual(planned);
    });

    it("never answers later than planned", async () => {
      const { code, anna, tv, seq } = await solo();
      await runInDurableObject(roomOf(code), (_instance, durable) => {
        durable.storage.sql.exec(
          "UPDATE timers SET fire_at=? WHERE kind='bot'",
          Date.now() + 900,
        );
      });
      const { at } = await botTimer(code);
      tv.send({ type: "shown", seq });
      await tv.heard();
      anna.send({ type: "skip", seq });
      await anna.heard();
      expect((await botTimer(code)).at).toBe(at);
    });
  });

  it("shares the limit of every other message", async () => {
    const { code, bo, alex, tv } = await inStep();
    const seq = await play(code, 0, [card]);
    tv.send({ type: "shown", seq });
    await tv.heard();
    await alex.heard();
    for (let sent = 0; sent < 60; sent += 1) bo.send({ type: "skip", seq });
    await bo.closed;
    // However often it was said, the others heard it once.
    expect(await alex.news()).toEqual([{ type: "skip", seq }]);
    expect(await tv.news()).toEqual([{ type: "skip", seq }]);
  });
});
