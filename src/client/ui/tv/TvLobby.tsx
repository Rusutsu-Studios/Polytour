import type { ReactNode } from "react";
import type { Seat } from "../../../shared/engine/index.js";
import type {
  LobbySeat,
  LobbyState,
  RoomConfig,
} from "../../../shared/protocol/index.js";
import { en, translate as t } from "../../i18n.js";
import type { useRoom } from "../../net/room.js";
import ActionButton from "../ActionButton.js";
import { playerStyle } from "../board-display.js";
import { botDifficultyName } from "../bot-display.js";
import Icon from "../Icon.js";
import PlayerAvatar from "../PlayerAvatar.js";
import { tvSeats } from "../RoomPeople.js";
import JoinTicket from "./JoinTicket.js";
import { leadsFromTv, lobbyNews } from "./lobby-news.js";
import "./TvLobby.css";

/** A long word takes smaller letters rather than a cut in its middle. */
const longWord = (name: string) =>
  name.split(/\s+/).some((word) => word.length > 9);

/** Where this player will answer, in as few words as a television allows. */
function seatNote(
  entry: LobbySeat,
  lobby: LobbyState,
  here: readonly Seat[],
): string {
  if (entry.control === "bot")
    return botDifficultyName(entry.botDifficulty ?? lobby.config.botDifficulty);
  if (!entry.online) return t("Connexion…", "Joining…");
  if (here.includes(entry.seat)) return t("Joue ici", "Plays here");
  if (entry.controller !== null) {
    const host = lobby.seats.find((other) => other.seat === entry.controller);
    return t(`Avec ${host?.name ?? "-"}`, en`With ${host?.name ?? "-"}`);
  }
  return t("À table", "At the table");
}

/** The lobby on a television: who sits down, and how to join with a phone. */
export default function TvLobby({
  room,
  code,
  streamer,
  children,
}: {
  room: ReturnType<typeof useRoom>;
  config: RoomConfig;
  code: string;
  streamer: boolean;
  /** The board preview. */
  children: ReactNode;
}) {
  const { lobby } = room;
  const own = room.you?.seat ?? null;
  const here = tvSeats(lobby, own);
  const leads = leadsFromTv(lobby, own, here);
  const leaderName =
    lobby?.seats.find(
      (entry) => entry.seat === lobby.hostSeat && entry.control === "human",
    )?.name ?? undefined;
  const online = room.connection === "online" && !room.leaving;
  const starting = room.pendingOp === "start";
  const news = lobby && lobbyNews(lobby);
  return (
    <section className="tv-page tv-lobby">
      <div className="tv-panel">
        <JoinTicket code={code} streamer={streamer} />
      </div>
      <div className="tv-world" aria-hidden="true" inert>
        {children}
      </div>
      <div className="tv-table">
        <div className="tv-table-head">
          <p className="tv-news" role="status">
            {!online ? (
              <>
                <span className="spinner" />
                {t("Connexion à la salle…", "Connecting to the room…")}
              </>
            ) : news?.type === "empty" ? (
              t(
                "La première personne assise mène la salle.",
                "The first person to sit down leads the room.",
              )
            ) : news?.type === "asks" ? (
              <>
                <Icon name="people" size={34} />
                {news.others > 1
                  ? t(
                      `${news.name} et ${news.others} autres demandent à entrer.`,
                      en`${news.name} and ${news.others} more ask to join.`,
                    )
                  : news.others === 1
                    ? t(
                        `${news.name} et 1 autre demandent à entrer.`,
                        en`${news.name} and 1 more ask to join.`,
                      )
                    : t(
                        `${news.name} demande à entrer.`,
                        en`${news.name} asks to join.`,
                      )}
              </>
            ) : news?.type === "missing" ? (
              t(
                "Il manque encore un joueur, ou un bot.",
                "One more player is needed, or a bot.",
              )
            ) : leads ? null : (
              <>
                <Icon name="crown" size={34} />
                {t(
                  `${leaderName ?? t("Le chef de salle", "The room leader")} lance la partie depuis son appareil.`,
                  en`${leaderName ?? t("Le chef de salle", "The room leader")} starts the game from their own device.`,
                )}
              </>
            )}
          </p>
          {leads && news?.type === "asks" ? (
            // Nobody else can: the leader has no phone or computer of their own.
            <span className="tv-door-answers">
              {(
                [
                  ["primary", t("Accepter", "Accept"), room.admit],
                  ["secondary", t("Refuser", "Decline"), room.deny],
                ] as const
              ).map(([look, label, answer]) => (
                <ActionButton
                  key={look}
                  type="button"
                  className={`button ${look}`}
                  data-tv-first={look === "primary" || undefined}
                  aria-label={`${label} ${news.name}`}
                  disabled={!online}
                  waiting={room.pending}
                  onClick={() => answer(news.id)}
                >
                  {label}
                </ActionButton>
              ))}
            </span>
          ) : leads ? (
            <ActionButton
              type="button"
              className="button primary tv-start"
              data-tv-first
              disabled={!online || starting || news?.type !== "ready"}
              waiting={room.pending && !starting}
              disabledReason={
                starting
                  ? undefined
                  : t(
                      "Il faut au moins 2 joueurs.",
                      "At least 2 players are needed.",
                    )
              }
              onClick={() => room.start(false)}
            >
              {starting ? (
                <span className="spinner" />
              ) : (
                <Icon name="dice" size={34} />
              )}
              {starting
                ? t("Le plateau se prépare…", "Preparing board…")
                : t("Démarrer", "Start")}
            </ActionButton>
          ) : null}
        </div>
        <ul className="tv-seats">
          {lobby?.seats.map((entry) =>
            entry.control === null ? (
              <li key={entry.seat} className="tv-seat" data-empty="true">
                {t("Place libre", "Open seat")}
              </li>
            ) : (
              <li
                key={entry.seat}
                className="tv-seat"
                style={playerStyle(entry.seat)}
              >
                <PlayerAvatar
                  seat={entry.seat}
                  mood={
                    entry.control === "human" && !entry.online ? "away" : "calm"
                  }
                />
                <span>
                  <strong data-long={longWord(entry.name) || undefined}>
                    {entry.name}
                  </strong>
                  <small>
                    {entry.control === "bot" && (
                      <>
                        <Icon name="bot" size={19} />
                        <span className="sr-only">Bot</span>
                      </>
                    )}
                    {seatNote(entry, lobby, here)}
                  </small>
                </span>
                {entry.seat === lobby.hostSeat && entry.control === "human" && (
                  <span
                    className="tv-seat-crown"
                    role="img"
                    aria-label={t("Chef de salle", "Room leader")}
                  >
                    <Icon name="crown" size={24} />
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      </div>
    </section>
  );
}
