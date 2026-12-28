import { describe, expect, it } from "vitest";
import { createGame, DEFAULT_GAME_CONFIG } from "../../shared/engine/index.js";
import { RoomConfigSchema } from "../../shared/protocol/index.js";
import type { RoomDiagnostics } from "../../shared/protocol/room-diagnostics.js";
import { parseServerMessage } from "./server-message.js";

const welcome = {
  type: "welcome",
  protocolVersion: 1,
  you: { seat: 0 },
  seq: 0,
  snapshot: null,
  randomness: null,
  lobby: {
    roomCode: "ABCD35",
    hostSeat: 0,
    status: "lobby",
    config: RoomConfigSchema.parse({}),
    seats: [0, 1, 2, 3].map((seat) => ({
      seat,
      name: `Player ${seat + 1}`,
      control: seat === 0 ? "human" : null,
      online: seat === 0,
    })),
  },
};
const diagnostics: RoomDiagnostics = {
  worker: {
    worker: "polytour",
    hostname: "preview.example",
    runtime: "cloudflare",
    cloudflare: {
      colo: "IAD",
      location: "Ashburn, VA, USA",
      region: "North America",
    },
  },
  room: {
    className: "GameRoom",
    storage: "sqlite",
    location: null,
    jurisdiction: null,
  },
  peers: [
    {
      seat: 0,
      colo: "IAD",
      location: "Ashburn, VA, USA",
      region: "North America",
    },
  ],
};

