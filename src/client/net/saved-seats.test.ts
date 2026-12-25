import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RoomCredentials } from "../../shared/protocol/index.js";
import {
  findSeatOffer,
  forgetSeat,
  holdSeat,
  noteController,
  ownSeat,
  rememberSeat,
  renewSeat,
  seatIsOpen,
  watchSavedSeats,
} from "./saved-seats.js";

const DAY = 86_400_000;
const KEY = "polytour-seats-v1";

/** The browser's locks, shared by every tab: one at a time, in turn. */
class Locks {
  readonly holders = new Map<string, number>();
  readonly #queue: { name: string; start: () => void }[] = [];
  request(
    name: string,
    options: { signal?: AbortSignal },
    work: () => unknown,
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const start = () => {
        this.holders.set(name, 1);
        void Promise.resolve(work()).then((value) => {
          this.holders.delete(name);
          resolve(value);
          const next = this.#queue.findIndex((entry) => entry.name === name);
          if (next >= 0) this.#queue.splice(next, 1)[0].start();
        });
      };
      if (options.signal?.aborted) {
        reject(new Error("aborted"));
        return;
      }
      if (!this.holders.has(name)) {
        start();
        return;
      }
      const entry = { name, start };
      this.#queue.push(entry);
      options.signal?.addEventListener("abort", () => {
        const place = this.#queue.indexOf(entry);
        if (place < 0) return;
        this.#queue.splice(place, 1);
        reject(new Error("aborted"));
      });
    });
  }
  async query() {
    return { held: [...this.holders.keys()].map((name) => ({ name })) };
  }
}

let stored: Map<string, string>;
let locks: Locks;
let rooms: Record<string, () => Response>;
let asked: string[];

const room = (status: string) => () => Response.json({ status, locked: false });
const gone = () => Response.json({ error: "room-not-found" }, { status: 404 });
const seat = (roomCode: string, token: string): RoomCredentials => ({
  roomCode,
  seat: 0,
  token: `test-${token}-not-real`,
});
const find = (roomCode: string | null = null, closed = () => {}) =>
  findSeatOffer(roomCode, new AbortController().signal, closed);
const saved = () => JSON.parse(stored.get(KEY) ?? "[]") as { token: string }[];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: 1_000 * DAY });
  stored = new Map();
  locks = new Locks();
  rooms = {};
  asked = [];
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal("navigator", { locks });
  vi.stubGlobal("fetch", async (url: string) => {
    const code = url.split("/").at(-1) ?? "";
    asked.push(code);
    return (rooms[code] ?? gone)();
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the seat to come back to", () => {
  it("offers the last seat played, in a room that still exists", async () => {
    rooms = { ABCD23: room("playing"), WXYZ89: room("lobby") };
    rememberSeat(seat("WXYZ89", "old"), "Ada");
    rememberSeat(seat("ABCD23", "new"), "Poli");
    await expect(find()).resolves.toEqual({
      credentials: seat("ABCD23", "new"),
      name: "Poli",
      status: "playing",
      controller: false,
    });
    expect(asked).toEqual(["ABCD23"]);
  });

  it("knows what the player had in their hands", async () => {
    rooms = { ABCD23: room("playing"), WXYZ89: room("playing") };
    const phone = seat("ABCD23", "phone");
    rememberSeat(seat("WXYZ89", "other"), "Ada");
    rememberSeat(phone, "Poli");
    noteController(phone.token, true);
    // Neither a reconnection nor a closed tab changes that.
    rememberSeat(phone, "Poli");
    renewSeat(phone.token);
    await expect(find()).resolves.toEqual({
      credentials: phone,
      name: "Poli",
      status: "playing",
      controller: true,
    });
    await expect(ownSeat("ABCD23", "Poli")).resolves.toEqual(phone);
    noteController(phone.token, false);
    await expect(find()).resolves.toMatchObject({ controller: false });
    noteController("test-unknown-not-real", true);
    expect(saved()).toHaveLength(2);
    expect(JSON.stringify(saved())).not.toContain("controller");
  });

  it("asks nothing for a player who never sat down", async () => {
    await expect(find()).resolves.toBeNull();
    expect(asked).toEqual([]);
  });

  it("forgets a room that has expired and looks at the one before", async () => {
    rooms = { WXYZ89: room("playing") };
    rememberSeat(seat("WXYZ89", "old"), "Ada");
    rememberSeat(seat("ABCD23", "new"), "Poli");
    await expect(find()).resolves.toMatchObject({ name: "Ada" });
    expect(saved().map(({ token }) => token)).toEqual(["test-old-not-real"]);
  });

  it("keeps a seat, without offering it, while the server cannot answer", async () => {
    rooms = { ABCD23: () => new Response("Error", { status: 503 }) };
    rememberSeat(seat("ABCD23", "new"), "Poli");
    await expect(find()).resolves.toBeNull();
    rooms = { ABCD23: room("playing") };
    await expect(find()).resolves.toMatchObject({ name: "Poli" });
  });

  it("offers only the seat of the room an invitation leads to", async () => {
    rooms = { ABCD23: room("playing"), WXYZ89: room("playing") };
    rememberSeat(seat("WXYZ89", "old"), "Ada");
    rememberSeat(seat("ABCD23", "new"), "Poli");
    await expect(find("WXYZ89")).resolves.toMatchObject({ name: "Ada" });
    await expect(find("QRST45")).resolves.toBeNull();
    expect(asked).toEqual(["WXYZ89"]);
  });
});

