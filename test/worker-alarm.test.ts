import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Action, GameState, Seat } from "../src/shared/engine/index.js";
import {
  botAction,
  decisionOpensAt,
  toPublic,
} from "../src/shared/engine/index.js";
import type { RoomCredentials } from "../src/shared/protocol/index.js";

const origin = "https://example.test";
const WEEK = 7 * 86_400_000;
const clients: WebSocket[] = [];

/** The parts of a room that the platform calls, and those these tests watch. */
type Room = {
  alarm(): Promise<void>;
  scheduleAlarm(): Promise<void>;
  send(socket: WebSocket, message: unknown): void;
  fetch(request: Request): Promise<Response>;
  webSocketMessage(socket: WebSocket, frame: string): Promise<void>;
  webSocketClose(socket: WebSocket): Promise<void>;
};
type Step = "answer" | "roll" | "bot" | "expired" | "early";

/**
 * A started match whose clock, dice and alarm belong to the test. The alarm
 * behaves like the platform's: it is gone while alarm() runs, unless set again.
 */
class Match {
  readonly room: Room;
  clock = Date.now();
  alarm: number | null = null;
  /** How often the alarm was set. Each time is billed as a written row. */
  moves = 0;
  private readonly durable: DurableObjectState;
  private readonly read: SqlStorage["exec"];
  private cursors: { readonly rowsWritten: number }[] = [];
  private word = 42;

  constructor(room: Room, durable: DurableObjectState) {
    this.room = room;
    this.durable = durable;
    const { storage } = durable;
    vi.spyOn(Date, "now").mockImplementation(() => this.clock);
    vi.spyOn(crypto, "getRandomValues").mockImplementation((view) => {
      if (!view) return view;
      const bytes = new Uint8Array(
        view.buffer,
        view.byteOffset,
        view.byteLength,
      );
      for (let index = 0; index < bytes.length; index += 1) {
        this.word = (Math.imul(this.word, 1_664_525) + 1_013_904_223) >>> 0;
        bytes[index] = this.word >>> 24;
      }
      return view;
    });
    vi.spyOn(storage, "getAlarm").mockImplementation(async () => this.alarm);
    vi.spyOn(storage, "setAlarm").mockImplementation(async (time) => {
      this.moves += 1;
      this.alarm = Number(time);
    });
    vi.spyOn(storage, "deleteAlarm").mockImplementation(async () => {
      this.alarm = null;
    });
    const exec = storage.sql.exec.bind(storage.sql);
    this.read = exec;
    vi.spyOn(storage.sql, "exec").mockImplementation(
      <T extends Record<string, SqlStorageValue>>(
        query: string,
        ...bindings: SqlStorageValue[]
      ) => {
        const cursor = exec<T>(query, ...bindings);
        this.cursors.push(cursor);
        return cursor;
      },
    );
  }

