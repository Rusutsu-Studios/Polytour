import {
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { describe, expect, it, vi } from "vitest";
import {
  ClientMessageSchema,
  CreateRoomSchema,
  type RoomCredentials,
  type ServerMessage,
} from "../src/shared/protocol/index.js";
import worker from "../src/worker/index.js";
import { contentSecurityPolicy } from "../src/worker/security.js";
import { PRODUCTION_ORIGIN } from "../src/worker/seo.js";

const origin = "https://example.test";

async function request(
  url: string,
  options: RequestInit<IncomingRequestCfProperties> = {},
) {
  const page = vi.fn().mockImplementation(
    () =>
      new Response("<!doctype html><title>Polytour</title>", {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      }),
  );
  const context = createExecutionContext();
  const response = await worker.fetch(
    new Request(url, { redirect: "manual", ...options }),
    { ASSETS: { fetch: page } } as unknown as Env,
    context,
  );
  await waitOnExecutionContext(context);
  return { response, page };
}
const directives = (policy: string | null) =>
  new Map(
    (policy ?? "").split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ");
      return [name, sources] as const;
    }),
  );

describe("Protection of the pages", () => {
  it.each([
    ["/", 200],
    ["/?room=ABC234", 200],
    ["/rooms/ABC234", 200],
    ["/wrong-turn", 404],
  ])("runs only the game's own scripts on %s", async (path, status) => {
    const { response } = await request(`${PRODUCTION_ORIGIN}${path}`, {
      headers: { Accept: "text/html" },
    });
    expect(response.status).toBe(status);
    const policy = directives(response.headers.get("Content-Security-Policy"));
    expect(policy.get("script-src")).toEqual([
      "'self'",
      expect.stringMatching(/^'nonce-[A-Za-z0-9+/]{22}=='$/),
    ]);
    expect(policy.get("default-src")).toEqual(["'self'"]);
    expect(policy.get("connect-src")).toEqual([
      "'self'",
      "data:",
      "wss://polytour.fun",
    ]);
    for (const refused of ["object-src", "base-uri", "frame-ancestors"])
      expect(policy.get(refused)).toEqual(["'none'"]);
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Referrer-Policy")).toBe("same-origin");
  });
  it("never uses a nonce twice", async () => {
    const policies = await Promise.all(
      Array.from({ length: 8 }, async () =>
        (await request(`${PRODUCTION_ORIGIN}/`)).response.headers.get(
          "Content-Security-Policy",
        ),
      ),
    );
    expect(new Set(policies).size).toBe(8);
  });
  it("allows inline scripts to Vite's development page only", () => {
    const local = new URL("http://127.0.0.1:5173/");
    expect(contentSecurityPolicy(local, null)).toContain(
      "script-src 'self' 'unsafe-inline';",
    );
    expect(contentSecurityPolicy(local, null)).toContain("ws://127.0.0.1:5173");
    expect(
      directives(contentSecurityPolicy(local, "test-nonce")).get("script-src"),
    ).toEqual(["'self'", "'nonce-test-nonce'"]);
  });
  it("protects service answers too, without a page policy", async () => {
    const { response } = await request(`${PRODUCTION_ORIGIN}/api/version`);
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Strict-Transport-Security")).toBe(
      "max-age=15552000",
    );
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
  });
});

describe("Plain HTTP", () => {
  it.each([
    "polytour.fun/",
    "polytour.fun/?room=ABC234",
    "polytour.fun/rooms/ABC234",
    "polytour.fun/robots.txt",
    "polytour.rusutsu.workers.dev/",
  ])("sends http://%s to the same address over HTTPS", async (address) => {
    const { response, page } = await request(`http://${address}`);
    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe(`https://${address}`);
    expect(page).not.toHaveBeenCalled();
  });
  it("creates no room and gives no token over HTTP", async () => {
    const { response } = await request("http://polytour.fun/api/rooms", {
      method: "POST",
      headers: { Origin: "http://polytour.fun" },
      body: JSON.stringify({ name: "Alex" }),
    });
    expect(response.status).toBe(308);
    expect(await response.text()).toBe("");
  });
  it.each(["http://localhost:5173/", "http://192.168.1.20:5173/"])(
    "leaves the development server at %s alone",
    async (url) => {
      const { response } = await request(url);
      expect(response.status).toBe(200);
      expect(response.headers.get("Strict-Transport-Security")).toBeNull();
    },
  );
});

