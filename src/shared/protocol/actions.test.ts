import { describe, expect, it } from "vitest";
import {
  ActionSchema,
  ClientMessageSchema,
  CreateRoomSchema,
  RoomConfigSchema,
} from "./index.js";

describe("Game duration settings", () => {
  it("defaults to 120 minutes and accepts exact durations or explicit unlimited duration", () => {
    expect(RoomConfigSchema.parse({}).timeLimitMinutes).toBe(120);
    for (const timeLimitMinutes of [15, 20, 45, 60, 73, 120, 200, 240, null]) {
      expect(
        RoomConfigSchema.parse({ timeLimitMinutes }).timeLimitMinutes,
      ).toBe(timeLimitMinutes);
    }
    for (const timeLimitMinutes of [0, -1, 14, 20.5, "infinite"]) {
      expect(RoomConfigSchema.safeParse({ timeLimitMinutes }).success).toBe(
        false,
      );
    }
  });
});

describe("Hotel settings", () => {
  it("allows Hotels by default and accepts turning them off", () => {
    expect(RoomConfigSchema.parse({}).hotelsAllowed).toBe(true);
    expect(RoomConfigSchema.parse({ hotelsAllowed: false }).hotelsAllowed).toBe(
      false,
    );
    expect(RoomConfigSchema.safeParse({ hotelsAllowed: "no" }).success).toBe(
      false,
    );
  });
  it("refuses frozen rule markers as room settings", () => {
    for (const marker of [
      { startExtraRoll: true },
      { powerCutLaps: 1 },
      { shieldRule: "laps" },
      { unusableCardPay: true },
    ])
      expect(RoomConfigSchema.safeParse(marker).success).toBe(false);
  });
});

describe("Grouped sale intents", () => {
  it("accepts two properties or more and nothing beside them", () => {
    const parse = (tiles: unknown, extra = {}) =>
      ActionSchema.safeParse({ type: "SellMany", tiles, ...extra }).success;
    expect(ActionSchema.parse({ type: "SellMany", tiles: [11, 1] })).toEqual({
      type: "SellMany",
      tiles: [11, 1],
    });
    expect(parse(Array.from({ length: 32 }, (_, tile) => tile))).toBe(true);
    for (const tiles of [
      [],
      [1],
      [1, 32],
      [1, -1],
      [1, 2.5],
      [1, "2"],
      Array.from({ length: 33 }, (_, tile) => tile % 32),
      undefined,
    ])
      expect(parse(tiles)).toBe(false);
    expect(parse([1, 2], { amount: 1_000_000 })).toBe(false);
    expect(parse([1, 2], { tile: 1 })).toBe(false);
  });
});

describe("Escape card intents", () => {
  it("accepts an island escape intent without trusting client card or fee data", () => {
    expect(ActionSchema.parse({ type: "UseEscapeCard" })).toEqual({
      type: "UseEscapeCard",
    });
    expect(
      ActionSchema.safeParse({ type: "UseEscapeCard", fee: 0 }).success,
    ).toBe(false);
    expect(
      ActionSchema.safeParse({ type: "UseRentCard", card: "Escape" }).success,
    ).toBe(false);
    expect(RoomConfigSchema.safeParse({ escapeCard: true }).success).toBe(
      false,
    );
  });
});

it("drops a rule that no longer exists and still refuses an unknown one", () => {
  expect(RoomConfigSchema.parse({ botCanBuild: false })).toEqual(
    RoomConfigSchema.parse({}),
  );
  expect(RoomConfigSchema.safeParse({ botsCheat: true }).success).toBe(false);
});

describe("Screens and devices", () => {
  it("opens a room for a player or for a television, never for both", () => {
    expect(CreateRoomSchema.parse({ name: "Alex" })).toEqual({
      name: "Alex",
      bots: 0,
    });
    expect(CreateRoomSchema.parse({ screen: true })).toEqual({ screen: true });
    for (const body of [
      { screen: true, name: "Alex" },
      { screen: true, bots: 1 },
      { screen: false },
      { screen: true, config: { startExtraRoll: true } },
    ])
      expect(CreateRoomSchema.safeParse(body).success).toBe(false);
  });

  it("accepts the operations about them and nothing beside", () => {
    const accepts = (message: unknown) =>
      ClientMessageSchema.safeParse(message).success;
    const op = (value: unknown) => ({ type: "lobby", id: "one", op: value });
    const screen = "0123456789abcdef";
    for (const message of [
      { type: "display", tv: true },
      { type: "display", tv: false },
      op({ type: "link-device", seat: 7 }),
      op({ type: "unlink-devices" }),
      op({ type: "remove-screen", screen }),
    ])
      expect(accepts(message)).toBe(true);
    for (const message of [
      { type: "display" },
      { type: "display", tv: 1 },
      { type: "display", tv: true, seat: 0 },
      op({ type: "link-device" }),
      op({ type: "link-device", seat: 8 }),
      op({ type: "unlink-devices", seat: 0 }),
      op({ type: "remove-screen", screen: "tv" }),
    ])
      expect(accepts(message)).toBe(false);
  });
});
