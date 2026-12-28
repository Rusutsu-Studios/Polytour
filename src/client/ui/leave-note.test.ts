import { describe, expect, it } from "vitest";
import type { PublicState } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { hasOtherDevice, leaveNote } from "./leave-note.js";

const player = (seat: number, control: "human" | "bot", bankrupt = false) =>
  ({ seat, control, bankrupt }) as PublicState["players"][number];

describe("what leaving a match says", () => {
  const two = [player(0, "human"), player(1, "human"), player(2, "bot")];
  it("tells a paused match from one that goes on", () => {
    expect(leaveNote(two, [0], false)).toContain("continuera sans vous");
    // Alone against bots, or with everybody on this screen, or the last one in.
    const paused = "attendra en pause pendant 7 jours";
    expect(leaveNote([two[0], two[2]], [0], false)).toContain(paused);
    expect(leaveNote(two, [0, 1], false)).toContain(paused);
    expect(leaveNote([two[0], player(1, "human", true)], [0], false)).toContain(
      paused,
    );
  });
  it("says that the place is kept by another device, and for whoever watches", () => {
    expect(leaveNote(two, [0], true)).toContain("votre autre appareil");
    expect(leaveNote(two, [], false)).toContain("pour les autres joueurs");
  });
  it("counts the devices that are connected", () => {
    const lobby = (devices?: number) =>
      ({ seats: [{ seat: 0, devices }] }) as unknown as LobbyState;
    expect(hasOtherDevice(lobby(2), 0)).toBe(true);
    expect(hasOtherDevice(lobby(), 0)).toBe(false);
    expect(hasOtherDevice(lobby(2), 1)).toBe(false);
    expect(hasOtherDevice(null, 0)).toBe(false);
  });
});
