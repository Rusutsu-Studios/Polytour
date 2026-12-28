import { type Context, Hono } from "hono";

import {
  CreateRoomSchema,
  JoinRoomSchema,
  LinkDeviceSchema,
  newRoomConfig,
  RoomCodeSchema,
  ShowRoomSchema,
} from "../shared/protocol/index.js";
import { APP_VERSION } from "../shared/version.js";
import { GameRoom } from "./GameRoom.js";
import { Matchmaker } from "./Matchmaker.js";
import { connectionKey, connectionOf } from "./room-admission.js";
import { addSecurityHeaders, httpsRedirect } from "./security.js";
import { robotsResponse, sitemapResponse, withSeoHeaders } from "./seo.js";
import { workerDiagnostics } from "./worker-diagnostics.js";

export { GameRoom, Matchmaker };

const app = new Hono<{ Bindings: Env }>();
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

app.get("/robots.txt", (context) => robotsResponse(new URL(context.req.url)));
app.get("/sitemap.xml", (context) => sitemapResponse(new URL(context.req.url)));
app.get("/index.html", (context) => {
  const url = new URL(context.req.url);
  return context.redirect(`/${url.search}`, 308);
});
app.get("/", (context) => context.env.ASSETS.fetch(context.req.raw));
/** The app itself answers here, without enabling an unrestricted SPA fallback. */
const appShell = (context: Context<{ Bindings: Env }>) => {
  const url = new URL(context.req.url);
  url.pathname = "/";
  return context.env.ASSETS.fetch(new Request(url, context.req.raw));
};
// The old browser route of a room, and the short address to type on a television.
app.get("/rooms/:roomCode", appShell);
app.get("/tv", appShell);
// A television's keyboard starts with a capital, and some browsers add the slash.
const toTv = (context: Context<{ Bindings: Env }>) =>
  context.redirect(`/tv${new URL(context.req.url).search}`, 308);
app.get("/:tv{[tT][vV]}", toTv);
app.get("/:tv{[tT][vV]}/", toTv);

app.onError((error, context) => {
  // Keep the cause in Worker logs, but never send internal failures as plain text
  // (or expose a storage error/stack to a player creating or joining a room).
  console.error("Room service failed", error);
  const code = error.message.includes(
    "Exceeded allowed rows written in Durable Objects free tier",
  )
    ? "room-storage-limit"
    : "room-service-unavailable";
  return context.json({ error: code }, 503, {
    "Cache-Control": "no-store",
  });
});

function roomCode(): string {
  // 32-symbol alphabet divides 256 exactly, so this mapping has no modulo bias.
  return Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (value) => ROOM_ALPHABET[value % ROOM_ALPHABET.length],
  ).join("");
}
function sameOrigin(request: Request, required = false): boolean {
  const origin = request.headers.get("Origin");
  return (
    origin === new URL(request.url).origin || (!required && origin === null)
  );
}
const RATE_LIMITED = [
  { error: "rate-limited" },
  429,
  { "Retry-After": "60", "Cache-Control": "no-store" },
] as const;
/**
 * Joining and looking up a room, counted for that room and for everybody at
 * this Cloudflare location. An address shared by a LAN party has no quota of
 * its own, and cookies or headers change nothing. Connections and departures of
 * people already in a room are not counted.
 */
async function mayReachRoom(env: Env, code: string): Promise<boolean> {
  try {
    const [room, location] = await Promise.all([
      env.ROOM_ENTRY_RATE_LIMIT.limit({ key: code }),
      env.ROOM_SEARCH_RATE_LIMIT.limit({ key: "room-search" }),
    ]);
    return room.success && location.success;
  } catch (error) {
    // Friends can still join when only the counter is out of order.
    console.error("Room entry limiter failed", error);
    return true;
  }
}
async function readJson(request: Request): Promise<unknown> {
  if (Number(request.headers.get("Content-Length") ?? 0) > 4096) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    bytes += chunk.value.byteLength;
    if (bytes > 4096) {
      await reader.cancel();
      return null;
    }
    chunks.push(chunk.value);
  }
  const buffer = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const body = new TextDecoder().decode(buffer);
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}

