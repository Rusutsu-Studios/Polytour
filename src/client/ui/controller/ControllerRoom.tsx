import { useState } from "react";
import type { PublicState, Seat } from "../../../shared/engine/index.js";
import { useLocale } from "../../i18n.js";
import type { useRoom } from "../../net/room.js";
import { Question } from "../AbsentPlayers.js";
import ActionButton from "../ActionButton.js";
import { ReplacePlayers, replaceablePlayers } from "../BotTakeover.js";
import Icon, { type IconName } from "../Icon.js";
import { hasOtherDevice, leaveNote } from "../leave-note.js";
import RoomCode from "../RoomCode.js";
import {
  deviceSeats,
  ReturnToLobby,
  RoomLeaderPicker,
  RoomLock,
  WaitingRoom,
} from "../RoomPeople.js";
import { useSeatPawns } from "../seat-pawns.js";

/**
 * Everything around the match: the screens, the people, the rules and the way
 * out. A leader without a computer has here all they have on the board.
 */
export default function ControllerRoom({
  state,
  room,
  code,
  streamer,
  copied,
  onCopy,
  onGive,
  onRules,
  onSettings,
  onHelp,
  onLeave,
}: {
  state: PublicState;
  room: ReturnType<typeof useRoom>;
  code: string;
  streamer: boolean;
  copied: boolean;
  onCopy: () => void;
  /** Gives a place to somebody who waits, or to a friend beside this phone. */
  onGive: (member: string | null, name: string, seat: Seat) => void;
  onRules: () => void;
  onSettings: () => void;
  onHelp: () => void;
  onLeave: () => void;
}) {
  const { t } = useLocale();
  const pawns = useSeatPawns();
  const [leaving, setLeaving] = useState(false);
  const { lobby } = room;
  const own = room.you?.seat ?? null;
  const leader = own !== null && own === lobby?.hostSeat;
  const offline = room.connection !== "online";
  // Another device keeps the place: leaving here only puts this phone away.
  const spare = hasOtherDevice(lobby, own);
  const people = leader ? replaceablePlayers(state, lobby) : [];
  const line = (icon: IconName, label: string, onClick: () => void) => (
    <li>
      <button type="button" className="ctl-row" onClick={onClick}>
        <Icon name={icon} size={24} />
        <span>{label}</span>
        <span className="ctl-chevron" aria-hidden="true">
          <Icon name="arrow" size={18} />
        </span>
      </button>
    </li>
  );
  return (
    <>
      <section className="ctl-card" aria-labelledby="ctl-room-title">
        <header className="ctl-card-head">
          <h2 id="ctl-room-title">{t("Votre salle", "Your room")}</h2>
        </header>
        <div className="ctl-code">
          <span>
            <small>{t("Code de la salle", "Room code")}</small>
            <RoomCode code={code} streamer={streamer} />
          </span>
          <button type="button" className="text-button" onClick={onCopy}>
            <Icon name={copied ? "check" : "copy"} size={18} />
            {copied ? t("Lien copié", "Link copied") : t("Inviter", "Invite")}
          </button>
        </div>
        {leader && (
          <RoomLock
            locked={lobby?.locked ?? false}
            streamer={streamer}
            pending={room.pending}
            disabled={offline}
            onChange={room.lock}
          />
        )}
        <WaitingRoom
          lobby={lobby}
          places={people}
          leader={leader}
          disabled={offline}
          pending={room.pending}
          onAdmit={room.admit}
          onDeny={room.deny}
          onReplaceBot={(member, seat) =>
            onGive(
              member,
              lobby?.waiting.find((entry) => entry.id === member)?.name ?? "",
              seat,
            )
          }
          onDeclineClaim={room.declineClaim}
        />
        {leader && (
          <ReplacePlayers
            state={state}
            lobby={lobby}
            pawns={pawns}
            disabled={offline}
            pending={room.pending}
            onLocal={(seat, name) => onGive(null, name, seat)}
          />
        )}
        {lobby && (
          <RoomLeaderPicker
            lobby={lobby}
            leader={leader}
            disabled={room.leaving || offline}
            pending={room.pending}
            onTransferHost={room.transferHost}
          />
        )}
        {leader && (
          <ReturnToLobby
            finished={state.status === "finished"}
            disabled={offline}
            pending={room.pending}
            onConfirm={room.returnToLobby}
          />
        )}
      </section>
      <section
        className="ctl-card"
        aria-label={t("Règles et réglages", "Rules and settings")}
      >
        <ul className="ctl-rows">
          {line("sliders", t("Règles de la partie", "Game rules"), onRules)}
          {line("book", t("Manuel", "Manual"), onHelp)}
          {line("settings", t("Réglages", "Settings"), onSettings)}
          {line(
            "exit",
            spare
              ? t("Déconnecter ce téléphone", "Disconnect this phone")
              : t("Quitter la partie", "Leave the game"),
            () => setLeaving(true),
          )}
        </ul>
      </section>
      {leaving && (
        <Question
          title={
            spare
              ? t("Déconnecter ce téléphone ?", "Disconnect this phone?")
              : t("Quitter la partie ?", "Leave the game?")
          }
          onCancel={() => setLeaving(false)}
        >
          <p className="ctl-question-text">
            {leaveNote(state.players, deviceSeats(lobby, own), spare)}
          </p>
          <div className="seat-question-actions">
            <ActionButton
              type="button"
              className="button primary"
              data-safe
              onClick={() => setLeaving(false)}
            >
              {t("Rester", "Stay")}
            </ActionButton>
            <ActionButton
              type="button"
              className="button secondary"
              waiting={room.leaving}
              onClick={() => {
                setLeaving(false);
                onLeave();
              }}
            >
              {spare ? t("Déconnecter", "Disconnect") : t("Quitter", "Leave")}
            </ActionButton>
          </div>
        </Question>
      )}
    </>
  );
}
