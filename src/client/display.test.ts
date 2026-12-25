import { afterEach, describe, expect, it, vi } from "vitest";
import { LinkKeySchema } from "../shared/protocol/index.js";
import {
  besideTvUrl,
  type Display,
  invitationUrl,
  isPhone,
  linkUrl,
  readArrival,
  readDisplay,
  saveDisplay,
} from "./display.js";

const origin = "https://example.test";
const key = "0f".repeat(16);
const arrive = (address: string) => readArrival(new URL(address, origin));

afterEach(() => vi.unstubAllGlobals());

describe("The display of a tab", () => {
  function storage(values: Record<string, string> = {}) {
    const saved = new Map(Object.entries(values));
    vi.stubGlobal("sessionStorage", {
      getItem: (name: string) => saved.get(name) ?? null,
      setItem: (name: string, value: string) => saved.set(name, value),
      removeItem: (name: string) => saved.delete(name),
    });
    return saved;
  }

  it("comes back after a reload, and is the board without a choice", () => {
    const saved = storage();
    expect(readDisplay()).toBe("board");
    for (const display of ["controller", "tv", "board"] satisfies Display[]) {
      saveDisplay(display);
      expect(readDisplay()).toBe(display);
    }
    expect(saved.size).toBe(0);
  });

  it("is the board for a value it does not know, or without storage", () => {
    storage({ "polytour.display": "hologram" });
    expect(readDisplay()).toBe("board");
    const refused = () => {
      throw new Error("Storage is blocked");
    };
    vi.stubGlobal("sessionStorage", {
      getItem: refused,
      setItem: refused,
      removeItem: refused,
    });
    expect(readDisplay()).toBe("board");
    expect(() => saveDisplay("tv")).not.toThrow();
    expect(() => saveDisplay("board")).not.toThrow();
  });
});

describe("What an address asks for", () => {
  it("reads back every address the game shows", () => {
    expect(arrive(invitationUrl(origin, "ABC234"))).toEqual({
      room: "ABC234",
      besideTv: false,
      link: null,
      tv: false,
    });
    expect(arrive(besideTvUrl(origin, "ABC234"))).toEqual({
      room: "ABC234",
      besideTv: true,
      link: null,
      tv: false,
    });
    expect(arrive(linkUrl(origin, "ABC234", key))).toEqual({
      room: "ABC234",
      besideTv: false,
      link: key,
      tv: false,
    });
    expect(arrive("/tv")).toEqual({
      room: null,
      besideTv: false,
      link: null,
      tv: true,
    });
    expect(arrive("/")).toEqual({
      room: null,
      besideTv: false,
      link: null,
      tv: false,
    });
  });

  it("keeps the code that adds a device out of what a browser sends", () => {
    const { pathname, search } = new URL(linkUrl(origin, "ABC234", key));
    expect(pathname + search).not.toContain(key);
  });

  it("tidies a typed room code, and leaves a wrong one to be refused", () => {
    expect(arrive("/?room=%20abc234%20").room).toBe("ABC234");
    expect(arrive("/?room=").room).toBe("");
    expect(arrive("/?room=nope").room).toBe("NOPE");
  });

  it("takes only a whole code that the room could have made", () => {
    expect(LinkKeySchema.safeParse(key).success).toBe(true);
    for (const hash of [
      "",
      "#link=",
      `#link=${key.slice(1)}`,
      `#link=${key}0`,
      `#link=${key.toUpperCase()}`,
      `#x&link=${key}`,
      `#LINK=${key}`,
    ])
      expect(arrive(`/?room=ABC234${hash}`).link).toBeNull();
  });
});

describe("A phone", () => {
  it.each([
    ["a phone", true, 390, 844, true],
    ["a phone on its side", true, 932, 430, true],
    ["a tablet", true, 820, 1180, false],
    ["a small window of a computer", false, 500, 500, false],
    ["a computer", false, 1920, 1080, false],
    ["a touch screen", true, 1920, 1080, false],
  ])("is not mistaken: %s", (_name, coarse, width, height, phone) => {
    vi.stubGlobal("window", {
      matchMedia: (query: string) => ({
        matches: query === "(pointer: coarse)" && coarse,
      }),
      screen: { width, height },
    });
    expect(isPhone()).toBe(phone);
  });
});