describe("room debug server envelopes", () => {
  it.each(["spread", "random"] as const)(
    "retains the frozen festival distribution %s in the lobby and snapshot",
    (festivalDistribution) => {
      const snapshot = createGame(
        { ...DEFAULT_GAME_CONFIG, festivalDistribution },
        [
          { playerId: "ada", name: "Ada", control: "human" },
          { playerId: "bea", name: "Bea", control: "human" },
        ],
        7,
        { now: 0 },
      ).state;
      expect(
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot,
            lobby: { ...welcome.lobby, festivalDistribution },
          }),
        ),
      ).toMatchObject({
        lobby: { festivalDistribution },
        snapshot: { config: { festivalDistribution } },
      });
      expect(() =>
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: {
              ...snapshot,
              config: { ...snapshot.config, festivalDistribution: "invalid" },
            },
          }),
        ),
      ).toThrow();
    },
  );
  it("accepts older welcomes without a festival distribution and rejects invalid markers", () => {
    expect(parseServerMessage(JSON.stringify(welcome))).not.toHaveProperty(
      "lobby.festivalDistribution",
    );
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, festivalDistribution: "invalid" },
        }),
      ),
    ).toThrow();
  });

  it("validates individual bot levels in lobby updates and match snapshots", () => {
    const snapshot = createGame(
      DEFAULT_GAME_CONFIG,
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "bot" },
      ],
      7,
      { now: 0 },
    ).state;
    for (const difficulty of ["easy", "medium", "hard"]) {
      const changedLobby = {
        ...welcome.lobby,
        seats: welcome.lobby.seats.map((player, index) =>
          index === 1
            ? { ...player, control: "bot", botDifficulty: difficulty }
            : player,
        ),
      };
      expect(
        parseServerMessage(
          JSON.stringify({ type: "lobby", lobby: changedLobby }),
        ),
      ).toMatchObject({
        lobby: {
          seats: [
            { seat: 0 },
            { seat: 1, botDifficulty: difficulty },
            { seat: 2 },
            { seat: 3 },
          ],
        },
      });
      expect(
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: {
              ...snapshot,
              players: snapshot.players.map((player) =>
                player.control === "bot"
                  ? { ...player, botDifficulty: difficulty }
                  : player,
              ),
            },
          }),
        ),
      ).toMatchObject({
        snapshot: {
          players: [{ seat: 0 }, { seat: 1, botDifficulty: difficulty }],
        },
      });
    }
    for (const difficulty of ["expert", null, 3]) {
      expect(() =>
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            lobby: {
              ...welcome.lobby,
              seats: welcome.lobby.seats.map((player, index) =>
                index === 1 ? { ...player, botDifficulty: difficulty } : player,
              ),
            },
          }),
        ),
      ).toThrow();
      expect(() =>
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: {
              ...snapshot,
              players: snapshot.players.map((player) => ({
                ...player,
                botDifficulty: difficulty,
              })),
            },
          }),
        ),
      ).toThrow();
    }
    expect(
      parseServerMessage(JSON.stringify({ ...welcome, snapshot })),
    ).toMatchObject({ snapshot });
  });

  it("validates frozen bot difficulty while preserving unmarked saved matches", () => {
    const snapshot = createGame(
      DEFAULT_GAME_CONFIG,
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "bot" },
      ],
      7,
      { now: 0 },
    ).state;
    const { botDifficulty: _difficulty, ...oldConfig } = snapshot.config;
    expect(
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          snapshot: { ...snapshot, config: oldConfig },
        }),
      ),
    ).not.toHaveProperty("snapshot.config.botDifficulty");
    for (const botDifficulty of ["easy", "medium", "hard"])
      expect(
        parseServerMessage(
          JSON.stringify({
            ...welcome,
            snapshot: { ...snapshot, config: { ...oldConfig, botDifficulty } },
          }),
        ),
      ).toMatchObject({ snapshot: { config: { botDifficulty } } });
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          snapshot: {
            ...snapshot,
            config: { ...oldConfig, botDifficulty: "expert" },
          },
        }),
      ),
    ).toThrow();
  });

  it("accepts Escape in snapshots and preserves the optional frozen deck marker", () => {
    const snapshot = createGame(
      DEFAULT_GAME_CONFIG,
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "human" },
      ],
      7,
      { now: 0 },
    ).state;
    const withCard = {
      ...snapshot,
      players: snapshot.players.map((player) => ({
        ...player,
        heldCards: ["Escape"],
      })),
    };
    expect(
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          snapshot: withCard,
          lobby: { ...welcome.lobby, escapeCard: true },
        }),
      ),
    ).toMatchObject({
      snapshot: {
        players: [{ heldCards: ["Escape"] }, { heldCards: ["Escape"] }],
      },
      lobby: { escapeCard: true },
    });
    expect(parseServerMessage(JSON.stringify(welcome))).not.toHaveProperty(
      "lobby.escapeCard",
    );
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, escapeCard: "yes" },
        }),
      ),
    ).toThrow();
  });
  it("carries the Start roll, Power Cut, Shield, debt and Hotel rules of a room", () => {
    const rules = {
      startExtraRoll: true,
      powerCutLaps: 1,
      debtLimitedToAssets: true,
      shieldRule: "laps",
      unusableCardPay: true,
    };
    const created = createGame(
      { ...DEFAULT_GAME_CONFIG, hotelsAllowed: false },
      [
        { playerId: "ada", name: "Ada", control: "human" },
        { playerId: "bea", name: "Bea", control: "human" },
      ],
      7,
      { now: 0 },
    ).state;
    const pending = {
      kind: "roll",
      seat: created.activeSeat,
      deadline: 30_000,
      again: "start",
    };
    const message = {
      ...welcome,
      lobby: { ...welcome.lobby, ...rules },
      snapshot: { ...created, pending },
    };
    expect(parseServerMessage(JSON.stringify(message))).toMatchObject({
      lobby: rules,
      snapshot: { config: { ...rules, hotelsAllowed: false }, pending },
    });
    for (const wrong of [
      { startExtraRoll: "yes" },
      { powerCutLaps: 2 },
      { debtLimitedToAssets: 1 },
      { shieldRule: "forever" },
      { unusableCardPay: 100_000 },
    ])
      expect(() =>
        parseServerMessage(
          JSON.stringify({
            ...message,
            lobby: { ...message.lobby, ...wrong },
          }),
        ),
      ).toThrow();
  });
  it("validates pause and resume events before they reach the reducer", () => {
    const events = [
      {
        type: "PauseChanged",
        pause: { kind: "paused", requestedBy: 0, startedAt: 10 },
        pauseCooldownUntil: 300_000,
      },
      { type: "GameResumed", seat: 0, pending: null, matchDeadline: 400_000 },
    ];
    const envelope = { type: "events", fromSeq: 1, toSeq: 2, events };
    expect(parseServerMessage(JSON.stringify(envelope))).toMatchObject({
      events,
    });
    for (const event of [
      {
        ...events[0],
        pause: { kind: "paused", requestedBy: 9, startedAt: 10 },
      },
      { ...events[0], pauseCooldownUntil: "later" },
      { ...events[1], pending: { kind: "roll", seat: 0 } },
      { ...events[1], matchDeadline: "later" },
    ])
      expect(() =>
        parseServerMessage(JSON.stringify({ ...envelope, events: [event] })),
      ).toThrow();
  });
  it("accepts the reworked deck's die roll, Power Cut, shields and gifts", () => {
    const events = [
      { type: "CardDrawn", seat: 1, card: "Tailwind", kept: false, roll: 4 },
      { type: "PowerCut", seat: 1, tile: 13, untilLap: 3 },
      { type: "ShieldRaised", seat: 0, tile: 1 },
      { type: "ShieldRaised", seat: 0, tile: 1, untilLap: 3 },
      { type: "ShieldBroken", seat: 1, tile: 1 },
      { type: "PropertyGiven", seat: 0, to: 2, tile: 3 },
    ];
    expect(
      parseServerMessage(
        JSON.stringify({ type: "events", fromSeq: 1, toSeq: 2, events }),
      ),
    ).toMatchObject({ events });
    expect(parseServerMessage(JSON.stringify(welcome))).toMatchObject({
      lobby: { chanceRule: "reworked" },
    });
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "events",
          fromSeq: 1,
          toSeq: 1,
          events: [{ ...events[1], tile: 40 }],
        }),
      ),
    ).toThrow();
  });
  it("accepts the news of a choice and the power of a throw", () => {
    const read = (event: object) =>
      parseServerMessage(
        JSON.stringify({
          type: "events",
          fromSeq: 1,
          toSeq: 1,
          events: [event],
        }),
      );
    const aimed = { type: "CardAimed", seat: 1, card: "Gift", tile: 3 };
    const sale = {
      type: "SaleConfirmed",
      seat: 1,
      creditor: null,
      tiles: [3, 6],
      amount: 300_000,
    };
    const roll = {
      type: "DiceRolled",
      seat: 1,
      dice: [2, 5],
      isDouble: false,
      purpose: "move",
    };
    for (const event of [aimed, sale, roll, { ...roll, power: 100 }])
      expect(read(event)).toMatchObject({ events: [event] });
    for (const event of [
      { ...aimed, tile: 32 },
      { ...sale, tiles: [] },
      { ...sale, tiles: [40] },
      { ...sale, creditor: 9 },
      { ...sale, amount: -1 },
      { ...roll, power: 0 },
      { ...roll, power: 101 },
    ])
      expect(() => read(event)).toThrow();
  });
  it.each([false, true])(
    "retains the frozen resort festival marker %s",
    (resortFestivals) => {
      const message = parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, resortFestivals },
        }),
      );
      expect(message).toMatchObject({
        type: "welcome",
        lobby: { resortFestivals },
      });
    },
  );
  it("keeps the marker absent for older servers and rejects invalid values", () => {
    const message = parseServerMessage(JSON.stringify(welcome));
    expect(
      message.type === "welcome" && message.lobby.resortFestivals,
    ).toBeUndefined();
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          lobby: { ...welcome.lobby, resortFestivals: "yes" },
        }),
      ),
    ).toThrow();
    expect(RoomConfigSchema.safeParse({ resortFestivals: true }).success).toBe(
      false,
    );
  });
  it("retains the advertised capability without changing an older welcome", () => {
    const older = parseServerMessage(JSON.stringify(welcome));
    expect(older.type).toBe("welcome");
    expect(older).not.toHaveProperty("roomDebugVersion");
    expect(
      parseServerMessage(JSON.stringify({ ...welcome, roomDebugVersion: 1 })),
    ).toMatchObject({ type: "welcome", roomDebugVersion: 1 });
  });

  it("knows a room that keeps a television and phones in step", () => {
    const older = parseServerMessage(JSON.stringify(welcome));
    expect(older).not.toHaveProperty("stepVersion");
    expect(
      parseServerMessage(
        JSON.stringify({
          ...welcome,
          stepVersion: 1,
          lobby: { ...welcome.lobby, inStep: true },
        }),
      ),
    ).toMatchObject({ stepVersion: 1, lobby: { inStep: true } });
    for (const type of ["shown", "skip"]) {
      expect(parseServerMessage(JSON.stringify({ type, seq: 4 }))).toEqual({
        type,
        seq: 4,
      });
      for (const seq of [0, 1.5, "4"])
        expect(() =>
          parseServerMessage(JSON.stringify({ type, seq })),
        ).toThrow();
    }
  });

  it("validates room metadata independently of game events", () => {
    expect(
      parseServerMessage(
        JSON.stringify({ type: "room-diagnostics", value: diagnostics }),
      ),
    ).toEqual({ type: "room-diagnostics", value: diagnostics });
  });

  it("accepts a future debug capability without rejecting the game welcome", () => {
    expect(
      parseServerMessage(JSON.stringify({ ...welcome, roomDebugVersion: 2 })),
    ).toMatchObject({ type: "welcome", roomDebugVersion: 2 });
  });

  it("rejects storage data and credentials in diagnostics", () => {
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: { ...diagnostics, token: "test-token-not-real" },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: { ...diagnostics, room: { ...diagnostics.room, rows: [] } },
        }),
      ),
    ).toThrow();
  });

  it("rejects invented physical DO locations and oversized peer lists", () => {
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: {
            ...diagnostics,
            room: { ...diagnostics.room, location: "IAD" },
          },
        }),
      ),
    ).toThrow();
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "room-diagnostics",
          value: { ...diagnostics, peers: Array(9).fill(diagnostics.peers[0]) },
        }),
      ),
    ).toThrow();
  });
});

