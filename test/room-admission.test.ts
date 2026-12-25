import {
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Matchmaker } from "../src/worker/Matchmaker.js";
import {
  connectionKey,
  connectionOf,
  nextRoomAdmission,
  ROOM_ADMISSION_KEY,
  ROOM_CREATION_LIMIT,
} from "../src/worker/room-admission.js";

const { burst, every } = ROOM_CREATION_LIMIT;
const noon = Date.UTC(2026, 11, 25, 12);

describe("Rooms one connection can create", () => {
  it("lets a LAN party open 100 rooms at once, then one more a minute", () => {
    let whole: number | undefined;
    for (let room = 0; room < 100; room += 1) {
      const result = nextRoomAdmission(whole, noon);
      if (!result.success) throw new Error("LAN party refused");
      whole = result.whole;
    }
    expect(nextRoomAdmission(whole, noon)).toEqual({
      success: false,
      retryAfter: 60,
    });
    expect(nextRoomAdmission(whole, noon + 59_001)).toEqual({
      success: false,
      retryAfter: 1,
    });
    expect(nextRoomAdmission(whole, noon + 60_000).success).toBe(true);
  });

  it("bounds what somebody who never stops creates in a day", () => {
    let whole: number | undefined;
    let rooms = 0;
    for (let at = noon; at < noon + 86_400_000; at += 5_000) {
      const result = nextRoomAdmission(whole, at);
      if (!result.success) continue;
      whole = result.whole;
      rooms += 1;
    }
    expect(rooms).toBeLessThanOrEqual(burst + 86_400_000 / every);
  });

  it("gives nothing extra after a long rest or when the clock moves back", () => {
    expect(nextRoomAdmission(noon - 86_400_000, noon)).toEqual({
      success: true,
      whole: noon + every,
    });
    const spent = noon + burst * every;
    expect(nextRoomAdmission(spent, noon - 1_000).success).toBe(false);
  });
});

describe("The connection a request comes from", () => {
  const from = (address?: string) =>
    connectionOf(new Headers(address ? { "CF-Connecting-IP": address } : {}));

  it("keeps an IPv4 address and the /64 network of an IPv6 one", () => {
    expect(from("192.0.2.10")).toBe("192.0.2.10");
    const home = "2001:db8:a:b::/64";
    expect(from("2001:db8:a:b:1:2:3:4")).toBe(home);
    expect(from("2001:0DB8:000a:000b::9")).toBe(home);
    expect(from("2001:db8:a:c::9")).not.toBe(home);
    expect(from("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(from("2001::1:2:3:4:5:6")).toBe("2001:0:1:2::/64");
  });

  it("counts nothing on the computer that serves the game", () => {
    for (const address of [undefined, "127.0.0.1", "::1", "::ffff:127.0.0.1"])
      expect(from(address)).toBeNull();
  });

  it("names its counters without its address", async () => {
    const key = await connectionKey("192.0.2.10");
    expect(key).toMatch(/^rooms-from:[0-9a-f]{64}$/);
    expect(await connectionKey("192.0.2.10")).toBe(key);
    expect(await connectionKey("192.0.2.11")).not.toBe(key);
  });
});

describe("The stored allowance of a connection", () => {
  afterEach(() => vi.restoreAllMocks());
  const matchmaker = (): DurableObjectStub<Matchmaker> =>
    env.MATCHMAKER.getByName(`admission-test-${crypto.randomUUID()}`);
  const stored = (stub: DurableObjectStub<Matchmaker>) =>
    runInDurableObject(stub, async (_object, state) => ({
      records: Array.from(state.storage.kv.list<number>()),
      alarm: await state.storage.getAlarm(),
    }));

  it("admits exactly the burst when everyone creates at the same time", async () => {
    const admission = matchmaker();
    const results = await Promise.all(
      Array.from({ length: burst + 10 }, () => admission.admitRoomCreation()),
    );
    expect(results.filter((result) => result.success)).toHaveLength(burst);
    const { records, alarm } = await stored(admission);
    expect(records.map(([key]) => key)).toEqual([ROOM_ADMISSION_KEY]);
    expect(alarm).not.toBeNull();
  });

  it("remembers what was spent across a sleep, and stores nothing for a refusal", async () => {
    const admission = matchmaker();
    const spent = Date.now() + burst * every;
    await runInDurableObject(admission, (_object, state) =>
      state.storage.kv.put(ROOM_ADMISSION_KEY, spent),
    );
    await evictDurableObject(admission);
    const result = await admission.admitRoomCreation();
    expect(result.success).toBe(false);
    expect(await stored(admission)).toEqual({
      records: [[ROOM_ADMISSION_KEY, spent]],
      alarm: null,
    });
  });

  it("does not limit one connection for what another one did", async () => {
    const spammer = matchmaker();
    await runInDurableObject(spammer, (_object, state) =>
      state.storage.kv.put(ROOM_ADMISSION_KEY, Date.now() + burst * every),
    );
    expect((await spammer.admitRoomCreation()).success).toBe(false);
    expect(await matchmaker().admitRoomCreation()).toEqual({ success: true });
  });

  it("forgets the connection once its allowance is whole again", async () => {
    const admission = matchmaker();
    await admission.admitRoomCreation();
    await admission.admitRoomCreation();
    // The first alarm comes for the first room: the second one still counts.
    expect(await runDurableObjectAlarm(admission)).toBe(true);
    const waiting = await stored(admission);
    expect(waiting.alarm).toBe(waiting.records[0][1]);
    await runInDurableObject(admission, (_object, state) =>
      state.storage.kv.put(ROOM_ADMISSION_KEY, Date.now() - 1),
    );
    expect(await runDurableObjectAlarm(admission)).toBe(true);
    expect(await stored(admission)).toEqual({ records: [], alarm: null });
  });

  it("answers the health check without creating storage", async () => {
    const admission = matchmaker();
    const response = await admission.fetch("https://example.test/health");
    expect(await response.json()).toEqual({ kind: "matchmaker", status: "ok" });
    expect((await stored(admission)).records).toEqual([]);
  });
});
