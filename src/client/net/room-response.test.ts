import { afterEach, describe, expect, it, vi } from "vitest";
import {
  parseRoomResponse,
  RoomRequestError,
  roomIsGone,
  roomStatus,
} from "./room-response.js";

describe("asking whether a room still exists", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (reply: () => Promise<Response>) => {
    const request = vi.fn(reply);
    vi.stubGlobal("fetch", request);
    return request;
  };

  it("believes the room server that the room is gone", async () => {
    const request = answer(async () =>
      Response.json({ error: "room-not-found" }, { status: 404 }),
    );
    await expect(roomIsGone("ABCD23")).resolves.toBe(true);
    expect(request).toHaveBeenCalledWith(
      "/api/rooms/ABCD23",
      expect.objectContaining({ cache: "no-store" }),
    );
  });

  it.each([
    ["a room that exists", () => Response.json({ status: "playing" })],
    [
      "a limit",
      () => Response.json({ error: "rate-limited" }, { status: 429 }),
    ],
    ["another 404", () => new Response("Not found", { status: 404 })],
    ["a failing server", () => new Response("Error", { status: 503 })],
  ])("keeps trying after %s", async (_name, reply) => {
    answer(async () => reply());
    await expect(roomIsGone("ABCD23")).resolves.toBe(false);
  });

  it("keeps trying without a network", async () => {
    answer(() => Promise.reject(new TypeError("Failed to fetch")));
    await expect(roomIsGone("ABCD23")).resolves.toBe(false);
  });

  it.each([
    ["playing", () => Response.json({ status: "playing", locked: false })],
    ["gone", () => Response.json({ error: "room-not-found" }, { status: 404 })],
    [null, () => Response.json({ status: "something-new" })],
    [null, () => new Response("<!doctype html>")],
    [null, () => Response.json({ error: "rate-limited" }, { status: 429 })],
  ])("reads what the room is doing: %s", async (status, reply) => {
    answer(async () => reply());
    await expect(roomStatus("ABCD23")).resolves.toBe(status);
  });
});

describe("room HTTP response boundary", () => {
  it.each([
    [500, "Internal Server Error", "text/plain"],
    [503, "<!doctype html><h1>Service unavailable</h1>", "text/html"],
    [429, "Too many requests", "text/plain"],
  ])(
    "reports HTTP %i failures without exposing JSON or HTML errors",
    async (status, body, contentType) => {
      const response = new Response(body, {
        status,
        headers: { "Content-Type": contentType },
      });
      await expect(parseRoomResponse(response)).rejects.toMatchObject({
        name: "RoomRequestError",
        status,
        message: expect.stringContaining(`HTTP ${status}`),
      });
    },
  );

  it("accepts a place in the waiting room instead of a seat", async () => {
    await expect(
      parseRoomResponse(
        Response.json({
          roomCode: "ABCD23",
          seat: null,
          token: "test-capability-not-real",
        }),
      ),
    ).resolves.toEqual({
      roomCode: "ABCD23",
      seat: null,
      token: "test-capability-not-real",
    });
  });

  it("tells a television and an added device from an ordinary place", async () => {
    const token = "test-capability-not-real";
    for (const credentials of [
      { roomCode: "ABCD23", seat: null, token, screen: true },
      { roomCode: "ABCD23", seat: 7, token, linked: true },
    ])
      await expect(
        parseRoomResponse(Response.json(credentials)),
      ).resolves.toEqual(credentials);
    for (const wrong of [{ screen: false }, { linked: "yes" }])
      await expect(
        parseRoomResponse(
          Response.json({ roomCode: "ABCD23", seat: 0, token, ...wrong }),
        ),
      ).rejects.toThrow("réponse de salle incompatible");
  });

  it.each([
    ["too-many-screens", "Cette salle s’affiche déjà sur quatre écrans."],
    ["too-many-devices", "Cette place a déjà quatre appareils."],
    ["link-expired", "Ce code QR a déjà servi ou n’est plus valable."],
  ])("explains %s and what to do", async (error, message) => {
    await expect(
      parseRoomResponse(Response.json({ error }, { status: 409 })),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining(message),
    });
  });

  it("keeps a recognized structured room error actionable", async () => {
    await expect(
      parseRoomResponse(Response.json({ error: "room-full" }, { status: 409 })),
    ).rejects.toThrow("Cette salle est complète. Créez une nouvelle partie.");
  });

  it("preserves a valid server explanation for a structured failure", async () => {
    await expect(
      parseRoomResponse(
        Response.json(
          {
            error: "room-unavailable",
            message: "Cette salle est en maintenance.",
          },
          { status: 503 },
        ),
      ),
    ).rejects.toThrow("Cette salle est en maintenance.");
  });

  it("distinguishes a confirmed daily write quota from a general outage", async () => {
    await expect(
      parseRoomResponse(
        Response.json({ error: "room-storage-limit" }, { status: 503 }),
      ),
    ).rejects.toThrow("quota quotidien d’écriture des salles Cloudflare");
    await expect(
      parseRoomResponse(
        Response.json({ error: "room-service-unavailable" }, { status: 503 }),
      ),
    ).rejects.toThrow("serveur de jeu est temporairement indisponible");
  });

  it("accepts only valid seat credentials on success", async () => {
    const credentials = {
      roomCode: "ABCD23",
      seat: 0,
      token: "test-capability-not-real",
    };
    await expect(
      parseRoomResponse(Response.json(credentials, { status: 201 })),
    ).resolves.toEqual(credentials);
  });

  it.each([
    "Internal Server Error",
    JSON.stringify({ roomCode: "ABCD23", seat: 1.5, token: "test-not-real" }),
    JSON.stringify({ roomCode: "ABCD23", seat: 0, token: "" }),
    JSON.stringify({ error: "room-not-found" }),
  ])(
    "rejects malformed successful responses before credentials can be stored",
    async (body) => {
      await expect(
        parseRoomResponse(new Response(body)),
      ).rejects.toBeInstanceOf(RoomRequestError);
      await expect(parseRoomResponse(new Response(body))).rejects.toThrow(
        "réponse de salle incompatible",
      );
    },
  );
});