describe("a player who types the code of their own room", () => {
  beforeEach(() => {
    rememberSeat(seat("ABCD23", "ada"), "Ada");
    rememberSeat(seat("ABCD23", "bob"), "Bob");
  });

  it("gets their seat back under the same name", async () => {
    await expect(ownSeat("ABCD23", "Ada")).resolves.toEqual(
      seat("ABCD23", "ada"),
    );
  });

  it("is someone new under another name or in another room", async () => {
    await expect(ownSeat("ABCD23", "Poli")).resolves.toBeNull();
    await expect(ownSeat("WXYZ89", "Ada")).resolves.toBeNull();
  });

  it("does not take the seat from the tab that has it open", async () => {
    const release = holdSeat("test-ada-not-real");
    await vi.waitFor(() => expect(locks.holders.size).toBe(1));
    await expect(ownSeat("ABCD23", "Ada")).resolves.toBeNull();
    release();
    await vi.waitFor(() => expect(locks.holders.size).toBe(0));
    await expect(ownSeat("ABCD23", "Ada")).resolves.not.toBeNull();
  });
});

describe("a phone that scans the code of its room again", () => {
  it("finds its seat over the tab asleep behind it", async () => {
    rooms = { ABCD23: room("playing") };
    rememberSeat(seat("ABCD23", "ada"), "Ada");
    const release = holdSeat("test-ada-not-real");
    await vi.waitFor(() => expect(locks.holders.size).toBe(1));
    const { signal } = new AbortController();
    await expect(findSeatOffer("ABCD23", signal, () => {})).resolves.toBeNull();
    await expect(
      findSeatOffer("ABCD23", signal, () => {}, true),
    ).resolves.toMatchObject({
      credentials: seat("ABCD23", "ada"),
      name: "Ada",
    });
    await expect(ownSeat("ABCD23", "Ada", true)).resolves.toEqual(
      seat("ABCD23", "ada"),
    );
    await expect(ownSeat("ABCD23", "Bob", true)).resolves.toBeNull();
    release();
  });
});

