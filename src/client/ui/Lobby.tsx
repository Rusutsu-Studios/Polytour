import type { ReactNode } from "react";
import { ECONOMY } from "../../shared/board/index.js";
import type { RoomConfig } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import type { useRoom } from "../net/room.js";
import ActionButton from "./ActionButton.js";
import { money } from "./board-display.js";
import Icon from "./Icon.js";
import LobbySeats from "./LobbySeats.js";
import { RoomLock, WaitingNotice, WaitingRoom } from "./RoomPeople.js";
import "./Lobby.css";

/** The three settings people ask about before a game starts. */
function rulesSummary(config: RoomConfig) {
  const festivals = config.festivalCount;
  return [
    money(config.startingCash),
    t(
      `${festivals} festival${festivals > 1 ? "s" : ""}`,
      `${festivals} festival${festivals === 1 ? "" : "s"}`,
    ),
    config.timeLimitMinutes === null
      ? t("durée illimitée", "no time limit")
      : `${config.timeLimitMinutes} min`,
  ].join(" · ");
}

export default function Lobby({
  room,
  config,
  code,
  streamer,
  copied,
  onCopy,
  settingsDirty,
  rulesOpen,
  onRules,
  children,
}: {
  room: ReturnType<typeof useRoom>;
  config: RoomConfig;
  code: string;
  streamer: boolean;
  copied: boolean;
  onCopy: () => void;
  /** Rule changes the server has not confirmed yet. */
  settingsDirty: boolean;
  rulesOpen: boolean;
  onRules: () => void;
  /** The board preview. */
  children: ReactNode;
}) {
  const { lobby } = room;
  const you = room.you?.seat ?? null;
  const leader = you !== null && you === lobby?.hostSeat;
  // One command at a time: while one awaits its answer the room hook refuses
  // the next, so every room action is unavailable until then. The controls
  // keep their look for a normal short wait.
  const offline = room.leaving || room.connection !== "online";
  const starting = room.pendingOp === "start";
  const leaderName = lobby?.seats.find(
    (entry) => entry.seat === lobby.hostSeat,
  )?.name;
  const seated =
    lobby?.seats.filter((seat) => seat.control !== null).length ?? 0;
  const places = lobby?.seats.length ?? ECONOMY.maximumPlayers;
  return (
    <section className="room-lobby">
      <div className="room-lobby-main">
        <div className="lobby-head">
          <div>
            <h1>{t("Joueurs", "Players")}</h1>
            <p className="lobby-intro">
              {t(
                "Avec ce code, un ami prend une place libre, ou celle d’un bot si la salle est pleine. Une personne à côté de vous peut jouer sur ce PC.",
                "With this code, a friend takes an open seat, or a bot’s seat if the room is full. Someone next to you can play on this PC.",
              )}
            </p>
          </div>
          <div className="room-code-block" data-copied={copied || undefined}>
            <div>
              <span>{t("Code de la salle", "Room code")}</span>
              <strong data-hidden={streamer || undefined}>
                {streamer ? t("Code masqué", "Code hidden") : code}
              </strong>
            </div>
            <button type="button" className="ticket-stub" onClick={onCopy}>
              <Icon name={copied ? "check" : "copy"} size={28} />
              <span>
                {copied
                  ? t("Lien copié", "Link copied")
                  : t("Copier l’invitation", "Copy invite")}
              </span>
            </button>
          </div>
        </div>
        <LobbySeats
          lobby={lobby}
          you={you}
          leader={leader}
          disabled={offline}
          pending={room.pending}
          onAddBot={room.addBot}
          onRemoveBot={room.removeBot}
          onBotDifficulty={room.botDifficulty}
          onAddLocal={room.addLocal}
          onRemoveLocal={room.removeLocal}
          onRemovePlayer={room.removePlayer}
          onTransferHost={room.transferHost}
          onPawn={room.choosePawn}
        />
        <div className="lobby-launch">
          {leader && (
            <ActionButton
              type="button"
              className="button primary welcome-play"
              disabledReason={
                starting
                  ? undefined
                  : offline
                    ? t(
                        "Reconnectez-vous au serveur avant de démarrer.",
                        "Reconnect to the server before starting.",
                      )
                    : settingsDirty
                      ? t(
                          "Les réglages s’enregistrent à la fermeture de leur fenêtre.",
                          "Settings save when their window closes.",
                        )
                      : t(
                          "Ajoutez un bot ou invitez un ami : il faut au moins 2 joueurs.",
                          "Add a bot or invite a friend: at least 2 players are needed.",
                        )
              }
              disabled={
                offline ||
                starting ||
                settingsDirty ||
                seated < ECONOMY.minimumPlayers
              }
              waiting={room.pending && !starting}
              onClick={() => room.start(false)}
            >
              {starting ? (
                <span className="spinner" />
              ) : (
                <Icon name="dice" size={38} />
              )}
              {starting
                ? t("Le plateau se prépare…", "Preparing board…")
                : t("Démarrer la partie", "Start game")}
            </ActionButton>
          )}
          {!leader && you !== null && (
            <p className="waiting-host">
              <span className="spinner" />
              {t(
                `En attente du démarrage par ${leaderName ?? "le chef de salle"}.`,
                `Waiting for ${leaderName ?? "the room leader"} to start.`,
              )}
            </p>
          )}
          {you === null && room.you && (
            <WaitingNotice lobby={lobby} member={room.you.member} />
          )}
          <button
            type="button"
            className="settings-trigger toy-button"
            aria-haspopup="dialog"
            aria-expanded={rulesOpen}
            onClick={onRules}
          >
            <Icon name="sliders" size={32} />
            <span className="settings-trigger-title">
              {t("Règles de la partie", "Game rules")}
              <small>{rulesSummary(config)}</small>
            </span>
            <span className="toy-tag settings-trigger-hint">
              {leader
                ? t("Personnaliser", "Customize")
                : t("Consulter", "View")}
            </span>
          </button>
        </div>
        {leader && (
          <div className="lobby-extras">
            <RoomLock
              locked={lobby?.locked ?? false}
              pending={room.pending}
              disabled={offline}
              onChange={room.lock}
            />
            <p
              className="lobby-count"
              role="status"
              data-missing={seated < ECONOMY.minimumPlayers || undefined}
            >
              {seated < ECONOMY.minimumPlayers
                ? t(
                    "Il faut au moins 2 joueurs : ajoutez un bot ou invitez un ami.",
                    "At least 2 players are needed: add a bot or invite a friend.",
                  )
                : seated < places
                  ? t(
                      `Partie à ${seated} joueurs. Les places libres resteront vides.`,
                      `${seated}-player game. Open seats will stay empty.`,
                    )
                  : t(`Partie à ${seated} joueurs.`, `${seated}-player game.`)}
            </p>
          </div>
        )}
      </div>
      <div className="lobby-side">
        <WaitingRoom
          lobby={lobby}
          leader={leader}
          disabled={offline}
          pending={room.pending}
          onAdmit={room.admit}
          onDeny={room.deny}
          onReplaceBot={room.replaceBot}
          onDeclineClaim={room.declineClaim}
        />
      </div>
      <div className="room-preview">{children}</div>
    </section>
  );
}
