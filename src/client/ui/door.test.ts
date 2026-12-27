import { expect, test } from "vitest";
import type { LobbyState } from "../../shared/protocol/index.js";
import { setLocale } from "../i18n.js";
import { atTheDoor, closesDoor } from "./door.js";

type Door = Parameters<typeof closesDoor>[0];
const seat = (index: number, control: "human" | "bot" | null) =>
  ({ seat: index, name: `P${index}`, control }) as LobbyState["seats"][number];
const room = (door: Partial<Door> = {}): Door => ({
  locked: false,
  hostSeat: 0,
  seats: [seat(0, "human"), seat(1, "human")],
  screens: [],
  ...door,
});

test("counts the people and the televisions that still have to be let in", () => {
  setLocale("fr");
  expect(atTheDoor(null)).toEqual([]);
  expect(
    atTheDoor({
      waiting: [
        { id: "in", name: "Alba", approved: true },
        { id: "out", name: "Nino", approved: false },
      ] as LobbyState["waiting"],
      screens: [
        { id: "salon", online: true },
        { id: "bureau", online: true, asks: true },
      ],
    }),
  ).toEqual([
    { id: "out", name: "Nino" },
    { id: "bureau", name: "Une télé" },
  ]);
});

test("a filmed leader always closes the door, another player never does", () => {
  for (const fresh of [true, false]) {
    expect(closesDoor(room(), { seat: 0 }, fresh)).toBe(true);
    expect(closesDoor(room(), { seat: 1 }, fresh)).toBe(false);
    const hidden = room({ locked: true, streamer: true });
    expect(closesDoor(hidden, { seat: 0 }, fresh)).toBe(false);
  }
});

test("a filmed leader still has the code to hide in a room already closed", () => {
  const closed = room({ locked: true });
  expect(closesDoor(closed, { seat: 0 }, false)).toBe(true);
  expect(closesDoor(closed, { seat: 1 }, true)).toBe(false);
  expect(closesDoor(closed, { seat: null, screen: "salon" }, true)).toBe(false);
});

test("a filmed television closes the door once and leaves it to the leader", () => {
  const screen = { seat: null, screen: "salon" };
  expect(closesDoor(room(), screen, true)).toBe(true);
  expect(closesDoor(room(), screen, false)).toBe(false);
  // Nobody leads yet: the first person comes in anyway, and leads a closed room.
  const empty = room({ seats: [seat(0, null), seat(1, null)] });
  expect(closesDoor(empty, screen, false)).toBe(true);
});

test("somebody who waits outside closes nothing", () => {
  expect(closesDoor(room(), { seat: null }, true)).toBe(false);
});
