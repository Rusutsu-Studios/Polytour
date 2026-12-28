import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomConfigSchema } from "../../shared/protocol/index.js";

// The room's hook brings the Director, which listens to the page.
vi.stubGlobal(
  "document",
  Object.assign(new EventTarget(), {
    hidden: false,
    documentElement: { dataset: {} },
    querySelector: () => null,
    querySelectorAll: () => [],
  }),
);
const {
  enterAsScreen,
  enterByLink,
  enterRoom,
  forgetCredentials,
  keepCredentials,
  readCredentials,
} = await import("./room.js");

const { forgetPass, rememberPass, savedPass } = await import(
  "./saved-passes.js"
);

const config = RoomConfigSchema.parse({});
const key = "0f".repeat(16);

function storage() {
  const saved = new Map<string, string>();
  return {
    saved,
    getItem: (name: string) => saved.get(name) ?? null,
    setItem: (name: string, value: string) => saved.set(name, value),
    removeItem: (name: string) => saved.delete(name),
  };
}
/** Answers the next request, and tells what was asked. */
function server(answer: Response | Error) {
  const request = vi.fn(async (_path: string, _options: RequestInit) => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  vi.stubGlobal("fetch", request);
  return () => {
    const [path, options] = request.mock.calls[0];
    return { path, body: JSON.parse(String(options.body)) as unknown };
  };
}

/** Held in the hand, or on a table with a mouse. */
const device = (finger: boolean) =>
  vi.stubGlobal("window", { matchMedia: () => ({ matches: finger }) });

beforeEach(() => {
  device(false);
  vi.stubGlobal("sessionStorage", storage());
  vi.stubGlobal("localStorage", storage());
});
afterEach(() => vi.unstubAllGlobals());

describe("Entering a room", () => {
  it("takes a place, and keeps it for this tab", async () => {
    const seat = { roomCode: "ABC234", seat: 0, token: "test-not-real" };
    let asked = server(Response.json(seat, { status: 201 }));
    await expect(enterRoom("Alex", config)).resolves.toEqual(seat);
    expect(asked()).toEqual({
      path: "/api/rooms",
      body: { name: "Alex", config },
    });
    expect(readCredentials()).toEqual(seat);

    asked = server(Response.json({ ...seat, seat: null }));
    await enterRoom("Bo", undefined, "ABC234");
    expect(asked()).toEqual({
      path: "/api/rooms/ABC234/join",
      body: { name: "Bo" },
    });
  });

  it("shows a room on a television, without a place", async () => {
    const screen = {
      roomCode: "ABC234",
      seat: null,
      token: "test-tv-not-real",
      screen: true,
    };
    let asked = server(Response.json(screen, { status: 201 }));
    await expect(enterAsScreen(config)).resolves.toEqual(screen);
    expect(asked()).toEqual({
      path: "/api/rooms",
      body: { screen: true, config },
    });
    asked = server(Response.json(screen));
    await enterAsScreen(config, "ABC234");
    expect(asked()).toEqual({
      path: "/api/rooms/ABC234/screen",
      body: { token: screen.token },
    });
    expect(readCredentials()).toEqual(screen);
  });

  it("shows the room again on a television back from a power cut", async () => {
    const token = "test-tv-not-real";
    const screen = { roomCode: "ABC234", seat: null, token, screen: true };
    rememberPass("screen", { roomCode: "ABC234", token });
    let asked = server(Response.json(screen));
    await expect(enterAsScreen(config, "ABC234")).resolves.toEqual(screen);
    expect(asked()).toEqual({
      path: "/api/rooms/ABC234/screen",
      body: { token },
    });
    expect(readCredentials()?.token).toBe(token);
    // Only in the room it showed, and only while that room keeps it.
    asked = server(Response.json({ ...screen, roomCode: "XYZ789" }));
    await enterAsScreen(config, "XYZ789");
    expect(asked().body).toEqual({});
    server(Response.json({ error: "room-not-found" }, { status: 404 }));
    await expect(enterAsScreen(config, "ABC234")).rejects.toThrow("n’existe");
    forgetPass(token);
    expect(savedPass("screen", "ABC234")).toBeUndefined();
  });

  it("gives up its place in line for its own seat, on a phone only", async () => {
    const linked = { roomCode: "ABC234", seat: 3, token: "t", linked: true };
    const waiting = "test-waiting-not-real";
    rememberPass("waiting", { roomCode: "ABC234", token: waiting });
    let asked = server(Response.json(linked));
    await enterByLink("ABC234", key);
    // On a computer, somebody else may wait in another tab.
    expect(asked().body).toEqual({ key });
    device(true);
    asked = server(Response.json(linked));
    await enterByLink("ABC234", key);
    expect(asked().body).toEqual({ key, waiting });
    asked = server(Response.json({ ...linked, roomCode: "XYZ789" }));
    await enterByLink("XYZ789", key);
    expect(asked().body).toEqual({ key });
    localStorage.setItem("polytour-waiting-v1", "{");
    expect(savedPass("waiting", "ABC234")).toBeUndefined();
  });

  it("adds this device to a place with a code, sent in the body only", async () => {
    const linked = {
      roomCode: "ABC234",
      seat: 3,
      token: "test-phone-not-real",
      linked: true,
    };
    const asked = server(Response.json(linked));
    await expect(enterByLink("ABC234", key)).resolves.toEqual(linked);
    expect(asked()).toEqual({ path: "/api/rooms/ABC234/link", body: { key } });
    expect(readCredentials()).toEqual(linked);
  });

  it("keeps the place it had when another one is refused", async () => {
    const seat = { roomCode: "ABC234", seat: 0 as const, token: "test-old" };
    keepCredentials(seat);
    server(Response.json({ error: "link-expired" }, { status: 409 }));
    await expect(enterByLink("ABC234", key)).rejects.toThrow("Ce code QR");
    server(new TypeError("Failed to fetch"));
    await expect(enterByLink("ABC234", key)).rejects.toThrow(
      "Impossible de joindre le serveur de jeu",
    );
    expect(readCredentials()).toEqual(seat);
  });

  it("forgets the place of this tab", async () => {
    const seat = { roomCode: "ABC234", seat: 0, token: "test-not-real" };
    server(Response.json(seat));
    await enterRoom("Alex", config);
    forgetCredentials();
    expect(readCredentials()).toBeNull();
    sessionStorage.setItem("polytour-room-v1", "{");
    expect(readCredentials()).toBeNull();
    expect(() => forgetCredentials()).not.toThrow();
  });
});