app.get("/api/health", (context) =>
  context.json(
    {
      status: "ok",
      ...(context.req.query("debug") === "1"
        ? { diagnostics: workerDiagnostics(context.req.raw) }
        : {}),
    },
    200,
    { "Cache-Control": "no-store" },
  ),
);
app.get("/api/version", (context) =>
  context.json({ version: APP_VERSION }, 200, { "Cache-Control": "no-store" }),
);
app.post("/api/rooms", async (context) => {
  // Only the game's own pages count towards the creation budget.
  if (!sameOrigin(context.req.raw))
    return context.json({ error: "origin-rejected" }, 403);
  // Rooms have no limit shared by everyone: each internet connection has its own,
  // wide enough for a LAN party. Somebody who spams stops at the edge first, before
  // using up the flood guard of the location or reaching storage.
  const connection = connectionOf(context.req.raw.headers);
  const source = connection === null ? null : await connectionKey(connection);
  if (source !== null) {
    const own = await context.env.ROOM_CREATION_SOURCE_RATE_LIMIT.limit({
      key: source,
    });
    if (!own.success) return context.json(...RATE_LIMITED);
  }
  const location = await context.env.ROOM_CREATION_RATE_LIMIT.limit({
    key: "room-creation",
  });
  if (!location.success) return context.json(...RATE_LIMITED);
  const parsed = CreateRoomSchema.safeParse(await readJson(context.req.raw));
  if (!parsed.success) return context.json({ error: "invalid-room" }, 400);
  if (source !== null) {
    const admission =
      await context.env.MATCHMAKER.getByName(source).admitRoomCreation();
    if (!admission.success)
      return context.json({ error: "rate-limited" }, 429, {
        "Retry-After": String(admission.retryAfter),
        "Cache-Control": "no-store",
      });
  }
  const config = parsed.data.config ?? newRoomConfig("screen" in parsed.data);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = roomCode();
    const created = await context.env.GAME_ROOM.getByName(code).init(
      code,
      "name" in parsed.data ? parsed.data.name : null,
      config,
      "bots" in parsed.data ? parsed.data.bots : 0,
    );
    if (created)
      return context.json(created, 201, { "Cache-Control": "no-store" });
  }
  return context.json({ error: "room-creation-unavailable" }, 503);
});
app.post("/api/rooms/:roomCode/join", async (context) => {
  if (!sameOrigin(context.req.raw))
    return context.json({ error: "origin-rejected" }, 403);
  const code = RoomCodeSchema.safeParse(context.req.param("roomCode"));
  if (!code.success) return context.json({ error: "invalid-room" }, 400);
  if (!(await mayReachRoom(context.env, code.data)))
    return context.json(...RATE_LIMITED);
  const parsed = JoinRoomSchema.safeParse(await readJson(context.req.raw));
  if (!parsed.success) return context.json({ error: "invalid-room" }, 400);
  const result = await context.env.GAME_ROOM.getByName(code.data).join(
    parsed.data.name,
  );
  if ("error" in result)
    return context.json(result, result.error === "room-not-found" ? 404 : 409);
  return context.json(result, 200, { "Cache-Control": "no-store" });
});
/** A television shows a room its players are already in. */
app.post("/api/rooms/:roomCode/screen", async (context) => {
  if (!sameOrigin(context.req.raw))
    return context.json({ error: "origin-rejected" }, 403);
  const code = RoomCodeSchema.safeParse(context.req.param("roomCode"));
  if (!code.success) return context.json({ error: "invalid-room" }, 400);
  if (!(await mayReachRoom(context.env, code.data)))
    return context.json(...RATE_LIMITED);
  const parsed = ShowRoomSchema.safeParse(await readJson(context.req.raw));
  const result = await context.env.GAME_ROOM.getByName(code.data).addScreen(
    parsed.data?.token,
  );
  if ("error" in result)
    return context.json(result, result.error === "room-not-found" ? 404 : 409);
  return context.json(result, 200, { "Cache-Control": "no-store" });
});
/** Exchanges a code shown by a player's device for a capability of its own. */
app.post("/api/rooms/:roomCode/link", async (context) => {
  if (!sameOrigin(context.req.raw))
    return context.json({ error: "origin-rejected" }, 403);
  const code = RoomCodeSchema.safeParse(context.req.param("roomCode"));
  if (!code.success) return context.json({ error: "invalid-room" }, 400);
  if (!(await mayReachRoom(context.env, code.data)))
    return context.json(...RATE_LIMITED);
  const parsed = LinkDeviceSchema.safeParse(await readJson(context.req.raw));
  if (!parsed.success) return context.json({ error: "link-expired" }, 409);
  const result = await context.env.GAME_ROOM.getByName(code.data).linkDevice(
    parsed.data.key,
    parsed.data.waiting,
  );
  if ("error" in result)
    return context.json(result, result.error === "room-not-found" ? 404 : 409);
  return context.json(result, 200, { "Cache-Control": "no-store" });
});
app.post("/api/rooms/:roomCode/leave", async (context) => {
  if (!sameOrigin(context.req.raw))
    return context.json({ error: "origin-rejected" }, 403);
  const code = RoomCodeSchema.safeParse(context.req.param("roomCode"));
  if (!code.success) return context.json({ error: "invalid-room" }, 400);
  const token = context.req
    .header("Authorization")
    ?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  if (!token) return context.json({ error: "unauthorized" }, 401);
  const result = await context.env.GAME_ROOM.getByName(code.data).leave(token);
  // An unknown room and an unknown token get the same answer.
  return "error" in result
    ? context.json({ error: "unauthorized" }, 401, {
        "Cache-Control": "no-store",
      })
    : context.json(result, 200, { "Cache-Control": "no-store" });
});
app.get("/api/rooms/:roomCode", async (context) => {
  if (context.req.header("Upgrade"))
    return context.json({ error: "invalid-route" }, 400);
  const code = RoomCodeSchema.safeParse(context.req.param("roomCode"));
  if (!code.success) return context.json({ error: "invalid-room" }, 400);
  if (!(await mayReachRoom(context.env, code.data)))
    return context.json(...RATE_LIMITED);
  return context.env.GAME_ROOM.getByName(code.data).fetch(context.req.raw);
});
app.get("/ws/room/:roomCode", async (context) => {
  if (!sameOrigin(context.req.raw, true))
    return context.json({ error: "origin-rejected" }, 403);
  const code = RoomCodeSchema.safeParse(context.req.param("roomCode"));
  if (!code.success) return context.json({ error: "invalid-room" }, 400);
  if (context.req.header("Upgrade")?.toLowerCase() !== "websocket")
    return context.json({ error: "upgrade-required" }, 426);
  return context.env.GAME_ROOM.getByName(code.data).fetch(context.req.raw);
});
app.get("/api/rooms/:roomCode/health", (context) => {
  const code = RoomCodeSchema.safeParse(context.req.param("roomCode"));
  if (!code.success) return context.json({ error: "invalid-room" }, 400);
  // Health is service liveness, not a room lookup; probing names allocates no DO.
  return context.json({ kind: "game-room", status: "ok" });
});
app.get("/api/queues/:mode/health", (context) =>
  context.json({ kind: "matchmaker", status: "ok" }),
);
app.notFound(async (context) => {
  const path = new URL(context.req.url).pathname;
  if (
    (context.req.method === "GET" || context.req.method === "HEAD") &&
    context.req.header("Accept")?.includes("text/html") &&
    !/^\/(?:api|ws)(?:\/|$)/.test(path)
  ) {
    const url = new URL(context.req.url);
    url.pathname = "/";
    url.search = "";
    const shell = await context.env.ASSETS.fetch(new Request(url));
    return new Response(context.req.method === "HEAD" ? null : shell.body, {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  return context.json({ error: "Not found" }, 404);
});

export default {
  async fetch(request, env, executionContext) {
    return (
      httpsRedirect(request) ??
      addSecurityHeaders(
        request,
        withSeoHeaders(
          request,
          await app.fetch(request, env, executionContext),
        ),
      )
    );
  },
} satisfies ExportedHandler<Env>;
