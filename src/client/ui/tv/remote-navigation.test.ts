import { describe, expect, it } from "vitest";
import {
  type Box,
  type Direction,
  directionOf,
  nextInDirection,
} from "./remote-navigation.js";

const box = (left: number, top: number, width = 100, height = 50): Box => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});
/** Four columns of three keys, 10 pixels apart. */
const KEYS = Array.from({ length: 12 }, (_, index) =>
  box((index % 4) * 110, Math.floor(index / 4) * 60),
);
const from = (index: number, direction: Direction) => {
  const others = KEYS.filter((_, key) => key !== index);
  const next = nextInDirection(KEYS[index], others, direction);
  return next < 0 ? null : KEYS.indexOf(others[next]);
};

describe("the arrows of a remote control", () => {
  it("knows its four keys", () => {
    expect(directionOf("ArrowLeft")).toBe("left");
    expect(directionOf("Enter")).toBeNull();
  });
  it("goes to the neighbour on a pad of keys", () => {
    expect(from(5, "left")).toBe(4);
    expect(from(5, "right")).toBe(6);
    expect(from(5, "up")).toBe(1);
    expect(from(5, "down")).toBe(9);
  });
  it("stops at the edges instead of coming back on the other side", () => {
    expect(from(4, "left")).toBeNull();
    expect(from(7, "right")).toBeNull();
    expect(from(1, "up")).toBeNull();
    expect(from(10, "down")).toBeNull();
  });
  it("prefers what is straight ahead to what is nearer but aside", () => {
    const ahead = box(0, 200);
    const aside = box(260, 80);
    expect(nextInDirection(box(0, 0), [aside, ahead], "down")).toBe(1);
  });
  it("still reaches something that is only aside", () => {
    expect(nextInDirection(box(0, 0), [box(400, 300)], "down")).toBe(0);
    expect(nextInDirection(box(0, 0), [box(400, 300)], "right")).toBe(0);
    expect(nextInDirection(box(0, 0), [box(400, 300)], "up")).toBe(-1);
  });
  it("moves from a tall card to the button beside it", () => {
    const card = box(0, 0, 400, 500);
    const buttons = [box(420, 20), box(420, 220), box(420, 430)];
    expect(nextInDirection(card, buttons, "right")).toBe(1);
  });
  it("tells neighbours that overlap a little, as tilted pieces do", () => {
    expect(nextInDirection(box(0, 0), [box(95, 4)], "right")).toBe(0);
    expect(nextInDirection(box(95, 4), [box(0, 0)], "left")).toBe(0);
    expect(nextInDirection(box(95, 4), [box(0, 0)], "down")).toBe(-1);
  });
});