  /** Every row of every table. */
  stored(): Record<string, unknown[]> {
    return Object.fromEntries(
      this.read<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_cf%' ESCAPE '\\' ORDER BY name",
      )
        .toArray()
        .map(({ name }) => [
          name,
          this.read(`SELECT * FROM ${name}`).toArray(),
        ]),
    );
  }
  get saved(): { seq: number; state: GameState } {
    const row = this.read<{ seq: number; json: string }>(
      "SELECT seq,json FROM state WHERE id=1",
    ).toArray()[0];
    return { seq: row.seq, state: JSON.parse(row.json) as GameState };
  }
  get timers(): Record<string, number> {
    return Object.fromEntries(
      this.read<{ kind: string; fire_at: number }>(
        "SELECT kind,fire_at FROM timers ORDER BY kind",
      )
        .toArray()
        .map(({ kind, fire_at }) => [kind, fire_at]),
    );
  }
  get firstTimer(): number {
    return Math.min(...Object.values(this.timers));
  }
  setTimers(timers: Record<string, number>): void {
    this.read("DELETE FROM timers");
    for (const [kind, at] of Object.entries(timers))
      this.read("INSERT INTO timers(kind,fire_at) VALUES(?,?)", kind, at);
  }

  sockets(seat?: Seat): WebSocket[] {
    return this.durable
      .getWebSockets()
      .filter(
        (socket) =>
          seat === undefined ||
          (socket.deserializeAttachment() as { seat: Seat }).seat === seat,
      );
  }
  /** The person in this seat sends an action, now. */
  async act(seat: Seat, action: Action): Promise<void> {
    await this.room.webSocketMessage(
      this.sockets(seat)[0],
      JSON.stringify({
        type: "intent",
        id: crypto.randomUUID(),
        atSeq: this.saved.seq,
        action,
      }),
    );
  }
  /** Time passes until the alarm, which the platform then runs. */
  async ring(): Promise<void> {
    if (this.alarm === null) throw new Error("No alarm is set");
    this.clock = Math.max(this.clock, this.alarm);
    this.alarm = null;
    await this.room.alarm();
  }
  /** Somebody who has the choice answers two seconds after it opens. */
  private get answerAt(): number {
    const { state } = this.saved;
    const opens = decisionOpensAt(toPublic(state));
    const player = state.players.find(
      ({ seat }) => seat === state.pending?.seat,
    );
    return opens === null || player?.control !== "human"
      ? Number.POSITIVE_INFINITY
      : Math.max(this.clock, opens + 2_000);
  }
  /** Whatever comes first: an answer or the alarm. */
  async step(): Promise<Step> {
    const { state } = this.saved;
    const { answerAt } = this;
    if (answerAt < (this.alarm ?? Number.POSITIVE_INFINITY) && state.pending) {
      const { seat } = state.pending;
      const action = botAction(toPublic(state), seat);
      this.clock = answerAt;
      await this.act(seat, action);
      return action.type === "Roll" ? "roll" : "answer";
    }
    const due = Object.entries(this.timers).filter(
      ([, at]) => at <= Math.max(this.clock, this.alarm ?? 0),
    );
    await this.ring();
    return due.length === 0
      ? "early"
      : due.some(([kind]) => kind === "bot")
        ? "bot"
        : "expired";
  }
  /** What this wrote, its alarm apart. */
  async written(play: () => Promise<unknown>) {
    this.cursors = [];
    const moves = this.moves;
    await play();
    return {
      rows: this.cursors.reduce((sum, cursor) => sum + cursor.rowsWritten, 0),
      moves: this.moves - moves,
    };
  }
  /** One step of the match, and what it wrote. */
  async measured() {
    let step: Step = "early";
    const cost = await this.written(async () => {
      step = await this.step();
    });
    return { step: step as Step, ...cost };
  }
}

