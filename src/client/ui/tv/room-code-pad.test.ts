import { describe, expect, it } from "vitest";
import { RoomCodeSchema } from "../../../shared/protocol/index.js";
import { CODE_ROWS, codeFrom, typeInCode } from "./room-code-pad.js";

describe("a room code typed on a television", () => {
  it("offers every character a code can have, and no other", () => {
    const keys = [...CODE_ROWS.join("")];
    expect(new Set(keys).size).toBe(keys.length);
    for (const key of keys)
      expect(RoomCodeSchema.safeParse(key.repeat(6)).success).toBe(true);
    const others = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].filter(
      (character) => !keys.includes(character),
    );
    for (const other of others)
      expect(RoomCodeSchema.safeParse(other.repeat(6)).success).toBe(false);
  });
  it("types, erases and stops at six characters", () => {
    expect(typeInCode("AB", "c")).toBe("ABC");
    expect(typeInCode("ABC", "Backspace")).toBe("AB");
    expect(typeInCode("", "Backspace")).toBe("");
    expect(typeInCode("ABCDEF", "G")).toBe("ABCDEF");
  });
  it("leaves out what no code contains", () => {
    expect(typeInCode("AB", "O")).toBe("AB");
    expect(typeInCode("AB", " ")).toBe("AB");
    expect(typeInCode("AB", "Enter")).toBe("AB");
  });
  it("reads a pasted code or address", () => {
    expect(codeFrom(" abc 234 ")).toBe("ABC234");
    expect(codeFrom("https://example.test/?room=ABC234&tv")).toBe("ABC234");
  });
});