describe("Hostile input", () => {
  const post = (path: string, body: unknown) =>
    exports.default.fetch(
      new Request(`${origin}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  async function welcome(credentials: RoomCredentials) {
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
    const socket = response.webSocket;
    if (!socket) throw new Error("Socket expected");
    const raw = await new Promise<string>((resolve) => {
      socket.addEventListener("message", (event: MessageEvent) =>
        resolve(String(event.data)),
      );
      socket.accept();
      socket.send(JSON.stringify({ type: "sync", lastSeq: null }));
    });
    socket.close(1000);
    return { raw, message: JSON.parse(raw) as ServerMessage };
  }

  it("keeps SQL and HTML in a name as plain text", async () => {
    const names = ["'); DROP TABLE seats;--", "<img src=x onerror=a()>"];
    const created = await post("/api/rooms", { name: names[0] });
    expect(created.status).toBe(201);
    const creator = await created.json<RoomCredentials>();
    const joined = await post(`/api/rooms/${creator.roomCode}/join`, {
      name: names[1],
    });
    expect(joined.status).toBe(200);
    const guest = await joined.json<RoomCredentials>();
    const { raw, message } = await welcome(creator);
    if (message.type !== "welcome") throw new Error("Welcome expected");
    expect(message.lobby.seats.slice(0, 2).map((entry) => entry.name)).toEqual(
      names,
    );
    // What everybody in the room receives never lets them play for each other.
    for (const { token } of [creator, guest]) expect(raw).not.toContain(token);
    expect(raw).not.toMatch(/token|[a-f0-9]{64}/);
  });

  it.each([
    '{"name":"Alex","__proto__":{"config":{"startingCash":1}},"seat":3}',
    '{"name":"Alex","config":{"startingCash":1e99}}',
    '{"name":"Alex","config":{"startingCash":-1}}',
    '{"name":"Alex","config":{"rngState":7}}',
    '{"name":{"$ne":null}}',
    "[".repeat(4_000),
  ])("opens no room for %.60s", async (body) => {
    expect((await post("/api/rooms", body)).status).toBe(400);
  });

  it("does not let a crafted body change what objects inherit", () => {
    CreateRoomSchema.safeParse(
      JSON.parse('{"name":"Alex","__proto__":{"polluted":true}}'),
    );
    ClientMessageSchema.safeParse(
      JSON.parse(
        '{"type":"lobby","id":"a","op":{"type":"settings","config":{"botCanBuild":true,"__proto__":{"polluted":true}}}}',
      ),
    );
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it.each([
    {
      type: "intent",
      id: "a",
      atSeq: 1,
      action: { type: "Roll", dice: [6, 6] },
    },
    { type: "intent", id: "a", atSeq: 1, action: { type: "Roll", power: 0 } },
    { type: "intent", id: "a", atSeq: 1, action: { type: "Roll", power: 9.5 } },
    {
      type: "intent",
      id: "a",
      atSeq: 1,
      action: { type: "Buy", level: 0, price: 1 },
    },
    { type: "intent", id: "a", atSeq: 1, action: { type: "Sell", tile: -1 } },
    { type: "intent", id: "a", atSeq: 1, action: { type: "Sell", tile: 1.5 } },
    {
      type: "intent",
      id: "a",
      atSeq: 1,
      action: { type: "GameOver", winner: 0 },
    },
    {
      type: "intent",
      id: "'; DROP TABLE state;--",
      atSeq: 1,
      action: { type: "Roll" },
    },
    {
      type: "intent",
      id: "a",
      atSeq: 1,
      seat: "0 OR 1=1",
      action: { type: "Roll" },
    },
    { type: "events", fromSeq: 1, toSeq: 1, events: [] },
    { type: "lobby", id: "a", op: { type: "admit", member: "%" } },
  ])("refuses a message that says more than an intent: %j", (message) => {
    expect(ClientMessageSchema.safeParse(message).success).toBe(false);
  });
});
