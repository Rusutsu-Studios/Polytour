import { useEffect, useRef, useState } from "react";
import type { Seat } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { en, ofName, useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { useLasting } from "./useLasting.js";
import "./RoomPeople.css";

/** The same avatar renderer is used in the lobby, HUD and leader choices. */
export function RoomLeaderPicker({
  lobby,
  leader,
  disabled,
  pending,
  onTransferHost,
}: {
  lobby: LobbyState;
  leader: boolean;
  disabled: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  onTransferHost: (seat: Seat) => void;
}) {
  const { t } = useLocale();
  return (
    <section className="room-leader-picker" aria-labelledby="room-leader-title">
      <h3 id="room-leader-title">
        {leader
          ? t("Changer le chef de salle", "Change room leader")
          : t("Joueurs", "Players")}
      </h3>
      <ul>
        {lobby.seats
          .filter((entry) => entry.control !== null)
          .map((entry) => {
            const current = entry.seat === lobby.hostSeat;
            const eligible =
              leader &&
              !current &&
              entry.control === "human" &&
              entry.controller === null &&
              !entry.absent &&
              // Only a lobby can wait for its leader to connect.
              (lobby.status === "lobby" || entry.online);
            const status = current
              ? t("Chef", "Leader")
              : entry.control === "bot"
                ? t("Bot", "Bot")
                : entry.controller !== null && !entry.absent
                  ? t("Joueur local", "Local player")
                  : !entry.online || entry.absent
                    ? t("Absent", "Away")
                    : t("Joueur", "Player");
            return (
              <li key={entry.seat}>
                <ActionButton
                  type="button"
                  className="room-leader-choice"
                  data-seat={entry.seat}
                  data-leader={current}
                  disabled={disabled || !eligible}
                  waiting={pending}
                  disabledReason={
                    disabled
                      ? t(
                          "En attente de la connexion au serveur.",
                          "Waiting for the server connection.",
                        )
                      : !leader
                        ? t(
                            "Seul le chef de salle peut transmettre ce rôle.",
                            "Only the room leader can pass on this role.",
                          )
                        : current
                          ? t(
                              "Ce joueur est déjà chef de salle.",
                              "This player is already the room leader.",
                            )
                          : t(
                              "Choisissez un joueur humain connecté avec son propre appareil.",
                              "Choose a human player who is connected with their own device.",
                            )
                  }
                  aria-pressed={current}
                  aria-label={
                    eligible
                      ? t(
                          `Nommer ${entry.name} chef de salle`,
                          en`Make ${entry.name} the room leader`,
                        )
                      : entry.name
                  }
                  onClick={() => onTransferHost(entry.seat)}
                >
                  <PlayerAvatar seat={entry.seat} />
                  <strong className="room-leader-name" title={entry.name}>
                    {entry.name}
                  </strong>
                  <small className="room-leader-status">
                    {current && <Icon name="crown" size={26} />}
                    {status}
                  </small>
                </ActionButton>
              </li>
            );
          })}
      </ul>
    </section>
  );
}

/** The seats this screen plays: its own, then the local players sharing it. */
export function deviceSeats(lobby: LobbyState | null, seat: Seat | null) {
  if (seat === null) return [];
  return [
    seat,
    ...(lobby?.seats ?? [])
      .filter((entry) => entry.controller === seat && entry.control !== null)
      .map((entry) => entry.seat),
  ];
}

/**
 * The seats a TV display answers for. It leaves its players to the phone or
 * computer they hold, and takes their answers again when that one is gone.
 */
export function tvSeats(lobby: LobbyState | null, seat: Seat | null) {
  return deviceSeats(lobby, seat).filter(
    (each) =>
      lobby?.seats.find((entry) => entry.seat === each)?.tvOnly === true,
  );
}

/**
 * People without a place: they asked to enter a locked room, joined during a
 * match or found every place taken. The leader admits or turns them away, and
 * during a match can hand one of them the place of a bot or an absent player.
 */
export function WaitingRoom({
  lobby,
  places = [],
  leader,
  disabled,
  pending,
  onAdmit,
  onDeny,
  onReplaceBot,
  onDeclineClaim,
}: {
  lobby: LobbyState | null;
  /** Absent players and bots of the match, whose place someone can take. */
  places?: readonly { seat: Seat; name: string; control: "human" | "bot" }[];
  leader: boolean;
  disabled: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  onAdmit: (member: string) => void;
  onDeny: (member: string) => void;
  onReplaceBot: (member: string, seat: Seat) => void;
  onDeclineClaim: (member: string) => void;
}) {
  const { t } = useLocale();
  const screens = lobby?.screens?.filter((screen) => screen.asks) ?? [];
  if (!lobby || lobby.waiting.length + screens.length === 0) return null;
  const nameOf = (seat: Seat) =>
    lobby.seats.find((entry) => entry.seat === seat)?.name ?? "";
  return (
    <section className="waiting-room" aria-labelledby="waiting-room-heading">
      <h2 id="waiting-room-heading">{t("Salle d’attente", "Waiting room")}</h2>
      <ul>
        {[
          ...lobby.waiting,
          // A television asks like anybody else, and never takes a place.
          ...screens.map(({ id, online }) => ({
            id,
            online,
            name: t("Une télé", "A TV"),
            approved: false,
            wants: null,
          })),
        ].map((member) => (
          <li key={member.id} data-approved={member.approved}>
            <span className="waiting-name">
              <strong>{member.name}</strong>
              <small>
                {!member.approved
                  ? t("Demande à entrer", "Asks to join")
                  : member.wants !== null
                    ? t(
                        `Veut remplacer ${nameOf(member.wants)}`,
                        en`Wants to replace ${nameOf(member.wants)}`,
                      )
                    : lobby.status === "lobby"
                      ? t("Attend une place libre", "Waiting for an open seat")
                      : t("Regarde la partie", "Watching the game")}
                {!member.online && t(" · absent", " · away")}
              </small>
            </span>
            {leader &&
              member.approved &&
              member.wants === null &&
              places.length > 0 && (
                <span className="waiting-question">
                  {t("Lui donner la place de :", "Give them the seat of:")}
                </span>
              )}
            {leader && (
              <span className="waiting-actions">
                {!member.approved ? (
                  <>
                    <ActionButton
                      type="button"
                      className="button primary"
                      disabled={disabled}
                      waiting={pending}
                      aria-label={t(
                        `Accepter ${member.name}`,
                        en`Accept ${member.name}`,
                      )}
                      onClick={() => onAdmit(member.id)}
                    >
                      {t("Accepter", "Accept")}
                    </ActionButton>
                    <ActionButton
                      type="button"
                      className="button secondary"
                      disabled={disabled}
                      waiting={pending}
                      aria-label={t(
                        `Refuser ${member.name}`,
                        en`Decline ${member.name}`,
                      )}
                      onClick={() => onDeny(member.id)}
                    >
                      {t("Refuser", "Decline")}
                    </ActionButton>
                  </>
                ) : (
                  <>
                    {(member.wants === null
                      ? places
                      : places.filter(({ seat }) => seat === member.wants)
                    ).map(({ seat, name }) => (
                      <ActionButton
                        type="button"
                        key={seat}
                        className={`button ${member.wants === null ? "secondary waiting-place" : "primary"}`}
                        disabled={disabled}
                        waiting={pending}
                        aria-label={t(
                          `Donner la place ${ofName(name)} à ${member.name}`,
                          en`Give ${name}’s seat to ${member.name}`,
                        )}
                        onClick={() => onReplaceBot(member.id, seat)}
                      >
                        {member.wants === null ? (
                          <>
                            <PlayerAvatar seat={seat} />
                            <span>{name}</span>
                          </>
                        ) : (
                          t("Accepter", "Accept")
                        )}
                      </ActionButton>
                    ))}
                    {member.wants !== null && (
                      <ActionButton
                        type="button"
                        className="button secondary"
                        disabled={disabled}
                        waiting={pending}
                        aria-label={t(
                          `Refuser que ${member.name} remplace ${nameOf(member.wants)}`,
                          en`Do not let ${member.name} replace ${nameOf(member.wants)}`,
                        )}
                        onClick={() => onDeclineClaim(member.id)}
                      >
                        {t("Refuser", "Decline")}
                      </ActionButton>
                    )}
                    <ActionButton
                      type="button"
                      className="icon-button"
                      disabled={disabled}
                      waiting={pending}
                      aria-label={t(
                        `Retirer ${member.name} de la salle d’attente`,
                        en`Remove ${member.name} from the waiting room`,
                      )}
                      onClick={() => onDeny(member.id)}
                    >
                      <Icon name="close" size={15} />
                    </ActionButton>
                  </>
                )}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RoomLock({
  locked,
  streamer,
  pending,
  disabled,
  onChange,
}: {
  locked: boolean;
  /** Keeps the door closed: the leader accepts each newcomer. */
  streamer: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  disabled: boolean;
  onChange: (locked: boolean) => void;
}) {
  const { t } = useLocale();
  // The box follows the click at once. The room sends its new lobby before
  // its answer, so once answered the draft gives way to that value, or to the
  // old one if the request was refused.
  const [draft, setDraft] = useState<boolean | null>(null);
  useEffect(() => {
    if (!pending) setDraft(null);
  }, [pending]);
  const waiting = pending && !disabled;
  const lasting = useLasting(waiting);
  return (
    <label
      className="checkbox-label room-lock"
      data-disabled-reason={
        disabled
          ? t(
              "En attente de la connexion au serveur.",
              "Waiting for the server connection.",
            )
          : streamer
            ? t(
                "Avec Streamer, la salle reste verrouillée.",
                "With Streamer on, the room stays locked.",
              )
            : lasting
              ? t(
                  "En attente de la réponse de la salle.",
                  "Waiting for the room.",
                )
              : undefined
      }
    >
      <input
        type="checkbox"
        className="toy-switch"
        checked={streamer || (draft ?? locked)}
        disabled={disabled || streamer}
        // The switch keeps the keyboard while its own answer is on its way.
        aria-disabled={waiting || undefined}
        data-brief={(waiting && !lasting) || undefined}
        onChange={(event) => {
          if (waiting) return;
          setDraft(event.target.checked);
          onChange(event.target.checked);
        }}
      />
      <span>
        <strong>
          <Icon name="lock" size={18} />
          {t("Verrouiller la salle", "Lock the room")}
        </strong>
        <small>
          {t("Vous acceptez chaque arrivant.", "You let each newcomer in.")}
        </small>
      </span>
    </label>
  );
}

/** What someone sees while they wait for a place instead of playing. */
export function WaitingNotice({
  lobby,
  member,
}: {
  lobby: LobbyState | null;
  member: string | null;
}) {
  const { t } = useLocale();
  const entry = lobby?.waiting.find((candidate) => candidate.id === member);
  const leaderName = lobby?.seats.find(
    (seat) => seat.seat === lobby.hostSeat,
  )?.name;
  return (
    <p className="waiting-notice" role="status">
      <span className="spinner" />
      {!entry?.approved
        ? t(
            `${leaderName ?? t("Le chef de salle", "The room leader")} doit accepter votre entrée.`,
            en`${leaderName ?? t("Le chef de salle", "The room leader")} needs to let you in.`,
          )
        : lobby?.status === "lobby"
          ? t(
              "Toutes les places sont prises. Vous prendrez la prochaine qui se libère.",
              "Every seat is taken. You will get the next one that opens.",
            )
          : t(
              "Vous regardez la partie. Le chef de salle peut vous donner la place d’un bot ou d’un absent, sinon vous jouerez à la suivante.",
              "You are watching this game. The room leader can give you the seat of a bot or an absent player; otherwise you play in the next one.",
            )}
    </p>
  );
}

/**
 * Ending a match for everyone takes two clicks; leaving finished results
 * takes one.
 */
export function ReturnToLobby({
  finished,
  disabled,
  pending,
  onConfirm,
}: {
  finished: boolean;
  disabled: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  onConfirm: () => void;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  // The question opens below the fold of the room drawer: bring its answer
  // into view and under the keyboard.
  useEffect(() => {
    if (confirming) confirmRef.current?.focus();
  }, [confirming]);
  if (finished)
    return (
      <ActionButton
        type="button"
        className="button primary"
        disabled={disabled}
        waiting={pending}
        onClick={onConfirm}
      >
        {t("Retour au salon", "Back to the lobby")}
        <Icon name="arrow" />
      </ActionButton>
    );
  if (!confirming)
    return (
      <ActionButton
        type="button"
        className="button secondary"
        disabled={disabled}
        onClick={() => setConfirming(true)}
      >
        {t("Ramener tout le monde au salon", "Bring everyone to the lobby")}
      </ActionButton>
    );
  return (
    <div className="return-confirm">
      <p>
        {t(
          "La partie en cours s’arrête pour tout le monde. Les places et les réglages restent.",
          "The current game ends for everyone. Seats and settings stay.",
        )}
      </p>
      <ActionButton
        ref={confirmRef}
        type="button"
        className="button primary"
        disabled={disabled}
        waiting={pending}
        onClick={() => {
          setConfirming(false);
          onConfirm();
        }}
      >
        {t("Terminer et revenir au salon", "End and return to the lobby")}
      </ActionButton>
      <button
        type="button"
        className="text-button"
        onClick={() => setConfirming(false)}
      >
        {t("Continuer la partie", "Keep playing")}
      </button>
    </div>
  );
}
