import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";
import packageMetadata from "../package.json" with { type: "json" };
import worker from "../src/worker/index.js";

function allowedAdmissionBindings() {
  return {
    ROOM_CREATION_SOURCE_RATE_LIMIT: {
      limit: vi.fn().mockResolvedValue({ success: true }),
    },
    ROOM_CREATION_RATE_LIMIT: {
      limit: vi.fn().mockResolvedValue({ success: true }),
    },
    ROOM_ENTRY_RATE_LIMIT: {
      limit: vi.fn().mockResolvedValue({ success: true }),
    },
    ROOM_SEARCH_RATE_LIMIT: {
      limit: vi.fn().mockResolvedValue({ success: true }),
    },
    MATCHMAKER: {
      getByName: vi.fn().mockReturnValue({
        admitRoomCreation: vi.fn().mockResolvedValue({ success: true }),
      }),
    },
  };
}

describe("Application version", () => {
  it("serves the package version without storage bindings or cached responses", async () => {
    const context = createExecutionContext();
    const response = await worker.fetch(
      new Request("https://example.test/api/version"),
      {} as Env,
      context,
    );
    await waitOnExecutionContext(context);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ version: packageMetadata.version });
  });
});

describe("Unavailable room service", () => {
  it("identifies the verified Durable Object write limit without leaking details", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const bindings = {
      ...allowedAdmissionBindings(),
      GAME_ROOM: {
        getByName: () => ({
          init: () => {
            throw new Error(
              "Exceeded allowed rows written in Durable Objects free tier.",
            );
          },
        }),
      },
    } as unknown as Env;
    try {
      const context = createExecutionContext();
      const response = await worker.fetch(
        new Request("https://example.test/api/rooms", {
          method: "POST",
          body: JSON.stringify({ name: "Alex" }),
          headers: { "Content-Type": "application/json" },
        }),
        bindings,
        context,
      );
      await waitOnExecutionContext(context);
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "room-storage-limit" });
    } finally {
      logged.mockRestore();
    }
  });
  it.each([
    { path: "/api/rooms", method: "POST", body: { name: "Alex" } },
    {
      path: "/api/rooms/ABC234/join",
      method: "POST",
      body: { name: "Alex" },
    },
    { path: "/api/rooms/ABC234/screen", method: "POST", body: {} },
    {
      path: "/api/rooms/ABC234/link",
      method: "POST",
      body: { key: "a".repeat(32) },
    },
    { path: "/api/rooms/ABC234", method: "GET", body: undefined },
  ])("returns safe JSON when $path fails", async ({ path, method, body }) => {
    const internalError = new Error(
      "Internal storage failure for a private room",
    );
    const fail = vi.fn().mockRejectedValue(internalError);
    const bindings = {
      ...allowedAdmissionBindings(),
      GAME_ROOM: {
        getByName: () => ({
          init: fail,
          join: fail,
          addScreen: fail,
          linkDevice: fail,
          fetch: fail,
        }),
      },
    } as unknown as Env;
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const context = createExecutionContext();
      const response = await worker.fetch(
        new Request(`https://example.test${path}`, {
          method,
          headers: {
            Origin: "https://example.test",
            "Content-Type": "application/json",
          },
          body: body ? JSON.stringify(body) : undefined,
        }),
        bindings,
        context,
      );
      await waitOnExecutionContext(context);
      expect(response.status).toBe(503);
      expect(response.headers.get("Content-Type")).toContain(
        "application/json",
      );
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({
        error: "room-service-unavailable",
      });
      expect(fail).toHaveBeenCalledOnce();
      expect(logged).toHaveBeenCalledWith("Room service failed", internalError);
    } finally {
      logged.mockRestore();
    }
  });
});