function post(path: string, body: unknown): Promise<Response> {
  return exports.default.fetch(
    new Request(`${origin}/api/rooms${path}`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}
const opening = ({ roomCode, token }: RoomCredentials) =>
  new Request(`${origin}/ws/room/${roomCode}`, {
    headers: {
      Upgrade: "websocket",
      Origin: origin,
      "Sec-WebSocket-Protocol": `polytour, seat.${token}`,
    },
  });
async function connect(credentials: RoomCredentials): Promise<void> {
  const { webSocket } = await exports.default.fetch(opening(credentials));
  if (!webSocket) throw new Error("Socket expected");
  webSocket.accept();
  clients.push(webSocket);
}
/** Seats these people and bots, starts their match and hands it to the test. */
async function inMatch(
  people: number,
  bots: number,
  test: (match: Match, host: RoomCredentials) => Promise<void>,
  config: Record<string, unknown> = {},
): Promise<void> {
  const created = await post("", { name: "Alex", bots, config });
  expect(created.status).toBe(201);
  const host = await created.json<RoomCredentials>();
  await connect(host);
  for (let guest = 1; guest < people; guest += 1)
    await connect(
      await (
        await post(`/${host.roomCode}/join`, { name: `Guest ${guest}` })
      ).json<RoomCredentials>(),
    );
  await runInDurableObject(
    env.GAME_ROOM.getByName(host.roomCode),
    async (instance, durable) => {
      const match = new Match(instance as unknown as Room, durable);
      for (const socket of match.sockets())
        await match.room.webSocketMessage(
          socket,
          JSON.stringify({ type: "sync", lastSeq: null }),
        );
      await match.room.webSocketMessage(
        match.sockets(0)[0],
        JSON.stringify({
          type: "lobby",
          id: "start",
          op: { type: "start", fillBots: false },
        }),
      );
      expect(match.saved.state.players).toHaveLength(people + bots);
      await test(match, host);
    },
  );
}

beforeEach(() => {
  vi.spyOn(env.ROOM_CREATION_RATE_LIMIT, "limit").mockResolvedValue({
    success: true,
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const socket of clients.splice(0)) socket.close(1000);
});

describe("The alarm of a room", () => {
  it.each([
    { when: "none is set", alarm: null, timer: 30_000, next: 30_000 },
    { when: "it is late", alarm: 40_000, timer: 30_000, next: 30_000 },
    { when: "it is on time", alarm: 30_000, timer: 30_000, next: null },
    { when: "it is early", alarm: 20_000, timer: 30_000, next: null },
    { when: "it rings in a second", alarm: 1_000, timer: 30_000, next: null },
    { when: "it is about to ring", alarm: 999, timer: 30_000, next: 30_000 },
    { when: "its alarm() failed", alarm: -5_000, timer: 30_000, next: 30_000 },
    { when: "a timer is overdue", alarm: 20_000, timer: -5_000, next: 1 },
    { when: "both are overdue", alarm: -5_000, timer: -2_000, next: 1 },
  ])("covers the first timer when $when", async ({ alarm, timer, next }) => {
    await inMatch(1, 1, async (match) => {
      const now = match.clock;
      match.setTimers({ cleanup: now + timer, "match-end": now + 60_000 });
      match.alarm = alarm === null ? null : now + alarm;
      match.moves = 0;
      await match.room.scheduleAlarm();
      // An alarm that already covers the timer is not written again.
      expect(match.moves).toBe(next === null ? 0 : 1);
      expect(match.alarm).toBe(now + (next ?? alarm ?? 0));
    });
  });

  it("stays where it is when somebody answers early, and rings once for nothing", async () => {
    await inMatch(4, 0, async (match) => {
      const first = match.saved.state.pending?.deadline;
      expect(match.alarm).toBe(first);
      match.moves = 0;
      expect(await match.step()).toBe("roll");
      expect(match.alarm).toBe(first);
      expect(match.moves).toBe(0);

      const { seq, state } = match.saved;
      const deadline = state.pending?.deadline ?? 0;
      expect(deadline).toBeGreaterThan(first ?? 0);
      const stored = match.stored();
      const send = vi.spyOn(match.room, "send");
      await match.ring();
      expect(match.clock).toBe(first);
      expect(match.stored()).toEqual(stored);
      expect(send).not.toHaveBeenCalled();
      expect(match.alarm).toBe(deadline);
      expect(match.moves).toBe(1);

      // Nobody answers this one: the room does, and not a moment later.
      await match.ring();
      expect(match.clock).toBe(deadline);
      expect(match.saved.seq).toBeGreaterThan(seq);
      expect(send).toHaveBeenCalled();
      expect(match.alarm).toBe(match.firstTimer);
    });
  });

  it("is gone during a pause, and back for the first timer after it", async () => {
    await inMatch(1, 1, async (match) => {
      const early = match.alarm;
      expect(early).toBe(match.firstTimer);
      match.clock += 3_000;
      await match.act(0, { type: "RequestPause" });
      expect(match.saved.state.pause?.kind).toBe("paused");
      expect(match.timers).toEqual({});
      expect(match.alarm).toBeNull();
      match.clock += WEEK;
      await match.act(0, { type: "ResumeGame" });
      expect(match.alarm).toBe(match.firstTimer);
      expect(match.alarm).toBeGreaterThan(match.clock);
    });
  });

  it("lets a room that everybody left sleep, then go", async () => {
    await inMatch(
      2,
      0,
      async (match) => {
        const first = match.alarm;
        const { seq } = match.saved;
        const [alex, bo] = match.sockets();
        await match.room.webSocketClose(alex);
        expect(match.saved.state.pause).toBeNull();
        await match.room.webSocketClose(bo);
        const grace = match.clock + 60_000;
        expect(match.timers).toMatchObject({
          "grace:0": grace,
          "grace:1": grace,
        });
        // The match is paused at once, but the alarm of its choice still rings.
        const { pause } = match.saved.state;
        expect(pause).toMatchObject({
          startedAt: match.clock,
          unattended: true,
        });
        expect(match.saved.seq).toBe(seq + 1);
        expect(match.alarm).toBe(first);
        await match.ring();
        expect(match.alarm).toBe(grace);
        await match.ring();
        expect(match.saved.state.pause).toEqual(pause);
        expect(match.saved.seq).toBe(seq + 1);
        expect(Object.keys(match.timers)).toEqual(["abandoned"]);
        expect(match.alarm).toBe(match.timers.abandoned);
        await match.ring();
        expect(match.stored()).toEqual({});
        expect(match.alarm).toBeNull();
      },
      { timeLimitMinutes: null },
    );
  });
});

describe("The rows a match writes", () => {
  /**
   * The state, the events with what caused them, and the next timer; a bot's
   * timer that rang is deleted too. The Free plan stops at 100,000 rows a day.
   * See "Rows written by a match" in docs/CLOUDFLARE_OPERATIONS.md before
   * raising a number.
   */
  const BUDGET = { answer: 3, roll: 3, bot: 4, early: 0 } as const;

  it.each([
    {
      table: "four people",
      people: 4,
      bots: 0,
      kinds: ["answer", "roll", "early"],
    },
    {
      // Alone against three, a person has too few turns with some dice.
      table: "two people and two bots",
      people: 2,
      bots: 2,
      kinds: ["answer", "roll", "bot"],
    },
  ] as const)(
    "stay within the budget of each step with $table",
    async ({ people, bots, kinds }) => {
      await inMatch(people, bots, async (match) => {
        const control = () => {
          const { pending, players } = match.saved.state;
          return players.find(({ seat }) => seat === pending?.seat)?.control;
        };
        const seen: Record<string, number> = {};
        for (let turn = 0; turn < 120; turn += 1) {
          const before = control();
          const { step, rows, moves } = await match.measured();
          expect(match.saved.state.status).toBe("active");
          // No deadline is ever later than the alarm.
          expect(match.alarm).not.toBeNull();
          expect(match.alarm).toBeLessThanOrEqual(match.firstTimer);
          expect(step).not.toBe("expired");
          if (step === "expired") continue;
          expect(moves, step).toBeLessThanOrEqual(1);
          // From a person to a bot, one timer is deleted for the other.
          const handover = before === "human" && control() === "bot" ? 1 : 0;
          expect(rows, step).toBeLessThanOrEqual(BUDGET[step] + handover);
          if (!handover) seen[step] = (seen[step] ?? 0) + 1;
        }
        for (const kind of kinds) expect(seen[kind], kind).toBeGreaterThan(3);
      });
    },
  );

  /**
   * The page of the first player goes, and is back two seconds later. Its lines
   * stay open to the end: one that closes meanwhile would be one more departure.
   */
  async function reload(
    match: Match,
    host: RoomCredentials,
    pages: WebSocket[],
  ) {
    const open = () =>
      match.sockets(0).filter(({ readyState }) => readyState === 1)[0];
    const leaving = await match.written(() =>
      match.room.webSocketClose(open()),
    );
    match.clock += 2_000;
    const coming = await match.written(async () => {
      const { webSocket } = await match.room.fetch(opening(host));
      if (!webSocket) throw new Error("Socket expected");
      webSocket.accept();
      pages.push(webSocket);
      await match.room.webSocketMessage(
        open(),
        JSON.stringify({ type: "sync", lastSeq: null }),
      );
    });
    return { leaving, coming };
  }
  it("stay few when the only player reloads the page, and fewer if it never ends", async () => {
    await inMatch(1, 1, async (match, host) => {
      const pages: WebSocket[] = [];
      for (let count = 1; count <= 9; count += 1) {
        const { leaving, coming } = await reload(match, host, pages);
        const { pause } = match.saved.state;
        // The pause and its end, then only the timers of who is there.
        if (count <= 5) {
          expect(pause, `reload ${count}`).toBeNull();
          // Or the room would sleep in the middle of the match.
          expect(match.alarm).not.toBeNull();
          expect(match.alarm).toBeLessThanOrEqual(match.firstTimer);
        } else expect(pause).toMatchObject({ unattended: true });
        expect(leaving.rows).toBeLessThanOrEqual(count <= 6 ? 6 : 2);
        expect(coming.rows).toBeLessThanOrEqual(count <= 5 ? 6 : 2);
        expect(leaving.moves + coming.moves).toBeLessThanOrEqual(3);
      }
      for (const page of pages) page.close(1000);
    });
  });
  it("are two when a player reloads the page beside somebody who plays", async () => {
    await inMatch(2, 0, async (match, host) => {
      const { seq } = match.saved;
      const pages: WebSocket[] = [];
      for (let count = 1; count <= 3; count += 1) {
        const { leaving, coming } = await reload(match, host, pages);
        expect(leaving.rows + coming.rows).toBe(2);
      }
      expect(match.saved.seq).toBe(seq);
      for (const page of pages) page.close(1000);
    });
  });
});
