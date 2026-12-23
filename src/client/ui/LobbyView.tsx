import type { ReactNode } from "react";
import { ECONOMY } from "../../shared/board/index.js";
import type { RoomConfig } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import type { useRoom } from "../net/room.js";
import ActionButton from "./ActionButton.js";
import { money } from "./board-display.js";
import Icon from "./Icon.js";
import {
  LobbySeats,
  RoomLock,
  WaitingNotice,
  WaitingRoom,
} from "./RoomPeople.js";
import "./LobbyView.css";

/** The rules in one glance: a label, a value, and one way in to change them. */
function RulesSummary({
  config,
  leader,
  open,
  onOpen,
}: {
  config: RoomConfig;
  leader: boolean;
  open: boolean;
  onOpen: () => void;
}) {
  const wins = [
    t("Dernier en jeu", "Last one standing"),
    config.lineMonopoly && t("Un côté complet", "A full side"),
    config.tripleMonopoly && t("Trois monopoles", "Three complete countries"),
    config.resortMonopoly && t("Quatre plages", "Four beaches"),
    config.timeLimitMinutes !== null &&
      t("Fortune à la fin du temps", "Net worth when time is up"),
  ].filter((win) => win !== false);
  return (
    <section
      className="lobby-rules"
      aria-label={t("Règles de la partie", "Game rules")}
    >
      <button
        type="button"
        className="settings-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onOpen}
      >
        <span className="settings-trigger-title">
          {t("Règles de la partie", "Game rules")}
        </span>
        <span className="settings-trigger-hint">
          {leader ? t("Personnaliser", "Customize") : t("Consulter", "View")}
          <Icon name="chevron" size={16} />
        </span>
      </button>
      <dl>
        <div>
          <dt>{t("Capital de départ", "Starting cash")}</dt>
          <dd>{money(config.startingCash)}</dd>
        </div>
        <div>
          <dt>{t("Salaire au départ", "Salary per lap")}</dt>
          <dd>{money(config.startSalary)}</dd>
        </div>
        <div>
          <dt>{t("Festivals", "Festivals")}</dt>
          <dd>{config.festivalCount}</dd>
        </div>
        <div>
          <dt>{t("Durée", "Duration")}</dt>
          <dd>
            {config.timeLimitMinutes === null
              ? t("Illimitée", "Unlimited")
              : `${config.timeLimitMinutes} min`}
          </dd>
        </div>
        <div>
          <dt>{t("Temps par décision", "Time per decision")}</dt>
          <dd>{config.decisionSeconds} s</dd>
        </div>
      </dl>
      <h3>{t("Pour gagner", "Ways to win")}</h3>
      <ul>
        {wins.map((win) => (
          <li key={win}>{win}</li>
        ))}
      </ul>
    </section>
  );
}

/** The shape of the page while the server has not said who is in the room. */
function LobbyLoading() {
  return (
    <div className="lobby-columns lobby-loading" aria-busy="true">
      <div className="lobby-people">
        <h1>{t("Joueurs", "Players")}</h1>
        <div aria-hidden="true">
          {Array.from({ length: ECONOMY.maximumPlayers }, (_, seat) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: four identical shapes that never move.
            <span key={seat} className="lobby-loading-seat" />
          ))}
        </div>
      </div>
    </div>
  );
}

/** People on the left, the rules beside them, the start always in reach. */
export default function LobbyView({
  room,
  roomCode,
  config,
  settingsDirty,
  settingsOpen,
  streamer,
  copied,
  onCopy,
  onSettings,
  board,
}: {
  room: ReturnType<typeof useRoom>;
  /** Null while the streamer mode hides it. */
  roomCode: string | null;
  config: RoomConfig;
  settingsDirty: boolean;
  settingsOpen: boolean;
  streamer: boolean;
  copied: boolean;
  onCopy: () => void;
  onSettings: () => void;
  board: ReactNode;
}) {
  const { lobby } = room;
  const you = room.you?.seat ?? null;
  const leader = you !== null && you === lobby?.hostSeat;
  // The room answers one command at a time and drops a second one, so every
  // control that sends one waits for the answer to the last.
  const offline = room.leaving || room.connection !== "online";
  const starting = room.pendingOp === "start";
  const leaderName = lobby?.seats.find(
    (entry) => entry.seat === lobby.hostSeat,
  )?.name;
  const seated =
    lobby?.seats.filter((seat) => seat.control !== null).length ?? 0;
  return (
    <section className="room-lobby">
      <div className="room-lobby-main">
        <div className="room-code-block">
          <div>
            <span>{t("Code de la salle", "Room code")}</span>
            <strong data-hidden={streamer || undefined}>
              {roomCode ?? t("Code masqué", "Code hidden")}
            </strong>
          </div>
          <p>
            {t(
              "Un ami qui entre ce code prend la place d’un bot.",
              "A friend who enters this code takes a bot’s seat.",
            )}
          </p>
          <button
            type="button"
            className="button secondary"
            data-copied={copied || undefined}
            onClick={onCopy}
          >
            <Icon name={copied ? "check" : "copy"} />
            {copied
              ? t("Lien copié", "Link copied")
              : t("Copier l’invitation", "Copy invite")}
          </button>
        </div>
        {lobby ? (
          <div className="lobby-columns">
            <div className="lobby-people">
              <h1>{t("Joueurs", "Players")}</h1>
              <WaitingRoom
                lobby={lobby}
                leader={leader}
                disabled={offline}
                pending={room.pending}
                onAdmit={room.admit}
                onDeny={room.deny}
                onReplaceBot={room.replaceBot}
              />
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
                onTransferHost={room.transferHost}
              />
              {leader && (
                <RoomLock
                  locked={lobby?.locked ?? false}
                  pending={room.pending}
                  disabled={offline}
                  onChange={room.lock}
                />
              )}
            </div>
            <RulesSummary
              config={config}
              leader={leader}
              open={settingsOpen}
              onOpen={onSettings}
            />
          </div>
        ) : (
          <LobbyLoading />
        )}
        {lobby && (
          <div className="lobby-start">
            {leader && (
              <>
                <p className="lobby-count" role="status">
                  {seated < ECONOMY.minimumPlayers
                    ? t(
                        "Il faut au moins 2 joueurs : ajoutez un bot ou invitez un ami.",
                        "At least 2 players are needed: add a bot or invite a friend.",
                      )
                    : seated < ECONOMY.maximumPlayers
                      ? t(
                          `Partie à ${seated} joueurs. Les places libres resteront vides.`,
                          `${seated}-player game. Open seats will stay empty.`,
                        )
                      : t("Partie à 4 joueurs.", "4-player game.")}
                </p>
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
                    // Rules on their way count as waiting, not as unsaved.
                    (settingsDirty && !room.pending) ||
                    seated < ECONOMY.minimumPlayers
                  }
                  waiting={room.pending}
                  onClick={() => room.start(false)}
                >
                  {starting ? (
                    <span className="spinner" />
                  ) : (
                    <Icon name="dice" size={22} />
                  )}
                  {starting
                    ? t("Le plateau se prépare…", "Preparing board…")
                    : t("Démarrer la partie", "Start game")}
                </ActionButton>
              </>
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
          </div>
        )}
      </div>
      <div className="room-preview water">{board}</div>
    </section>
  );
}