describe("how long a seat is kept", () => {
  beforeEach(() => {
    rooms = { ABCD23: room("playing") };
    rememberSeat(seat("ABCD23", "new"), "Poli");
  });

  it("ends after seven days, like a paused room", async () => {
    vi.setSystemTime(1_007 * DAY - 1);
    await expect(find()).resolves.toMatchObject({ name: "Poli" });
    vi.setSystemTime(1_007 * DAY);
    await expect(find()).resolves.toBeNull();
    expect(asked).toEqual(["ABCD23"]);
    expect(stored.has(KEY)).toBe(false);
  });

  it("starts again when the tab closes", async () => {
    vi.setSystemTime(1_005 * DAY);
    renewSeat("test-new-not-real");
    vi.setSystemTime(1_011 * DAY);
    await expect(find()).resolves.toMatchObject({ name: "Poli" });
  });

  it("ends at once for a seat that is lost, even if its tab closes later", async () => {
    forgetSeat("test-new-not-real");
    renewSeat("test-new-not-real");
    await expect(find()).resolves.toBeNull();
    expect(stored.has(KEY)).toBe(false);
  });

  it("does not trust an end date further away than any seat gets", async () => {
    vi.setSystemTime(990 * DAY);
    await expect(find()).resolves.toBeNull();
    expect(stored.has(KEY)).toBe(false);
  });

  it("keeps no more seats than a table has", () => {
    for (let place = 0; place < 9; place++)
      rememberSeat(seat("ABCD23", String(place)), "Poli");
    expect(saved()).toHaveLength(8);
    expect(saved()[0].token).toBe("test-8-not-real");
  });

  it.each(["{", "null", '[{"roomCode":"ABCD23"}]'])(
    "ignores what it cannot read: %s",
    async (value) => {
      stored.set(KEY, value);
      await expect(find()).resolves.toBeNull();
    },
  );
});

describe("the seats of other tabs", () => {
  beforeEach(() => {
    rooms = { ABCD23: room("playing") };
    rememberSeat(seat("ABCD23", "ada"), "Ada");
    rememberSeat(seat("ABCD23", "poli"), "Poli");
  });
  const open = async (token: string) => {
    const close = holdSeat(token);
    await vi.waitFor(async () => expect(await seatIsOpen(token)).toBe(true));
    return close;
  };

  it("are never offered while they are open", async () => {
    await open("test-poli-not-real");
    await expect(find()).resolves.toMatchObject({ name: "Ada" });
    await open("test-ada-not-real");
    await expect(find()).resolves.toBeNull();
  });

  it("are offered as soon as they close", async () => {
    const close = await open("test-poli-not-real");
    await open("test-ada-not-real");
    const closed = vi.fn();
    await find(null, closed);
    expect(closed).not.toHaveBeenCalled();
    close();
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
    await expect(find()).resolves.toMatchObject({ name: "Poli" });
  });

  it("stay taken until the last copy of a tab closes", async () => {
    const first = await open("test-poli-not-real");
    const copy = holdSeat("test-poli-not-real");
    // The copy has to be in line before the first one goes.
    await new Promise((resolve) => setTimeout(resolve, 20));
    first();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await expect(seatIsOpen("test-poli-not-real")).resolves.toBe(true);
    copy();
    await vi.waitFor(async () =>
      expect(await seatIsOpen("test-poli-not-real")).toBe(false),
    );
  });

  it("never show their token in the name of a lock", async () => {
    await open("test-poli-not-real");
    expect([...locks.holders.keys()]).toEqual([
      expect.stringMatching(/^polytour-seat-[a-f0-9]{16}$/),
    ]);
  });

  it("cannot be told apart without locks, so nothing is kept or offered", async () => {
    stored.clear();
    vi.stubGlobal("navigator", {});
    rememberSeat(seat("ABCD23", "poli"), "Poli");
    expect(stored.size).toBe(0);
    await expect(seatIsOpen("test-poli-not-real")).resolves.toBe(true);
    await expect(find()).resolves.toBeNull();
    expect(asked).toEqual([]);
    holdSeat("test-poli-not-real")();
  });

  it("say when they change what is kept", () => {
    const listeners = new Set<(event: { key: string | null }) => void>();
    vi.stubGlobal("window", {
      addEventListener: (_: string, listener: () => void) =>
        listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) =>
        listeners.delete(listener),
    });
    const changed = vi.fn();
    const stop = watchSavedSeats(changed);
    for (const key of ["polytour-name", KEY, null])
      for (const listener of listeners) listener({ key });
    expect(changed).toHaveBeenCalledTimes(2);
    stop();
    expect(listeners.size).toBe(0);
  });
});
