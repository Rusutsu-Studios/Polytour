import { expect, type Page, type WebSocketRoute } from "@playwright/test";
import { PAWNS, SEATS } from "../src/shared/board/index.js";
import {
  type Action,
  createGame,
  DEFAULT_GAME_CONFIG,
  type GameEvent,
  type PublicState,
  type SeatInfo,
  toPublic,
} from "../src/shared/engine/index.js";
import {
  type LobbyState,
  PROTOCOL_VERSION,
  RoomConfigSchema,
  type ServerMessage,
} from "../src/shared/protocol/index.js";

export const EIGHT = [
  "Camille",
  "Atlas",
  "Noa",
  "Bo",
  "Luna",
  "Milo",
  "Cleo",
  "Hugo",
];

/** The room behind a match in progress, as every client receives it. */
export function lobbyOf(
  players: readonly Pick<SeatInfo, "name" | "control">[],
  status: LobbyState["status"],
): LobbyState {
  return {
    roomCode: "ABCD35",
    hostSeat: 0,
    locked: false,
    waiting: [],
    status,
    config: RoomConfigSchema.parse({ decisionSeconds: 60 }),
    boardRule: DEFAULT_GAME_CONFIG.boardRule,
    economyRule: DEFAULT_GAME_CONFIG.economyRule,
    hotelPurchaseRule: DEFAULT_GAME_CONFIG.hotelPurchaseRule,
    sellBackPercent: DEFAULT_GAME_CONFIG.sellBackPercent,
    worldTourRule: DEFAULT_GAME_CONFIG.worldTourRule,
    fourResortRent: DEFAULT_GAME_CONFIG.fourResortRent,
    buildAfterBuyout: DEFAULT_GAME_CONFIG.buildAfterBuyout,
    chanceRule: DEFAULT_GAME_CONFIG.chanceRule,
    // A room has four places or eight; those nobody took stay empty.
    seats: SEATS.slice(0, players.length > 4 ? 8 : 4).map((seat) => {
      const player = players[seat];
      return {
        seat,
        name: player?.name ?? "",
        control: player?.control ?? null,
        controller: null,
        online: player !== undefined,
        pawn: player ? PAWNS[seat] : null,
      };
    }),
  };
}

/** A match of eight made by the engine, seen by seat 0 without a server. */
export async function tableOfEight(
  page: Page,
  setup: (state: PublicState) => PublicState,
) {
  const base = toPublic(
    createGame(
      { ...DEFAULT_GAME_CONFIG, decisionSeconds: 60 },
      EIGHT.map(
        (name, seat): SeatInfo => ({
          playerId: `big-table-${seat}`,
          name,
          control: seat % 2 ? "bot" : "human",
        }),
      ),
      35,
      { now: Date.now() },
    ).state,
  );
  const snapshot = setup({
    ...base,
    activeSeat: 0,
    pending: { kind: "roll", seat: 0, deadline: Date.now() + 60_000 },
  });
  let socket: WebSocketRoute | undefined;
  let seq = 0;
  const sent: { type: string; tile?: number | null; action?: Action }[] = [];
  await page.route("**/api/rooms", (route) =>
    route.fulfill({
      status: 201,
      json: { roomCode: "ABCD35", seat: 0, token: "ui-test-token-not-real" },
    }),
  );
  await page.routeWebSocket("**/ws/room/**", (ws) => {
    socket = ws;
    ws.onMessage((raw) => {
      if (!String(raw).startsWith("{")) return;
      const message = JSON.parse(String(raw)) as { type: string };
      sent.push(message);
      if (message.type !== "sync") return;
      ws.send(
        JSON.stringify({
          type: "welcome",
          protocolVersion: PROTOCOL_VERSION,
          you: { seat: 0, member: null },
          seq,
          snapshot,
          randomness: null,
          lobby: lobbyOf(snapshot.players, "playing"),
        } satisfies ServerMessage),
      );
    });
  });
  await page.goto("/");
  await page.getByLabel("Votre nom de joueur").fill(EIGHT[0]);
  await page.getByRole("button", { name: "Jouer", exact: true }).click();
  await expect(page.locator(".player-card")).toHaveCount(
    snapshot.players.length,
  );
  return {
    sent,
    message(message: ServerMessage) {
      socket?.send(JSON.stringify(message));
    },
    events(events: GameEvent[]) {
      const fromSeq = seq + 1;
      seq += events.length;
      socket?.send(
        JSON.stringify({ type: "events", fromSeq, toSeq: seq, events }),
      );
    },
  };
}
