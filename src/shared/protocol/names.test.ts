import { describe, expect, it } from "vitest";
import {
  ClientMessageSchema,
  CreateRoomSchema,
  JoinRoomSchema,
  NameSchema,
  nameToSend,
} from "./index.js";

const code = (...points: number[]) => String.fromCodePoint(...points);
const localPlayerMessages = (name: string) =>
  (["add-local", "replace-bot-local"] as const).map((type) => ({
    type: "lobby",
    id: "name",
    op: { type, seat: 1, name },
  }));

describe("Player names", () => {
  it.each([
    ["accents", "Zoé-Lün"],
    ["Chinese", "\u5c0f\u660e"],
    ["Arabic", "\u0644\u064a\u0644\u0649"],
    ["Hebrew", "\u05e0\u05d5\u05e2\u05d4"],
    ["Hindi", "\u092a\u094d\u0930\u093f\u092f\u093e"],
    ["Persian with its joiner", "\u0645\u06cc\u200c\u0646\u0627"],
    ["Sinhala with its joiner", "\u0dc1\u0dca\u200d\u0dbb\u0dd3"],
    ["a joined emoji", code(0x1f469, 0x200d, 0x1f680)],
    ["a heart emoji", code(0x2764, 0xfe0f)],
    ["a flag of tags", code(0x1f3f4, 0xe0067, 0xe0062, 0xe0073, 0xe007f)],
    ["digits", "42"],
  ])("keeps %s as typed", (_label, name) => {
    expect(NameSchema.parse(name)).toBe(name);
    expect(nameToSend(name)).toBe(name);
  });

  it.each([
    ["nothing", ""],
    ["spaces", "   "],
    ["a zero-width space", "\u200b"],
    ["a filler letter", "\u3164"],
    ["an empty braille cell", "\u2800"],
    ["a variation selector", "\ufe0f"],
    ["a grapheme joiner", "\u034f"],
    ["a vowel separator", "\u180b"],
    ["an invisible vowel", "\u17b4"],
    ["a supplementary selector", code(0xe0100)],
    ["a mark on its own", "\u0301"],
    ["a direction mark", "\u202e"],
    ["half a character", "\ud83d"],
    ["more than 24 characters", "x".repeat(25)],
  ])("refuses %s", (_label, name) => {
    expect(NameSchema.safeParse(name).success).toBe(false);
    expect(nameToSend(name)).toBe("");
  });

  it.each([
    ["direction characters", "\u202eAnna"],
    ["direction isolates", "\u2067An\u2069na"],
    ["line breaks", "An\nna"],
    ["control characters", "An\u0000na"],
    ["spaces around it", "  Anna "],
  ])("stores a name without its %s", (_label, name) => {
    expect(NameSchema.parse(name)).toBe("Anna");
  });

  it("holds everywhere a name can arrive", () => {
    for (const [name, stored] of [
      ["\u202eAnna", "Anna"],
      ["\u200b", null],
    ] as const) {
      const room = CreateRoomSchema.safeParse({ name }).data;
      const results = [
        room && "name" in room ? room.name : undefined,
        JoinRoomSchema.safeParse({ name }).data?.name,
        ...localPlayerMessages(name).map((message) => {
          const { data } = ClientMessageSchema.safeParse(message);
          return data?.type === "lobby" && "name" in data.op
            ? data.op.name
            : undefined;
        }),
      ];
      for (const result of results) expect(result ?? null).toBe(stored);
    }
  });
});