describe("Room creation admission and allocation-free health", () => {
  async function request(
    bindings: Env,
    path = "/api/rooms",
    options: RequestInit<IncomingRequestCfProperties> = {},
  ) {
    const context = createExecutionContext();
    const response = await worker.fetch(
      new Request(`https://example.test${path}`, {
        method: "POST",
        headers: {
          Origin: "https://example.test",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ name: "Alex" }),
        ...options,
      }),
      bindings,
      context,
    );
    await waitOnExecutionContext(context);
    return response;
  }

  const from = (address: string, extra: Record<string, string> = {}) => ({
    headers: {
      "Content-Type": "application/json",
      "CF-Connecting-IP": address,
      ...extra,
    },
  });

  it("counts a LAN party as one connection, whatever its browsers send", async () => {
    const admission = allowedAdmissionBindings();
    const init = vi.fn().mockResolvedValue({ roomCode: "ABC234" });
    const bindings = {
      ...admission,
      GAME_ROOM: { getByName: vi.fn().mockReturnValue({ init }) },
    } as unknown as Env;
    for (const browser of ["one", "two", "three"]) {
      const response = await request(
        bindings,
        "/api/rooms",
        from("192.0.2.10", {
          Cookie: `browser=${browser}`,
          "X-Browser-Id": browser,
          "X-Forwarded-For": `198.51.100.${browser.length}`,
        }),
      );
      expect(response.status).toBe(201);
    }
    await request(bindings, "/api/rooms", from("192.0.2.11"));
    const names = admission.MATCHMAKER.getByName.mock.calls.map(([name]) =>
      String(name),
    );
    expect(new Set(names.slice(0, 3)).size).toBe(1);
    expect(names[3]).not.toBe(names[0]);
    // The address itself is written nowhere.
    expect(names.join()).not.toContain("192.0.2");
    expect(admission.ROOM_CREATION_SOURCE_RATE_LIMIT.limit.mock.calls).toEqual(
      names.map((key) => [{ key }]),
    );
    for (const [limit] of admission.ROOM_CREATION_RATE_LIMIT.limit.mock.calls)
      expect(limit).toEqual({ key: "room-creation" });
  });

  it("has no limit shared by everyone on the rooms people create", async () => {
    const admission = allowedAdmissionBindings();
    const init = vi.fn().mockResolvedValue({ roomCode: "ABC234" });
    const bindings = {
      ...admission,
      GAME_ROOM: { getByName: vi.fn().mockReturnValue({ init }) },
    } as unknown as Env;
    // One more than the former allowance of the whole game for a day.
    for (let host = 0; host <= 1_000; host += 1) {
      const address = `198.18.${host >> 8}.${host & 255}`;
      const response = await request(bindings, "/api/rooms", from(address));
      expect(response.status).toBe(201);
    }
    const names = admission.MATCHMAKER.getByName.mock.calls.map(
      ([name]) => name,
    );
    expect(new Set(names).size).toBe(1_001);
  });

  it("stops a connection that spams before it uses what others share", async () => {
    const admission = allowedAdmissionBindings();
    admission.ROOM_CREATION_SOURCE_RATE_LIMIT.limit.mockResolvedValue({
      success: false,
    });
    const roomLookup = vi.fn();
    const response = await request(
      { ...admission, GAME_ROOM: { getByName: roomLookup } } as unknown as Env,
      "/api/rooms",
      from("192.0.2.10"),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(await response.json()).toEqual({ error: "rate-limited" });
    expect(admission.ROOM_CREATION_RATE_LIMIT.limit).not.toHaveBeenCalled();
    expect(admission.MATCHMAKER.getByName).not.toHaveBeenCalled();
    expect(roomLookup).not.toHaveBeenCalled();
  });

  it("says when a connection that used its allowance can create a room again", async () => {
    const admission = allowedAdmissionBindings();
    admission.MATCHMAKER.getByName.mockReturnValue({
      admitRoomCreation: vi
        .fn()
        .mockResolvedValue({ success: false, retryAfter: 7 }),
    });
    const roomLookup = vi.fn();
    const response = await request(
      { ...admission, GAME_ROOM: { getByName: roomLookup } } as unknown as Env,
      "/api/rooms",
      from("192.0.2.10"),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("7");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "rate-limited" });
    expect(roomLookup).not.toHaveBeenCalled();
  });

  it("answers another site before it counts anything", async () => {
    const admission = allowedAdmissionBindings();
    const response = await request(
      { ...admission, GAME_ROOM: {} } as unknown as Env,
      "/api/rooms",
      {
        headers: {
          Origin: "https://elsewhere.test",
          "Content-Type": "application/json",
        },
      },
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "origin-rejected" });
    expect(admission.ROOM_CREATION_RATE_LIMIT.limit).not.toHaveBeenCalled();
    expect(admission.MATCHMAKER.getByName).not.toHaveBeenCalled();
  });

  it("rejects at the edge before parsing a body or looking up any DO", async () => {
    const admission = allowedAdmissionBindings();
    admission.ROOM_CREATION_RATE_LIMIT.limit.mockResolvedValue({
      success: false,
    });
    const roomLookup = vi.fn();
    const response = await request(
      { ...admission, GAME_ROOM: { getByName: roomLookup } } as unknown as Env,
      "/api/rooms",
      { body: "not json" },
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "rate-limited" });
    expect(roomLookup).not.toHaveBeenCalled();
  });

  it("does not spend the allowance of a connection on invalid input", async () => {
    const admission = allowedAdmissionBindings();
    const roomLookup = vi.fn();
    const response = await request(
      { ...admission, GAME_ROOM: { getByName: roomLookup } } as unknown as Env,
      "/api/rooms",
      { ...from("192.0.2.10"), body: JSON.stringify({ name: "" }) },
    );
    expect(response.status).toBe(400);
    expect(admission.MATCHMAKER.getByName).not.toHaveBeenCalled();
    expect(roomLookup).not.toHaveBeenCalled();
  });

  it.each(["source", "location", "allowance"])(
    "fails closed when the %s gate fails",
    async (gate) => {
      const admission = allowedAdmissionBindings();
      const failure = new Error("private limiter failure");
      if (gate === "source")
        admission.ROOM_CREATION_SOURCE_RATE_LIMIT.limit.mockRejectedValue(
          failure,
        );
      else if (gate === "location")
        admission.ROOM_CREATION_RATE_LIMIT.limit.mockRejectedValue(failure);
      else
        admission.MATCHMAKER.getByName.mockReturnValue({
          admitRoomCreation: vi.fn().mockRejectedValue(failure),
        });
      const roomLookup = vi.fn();
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        const response = await request(
          {
            ...admission,
            GAME_ROOM: { getByName: roomLookup },
          } as unknown as Env,
          "/api/rooms",
          from("192.0.2.10"),
        );
        expect(response.status).toBe(503);
        expect(response.headers.get("Cache-Control")).toBe("no-store");
        expect(await response.json()).toEqual({
          error: "room-service-unavailable",
        });
        expect(roomLookup).not.toHaveBeenCalled();
      } finally {
        logged.mockRestore();
      }
    },
  );

  it.each([
    { path: "/api/health", body: { status: "ok" } },
    {
      path: "/api/rooms/ABC234/health",
      body: { kind: "game-room", status: "ok" },
    },
    {
      path: "/api/queues/arbitrary-name/health",
      body: { kind: "matchmaker", status: "ok" },
    },
  ])("$path does not look up any namespace", async ({ path, body }) => {
    const lookup = vi.fn(() => {
      throw new Error("health must not touch a DO");
    });
    const limit = vi.fn();
    const response = await request(
      {
        GAME_ROOM: { getByName: lookup },
        MATCHMAKER: { getByName: lookup },
        ROOM_CREATION_RATE_LIMIT: { limit },
      } as unknown as Env,
      path,
      { method: "GET", body: undefined },
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(body);
    expect(lookup).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
  });

  it("validates a health room code without allocating an object", async () => {
    const lookup = vi.fn();
    const response = await request(
      { GAME_ROOM: { getByName: lookup } } as unknown as Env,
      "/api/rooms/not-a-code/health",
      { method: "GET", body: undefined },
    );
    expect(response.status).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("keeps joins outside the creation gates", async () => {
    const admission = allowedAdmissionBindings();
    admission.ROOM_CREATION_RATE_LIMIT.limit.mockResolvedValue({
      success: false,
    });
    const join = vi.fn().mockResolvedValue({ roomCode: "ABC234" });
    const response = await request(
      {
        ...admission,
        GAME_ROOM: { getByName: vi.fn().mockReturnValue({ join }) },
      } as unknown as Env,
      "/api/rooms/ABC234/join",
    );
    expect(response.status).toBe(200);
    expect(join).toHaveBeenCalledOnce();
    expect(admission.ROOM_CREATION_RATE_LIMIT.limit).not.toHaveBeenCalled();
  });
});

describe("Joining and looking up a room", () => {
  const entries = [
    { path: "/api/rooms/ABC234/join", method: "POST" },
    { path: "/api/rooms/ABC234/screen", method: "POST" },
    { path: "/api/rooms/ABC234/link", method: "POST" },
    { path: "/api/rooms/ABC234", method: "GET" },
  ];
  async function reach(
    bindings: Record<string, unknown>,
    { path, method }: { path: string; method: string },
    headers: Record<string, string> = {},
  ) {
    const room = {
      join: vi.fn().mockResolvedValue({ roomCode: "ABC234" }),
      addScreen: vi.fn().mockResolvedValue({ roomCode: "ABC234" }),
      linkDevice: vi.fn().mockResolvedValue({ roomCode: "ABC234" }),
      leave: vi.fn().mockResolvedValue({ ok: true }),
      fetch: vi.fn(async () => Response.json({ status: "lobby" })),
    };
    const getByName = vi.fn().mockReturnValue(room);
    const context = createExecutionContext();
    const response = await worker.fetch(
      new Request(`https://example.test${path}`, {
        method,
        headers: { "Content-Type": "application/json", ...headers },
        body:
          method === "POST"
            ? JSON.stringify(
                path.endsWith("/link")
                  ? { key: "a".repeat(32) }
                  : { name: "Alex" },
              )
            : undefined,
      }),
      { ...bindings, GAME_ROOM: { getByName } } as unknown as Env,
      context,
    );
    await waitOnExecutionContext(context);
    return { response, getByName };
  }

  it.each(entries)(
    "counts $method $path for the room and the location, whoever asks",
    async (entry) => {
      const bindings = allowedAdmissionBindings();
      for (const browser of ["one", "two"]) {
        const { response } = await reach(bindings, entry, {
          Cookie: `browser=${browser}`,
          "CF-Connecting-IP": `192.0.2.${browser.length}`,
        });
        expect(response.status).toBe(200);
      }
      expect(bindings.ROOM_ENTRY_RATE_LIMIT.limit.mock.calls).toEqual([
        [{ key: "ABC234" }],
        [{ key: "ABC234" }],
      ]);
      expect(bindings.ROOM_SEARCH_RATE_LIMIT.limit.mock.calls).toEqual([
        [{ key: "room-search" }],
        [{ key: "room-search" }],
      ]);
      expect(bindings.ROOM_CREATION_RATE_LIMIT.limit).not.toHaveBeenCalled();
    },
  );

  it.each(
    entries.flatMap((entry) =>
      (["ROOM_ENTRY_RATE_LIMIT", "ROOM_SEARCH_RATE_LIMIT"] as const).map(
        (full) => ({ ...entry, full }),
      ),
    ),
  )(
    "asks to come back later when $full is used up for $method $path",
    async ({ full, ...entry }) => {
      const bindings = allowedAdmissionBindings();
      bindings[full].limit.mockResolvedValue({ success: false });
      const { response, getByName } = await reach(bindings, entry);
      expect(response.status).toBe(429);
      expect(response.headers.get("Retry-After")).toBe("60");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(await response.json()).toEqual({ error: "rate-limited" });
      expect(getByName).not.toHaveBeenCalled();
    },
  );

  it.each(entries.filter(({ method }) => method === "POST"))(
    "answers another site at $path before it counts anything",
    async (entry) => {
      const bindings = allowedAdmissionBindings();
      const { response, getByName } = await reach(bindings, entry, {
        Origin: "https://elsewhere.test",
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "origin-rejected" });
      expect(getByName).not.toHaveBeenCalled();
      expect(bindings.ROOM_ENTRY_RATE_LIMIT.limit).not.toHaveBeenCalled();
    },
  );

  it("lets friends in while a counter is out of order, and opens none for a wrong code", async () => {
    const bindings = allowedAdmissionBindings();
    const wrong = await reach(bindings, {
      path: "/api/rooms/not-a-code/join",
      method: "POST",
    });
    expect(wrong.response.status).toBe(400);
    expect(bindings.ROOM_ENTRY_RATE_LIMIT.limit).not.toHaveBeenCalled();
    expect(bindings.ROOM_SEARCH_RATE_LIMIT.limit).not.toHaveBeenCalled();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      bindings.ROOM_ENTRY_RATE_LIMIT.limit.mockRejectedValue(new Error("down"));
      expect((await reach(bindings, entries[0])).response.status).toBe(200);
      expect(logged).toHaveBeenCalledOnce();
    } finally {
      logged.mockRestore();
    }
  });

  it("never counts connections and departures", async () => {
    const bindings = allowedAdmissionBindings();
    await reach(bindings, { path: "/ws/room/ABC234", method: "GET" });
    const { response } = await reach(
      bindings,
      { path: "/api/rooms/ABC234/leave", method: "POST" },
      {
        Origin: "https://example.test",
        Authorization: `Bearer ${"a".repeat(64)}`,
      },
    );
    expect(response.status).toBe(200);
    expect(bindings.ROOM_ENTRY_RATE_LIMIT.limit).not.toHaveBeenCalled();
    expect(bindings.ROOM_SEARCH_RATE_LIMIT.limit).not.toHaveBeenCalled();
  });
});
