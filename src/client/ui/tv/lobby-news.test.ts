import { describe, expect, it } from "vitest";
import type { LobbyState } from "../../../shared/protocol/index.js";
import { leadsFromTv, lobbyNews } from "./lobby-news.js";

type Seat = LobbyState["seats"][number];
const seat = (index: number, control: Seat["control"]): Seat => ({
  seat: index as Seat["seat"],
  name: control === null ? "Place libre" : `P${index}`,
  control,
  controller: null,
  online: control === "human",
  pawn: null,
});
const asking = (name: string, approved = false) => ({
  id: name,
  name,
  approved,
  online: true,
  wants: null,
});
const table = (
  controls: readonly Seat["control"][],
  waiting: LobbyState["waiting"] = [],
) => ({
  seats: controls.map((control, index) => seat(index, control)),
  waiting,
});

describe("what the table waits for", () => {
  it("asks for a first person, even beside bots", () => {
    expect(lobbyNews(table([null, null]))).toEqual({ type: "empty" });
    expect(lobbyNews(table(["bot", "bot"]))).toEqual({ type: "empty" });
  });

  it("counts who is missing, then says that the match can start", () => {
    expect(lobbyNews(table(["human", null]))).toEqual({
      type: "missing",
      count: 1,
    });
    expect(lobbyNews(table(["human", "bot"]))).toEqual({ type: "ready" });
  });

  it("names whoever stands at the door before anything else", () => {
    expect(
      lobbyNews(
        table(
          ["human", "human"],
          [asking("Léa", true), asking("Tom"), asking("Zoé")],
        ),
      ),
    ).toEqual({ type: "asks", id: "Tom", name: "Tom", others: 1 });
  });
});

describe("leading the room from the television", () => {
  it("is for a leader who has no other device", () => {
    expect(leadsFromTv({ hostSeat: 0 }, 0, [0])).toBe(true);
    expect(leadsFromTv({ hostSeat: 0 }, 0, [])).toBe(false);
    expect(leadsFromTv({ hostSeat: 1 }, 0, [0, 1])).toBe(false);
    expect(leadsFromTv({ hostSeat: 0 }, null, [])).toBe(false);
    expect(leadsFromTv(null, 0, [0])).toBe(false);
  });
});