function lobby() {
  return {
    roomCode: "RULE23",
    hostSeat: 0,
    status: "lobby",
    config: RoomConfigSchema.parse({}),
    seats: [0, 1, 2, 3].map((seat) => ({
      seat,
      name: "Fixture",
      control: null,
      online: false,
    })),
  };
}
describe("frozen lobby rules at the client boundary", () => {
  it("retains old board, economy and hotel markers for a recovered lobby", () => {
    const markers = {
      sellBackPercent: 50,
      boardRule: "legacy",
      economyRule: "prototype",
      hotelPurchaseRule: "legacy-lap",
    };
    const message = parseServerMessage(
      JSON.stringify({ type: "lobby", lobby: { ...lobby(), ...markers } }),
    );
    expect(message.type).toBe("lobby");
    if (message.type !== "lobby") throw new Error("Expected lobby");
    expect(message.lobby).toMatchObject(markers);
  });
  it("retains the combined new-room markers", () => {
    const markers = {
      sellBackPercent: 100,
      boardRule: "country",
      economyRule: "reference",
      hotelPurchaseRule: "staged-hotels",
    };
    const message = parseServerMessage(
      JSON.stringify({ type: "lobby", lobby: { ...lobby(), ...markers } }),
    );
    if (message.type !== "lobby") throw new Error("Expected lobby");
    expect(message.lobby).toMatchObject(markers);
  });
  it("refuses an unknown board marker before displaying misleading tile semantics", () => {
    expect(() =>
      parseServerMessage(
        JSON.stringify({
          type: "lobby",
          lobby: { ...lobby(), boardRule: "unknown-board" },
        }),
      ),
    ).toThrow();
  });
});
describe("room people at the client boundary", () => {
  it("reads leaders, waiting members and local players", () => {
    const people = {
      ...lobby(),
      hostSeat: 2,
      locked: true,
      streamer: true,
      waiting: [
        { id: "0123456789abcdef", name: "Bo", approved: false, online: true },
      ],
      seats: [0, 1, 2, 3].map((seat) => ({
        seat,
        name: "Fixture",
        control: "human",
        online: true,
        controller: seat === 1 ? 0 : null,
      })),
    };
    const message = parseServerMessage(
      JSON.stringify({ type: "lobby", lobby: people }),
    );
    if (message.type !== "lobby") throw new Error("Expected lobby");
    expect(message.lobby).toMatchObject({
      hostSeat: 2,
      locked: true,
      streamer: true,
      waiting: people.waiting,
    });
    expect(message.lobby.seats.map((seat) => seat.controller)).toEqual([
      null,
      0,
      null,
      null,
    ]);
  });
  it("welcomes someone who waits without a seat", () => {
    const message = parseServerMessage(
      JSON.stringify({
        type: "welcome",
        protocolVersion: 4,
        you: { seat: null, member: "0123456789abcdef" },
        seq: 0,
        snapshot: null,
        lobby: lobby(),
        randomness: null,
      }),
    );
    if (message.type !== "welcome") throw new Error("Expected welcome");
    expect(message.you).toEqual({ seat: null, member: "0123456789abcdef" });
    // Fields a lobby fixture leaves out read as an open room without guests.
    expect(message.lobby).toMatchObject({ locked: false, waiting: [] });
    expect(message.lobby.seats[0].controller).toBeNull();
  });
});

