import { type ComponentProps, useState } from "react";
import { ECONOMY, type PawnId } from "../../../shared/board/index.js";
import { en, useLocale } from "../../i18n.js";
import ActionButton from "../ActionButton.js";
import { pawnName, playerStyle } from "../board-display.js";
import Icon from "../Icon.js";
import type Lobby from "../Lobby.js";
import LobbySeats from "../LobbySeats.js";
import PawnPicker from "../PawnPicker.js";
import PlayerAvatar from "../PlayerAvatar.js";
import RoomCode from "../RoomCode.js";
import { RoomLock, WaitingNotice, WaitingRoom } from "../RoomPeople.js";
import { useSeatPawns } from "../seat-pawns.js";
import "./ControllerLobby.css";

/**
 * The lobby on a phone held in front of a television: first who one is, then
 * the table. The player who leads the room starts the match from here.
 */
export default function ControllerLobby({
  room,
  rules,
  code,
  streamer,
  copied,
  onCopy,
  settingsDirty,
  rulesOpen,
  onRules,
}: Omit<ComponentProps<typeof Lobby>, "children" | "config" | "display"> & {
  /** The rules in one line. */
  rules: string;
}) {
  const { t } = useLocale();
  const pawns = useSeatPawns();
  const [choosing, setChoosing] = useState(false);
  const { lobby } = room;
  const you = room.you?.seat ?? null;
  const leader = you !== null && you === lobby?.hostSeat;
  const offline = room.leaving || room.connection !== "online";
  const starting = room.pendingOp === "start";
  const seats = lobby?.seats ?? [];
  const seated = seats.filter((seat) => seat.control !== null).length;
  const own = seats.find((seat) => seat.seat === you);
  const leaderName = seats.find((seat) => seat.seat === lobby?.hostSeat)?.name;
  const short = seated < ECONOMY.minimumPlayers;
  // Bots give their figurine up; other people keep theirs.
  const taken = new Map<PawnId, string>(
    seats.flatMap((seat) =>
      seat.seat !== you && seat.control === "human"
        ? [[pawns[seat.seat], seat.name] as const]
        : [],
    ),
  );
  return (
    <section className="ctl-lobby">
      {you !== null && own ? (
        <div className="ctl-lobby-you" style={playerStyle(you)}>
          <PlayerAvatar seat={you} />
          <div>
            <p>{t("Vous jouez", "You are playing as")}</p>
            <h1>{own.name}</h1>
            <button
              type="button"
              className="button secondary"
              aria-haspopup="dialog"
              onClick={() => setChoosing(true)}
            >
              {pawnName(pawns[you])}
              <small>{t("Changer", "Change")}</small>
            </button>
          </div>
        </div>
      ) : (
        room.you && <WaitingNotice lobby={lobby} member={room.you.member} />
      )}
      {you !== null && (
        <p className="ctl-lobby-note">
          <Icon name={lobby?.tv ? "tv" : "phone"} size={26} />
          {lobby?.tv
            ? t(
                "La partie s’affichera sur la télé. Ce téléphone est votre manette.",
                "The game will show on the TV. This phone is your controller.",
              )
            : t(
                "Ce téléphone est votre manette. Il faut un autre écran pour voir le plateau.",
                "This phone is your controller. You need another screen to see the board.",
              )}
        </p>
      )}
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
      <div className="ctl-lobby-table">
        <h2>
          {t("Joueurs", "Players")} <small>{seated}</small>
        </h2>
        {leader && (
          <RoomLock
            locked={lobby?.locked ?? false}
            streamer={streamer}
            pending={room.pending}
            disabled={offline}
            onChange={room.lock}
          />
        )}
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
      </div>
      <ul className="ctl-lobby-more">
        <li className="ctl-lobby-code">
          <span>
            <small>{t("Code de la salle", "Room code")}</small>
            <RoomCode code={code} streamer={streamer} />
          </span>
          <button type="button" className="text-button" onClick={onCopy}>
            <Icon name={copied ? "check" : "copy"} size={18} />
            {copied ? t("Lien copié", "Link copied") : t("Inviter", "Invite")}
          </button>
        </li>
        <li>
          <button
            type="button"
            className="ctl-lobby-row"
            aria-haspopup="dialog"
            aria-expanded={rulesOpen}
            onClick={onRules}
          >
            <Icon name="sliders" size={26} />
            <span>
              {t("Règles de la partie", "Game rules")}
              <small>{rules}</small>
            </span>
          </button>
        </li>
      </ul>
      {you !== null && (
        <div className="ctl-lobby-start">
          {offline && !room.leaving && (
            <p role="status">
              <span className="spinner" />
              {t(
                "Reconnexion… Votre place vous attend.",
                "Reconnecting… Your seat is kept.",
              )}
            </p>
          )}
          {leader ? (
            <>
              {short && !offline && (
                <p role="status">
                  {t(
                    "Il faut au moins 2 joueurs.",
                    "At least 2 players are needed.",
                  )}
                </p>
              )}
              <ActionButton
                type="button"
                className="button primary"
                disabled={offline || starting || settingsDirty || short}
                disabledReason={
                  starting
                    ? undefined
                    : offline
                      ? t(
                          "Reconnexion au serveur en cours.",
                          "Reconnecting to the server.",
                        )
                      : settingsDirty
                        ? t(
                            "Les réglages s’enregistrent à la fermeture de leur fenêtre.",
                            "Settings save when their window closes.",
                          )
                        : t(
                            "Ajoutez un bot ou invitez un ami.",
                            "Add a bot or invite a friend.",
                          )
                }
                waiting={room.pending && !starting}
                onClick={() => room.start(false)}
              >
                {starting ? (
                  <span className="spinner" />
                ) : (
                  <Icon name="dice" size={30} />
                )}
                {starting
                  ? t("Le plateau se prépare…", "Preparing board…")
                  : t("Démarrer la partie", "Start game")}
              </ActionButton>
            </>
          ) : offline ? null : (
            <p role="status">
              <span className="spinner" />
              {t(
                `${leaderName ?? t("Le chef de salle", "The room leader")} va démarrer la partie.`,
                en`${leaderName ?? t("Le chef de salle", "The room leader")} will start the game.`,
              )}
            </p>
          )}
        </div>
      )}
      {choosing && you !== null && (
        <PawnPicker
          seat={you}
          pawn={pawns[you]}
          taken={taken}
          disabled={offline}
          pending={room.pending}
          onChoose={(pawn) => room.choosePawn(you, pawn)}
          onClose={() => setChoosing(false)}
        />
      )}
    </section>
  );
}