describe("screens and devices at the client boundary", () => {
  const read = (message: unknown) =>
    parseServerMessage(JSON.stringify(message));
  const id = "0123456789abcdef";
  const lobby = (seat: Record<string, unknown>, more = {}) => ({
    type: "lobby",
    lobby: {
      ...welcome.lobby,
      ...more,
      seats: welcome.lobby.seats.map((entry) =>
        entry.seat === 0 ? { ...entry, ...seat } : entry,
      ),
    },
  });

  it("knows a television and an added device from their welcome", () => {
    expect(
      read({ ...welcome, you: { seat: null, member: null, screen: id } }),
    ).toMatchObject({ you: { seat: null, member: null, screen: id } });
    const phone = read({
      ...welcome,
      you: { seat: 2, member: null, linked: true },
    });
    expect(phone).toMatchObject({ you: { seat: 2, linked: true } });
    expect(phone).not.toHaveProperty("you.screen");
    expect(read(welcome)).not.toHaveProperty("you.linked");
    expect(() =>
      read({ ...welcome, you: { seat: 2, linked: false } }),
    ).toThrow();
  });

  it("reads who shows the table, and who still has to answer from there", () => {
    const shown = lobby(
      { devices: 3, tvOnly: true },
      { tv: true, screens: [{ id, online: false }] },
    );
    expect(read(shown)).toMatchObject({
      lobby: {
        tv: true,
        screens: [{ id, online: false }],
        seats: { 0: { devices: 3, tvOnly: true } },
      },
    });
    // An older room says nothing of all this.
    const plain = read(lobby({}));
    for (const key of ["tv", "screens", "seats[0].devices", "seats[0].tvOnly"])
      expect(plain).not.toHaveProperty(`lobby.${key}`);
    for (const wrong of [
      lobby({ devices: 1 }),
      lobby({ tvOnly: false }),
      lobby({}, { tv: false }),
      lobby({}, { screens: [{ id }] }),
    ])
      expect(() => read(wrong)).toThrow();
  });

  it("takes a code to add a device only when it is a whole one", () => {
    const link = {
      type: "link",
      id: "ask",
      seat: 1,
      key: "0f".repeat(16),
      expiresAt: 1_800_000_000_000,
    };
    expect(read(link)).toEqual(link);
    for (const wrong of [
      { key: "0123" },
      { key: `${link.key}0` },
      { seat: null },
      { expiresAt: undefined },
    ])
      expect(() => read({ ...link, ...wrong })).toThrow();
  });
});
