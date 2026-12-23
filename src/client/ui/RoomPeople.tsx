import type { CSSProperties, FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import type { PawnId } from "../../shared/board/index.js";
import type { BotDifficulty, Seat } from "../../shared/engine/index.js";
import { type LobbyState, nameToSend } from "../../shared/protocol/index.js";
import { useLocale } from "../i18n.js";
import { Question } from "./AbsentPlayers.js";
import ActionButton from "./ActionButton.js";
import { PLAYER_COLORS, pawnName } from "./board-display.js";
import { botDifficultyName, nextBotDifficulty } from "./bot-display.js";
import Icon from "./Icon.js";
import PawnPicker from "./PawnPicker.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { seatPawns } from "./table.js";
import "./RoomPeople.css";

export { PlayerAvatar };

/** The same avatar renderer is used in the lobby, HUD and leader choices. */
export function RoomLeaderPicker({
  lobby,
  leader,
  disabled,
  onTransferHost,
}: {
  lobby: LobbyState;
  leader: boolean;
  disabled: boolean;
  onTransferHost: (seat: Seat) => void;
}) {
  const { t } = useLocale();
  const pawns = seatPawns(lobby);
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
              ? t("Chef de salle", "Room leader")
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
                          `Make ${entry.name} the room leader`,
                        )
                      : entry.name
                  }
                  onClick={() => onTransferHost(entry.seat)}
                >
                  <PlayerAvatar seat={entry.seat} pawn={pawns[entry.seat]} />
                  <strong className="room-leader-name" title={entry.name}>
                    {entry.name}
                  </strong>
                  <small className="room-leader-status">
                    {current && <Icon name="crown" size={12} />}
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

// The table: one card per place, taken or open, and nobody ever moves to
// another card. The leader seats a bot in any open place or sends it away; any
// player can seat a friend who shares their screen, and chooses the figurine
// of everyone who plays on it. The leader can also take somebody out.
export function LobbySeats({
  lobby,
  you,
  leader,
  disabled,
  pending,
  onAddBot,
  onRemoveBot,
  onBotDifficulty,
  onAddLocal,
  onRemoveLocal,
  onRemovePlayer,
  onTransferHost,
  onPawn,
}: {
  lobby: LobbyState | null;
  you: Seat | null;
  leader: boolean;
  disabled: boolean;
  pending: boolean;
  onAddBot: (seat: Seat) => void;
  onRemoveBot: (seat: Seat) => void;
  onBotDifficulty: (seat: Seat, difficulty: BotDifficulty) => void;
  onAddLocal: (seat: Seat, name: string) => void;
  onRemoveLocal: (seat: Seat) => void;
  onRemovePlayer: (seat: Seat) => void;
  onTransferHost: (seat: Seat) => void;
  onPawn: (seat: Seat, pawn: PawnId) => void;
}) {
  const { t, locale } = useLocale();
  const [naming, setNaming] = useState<Seat | null>(null);
  const [localName, setLocalName] = useState("");
  const [choosing, setChoosing] = useState<Seat | null>(null);
  const [removing, setRemoving] = useState<{ seat: Seat; name: string }>();
  const pawns = seatPawns(lobby);
  const mine = deviceSeats(lobby, you);
  // The room says how many places it has: eight, or four in an older one.
  const places = lobby?.seats ?? [];
  const players = places.filter((entry) => entry.control);
  // Filling, freeing or naming a place replaces the button just used: the
  // keyboard stays on that card instead of going back to the top of the page.
  const table = useRef<HTMLUListElement>(null);
  const used = useRef<string | null>(null);
  useEffect(() => {
    if (pending || naming !== null || !used.current) return;
    const button = table.current?.querySelector<HTMLElement>(used.current);
    used.current = null;
    if (document.activeElement === document.body) button?.focus();
  }, [pending, naming]);
  const stayOn = (seat: Seat, button = "button") => {
    used.current = `[data-seat="${seat}"] ${button}`;
  };
  function closeForm(seat: Seat) {
    stayOn(seat, ".seat-choice:last-child");
    setNaming(null);
  }
  function addLocal(event: FormEvent, seat: Seat) {
    event.preventDefault();
    const name = nameToSend(localName);
    if (!name || disabled) return;
    stayOn(seat);
    onAddLocal(seat, name);
    setNaming(null);
    setLocalName("");
  }
  // Someone else's change may take the chosen place away while it is open.
  const picking =
    choosing !== null && mine.includes(choosing)
      ? players.find((entry) => entry.seat === choosing)
      : undefined;
  // The question is about this person: it goes when they do.
  if (
    removing &&
    !(
      leader &&
      players.some(
        (entry) => entry.seat === removing.seat && entry.name === removing.name,
      )
    )
  )
    setRemoving(undefined);
  // Friends on the same screen have no other device to play on.
  const leaving = players
    .filter((entry) => removing && entry.controller === removing.seat)
    .map((entry) => entry.name);
  return (
    <>
      <ul className="lobby-seats" ref={table}>
        {places.map(({ seat }) => {
          const player = players.find((item) => item.seat === seat);
          const style = {
            "--player-color": PLAYER_COLORS[seat],
          } as CSSProperties;
          if (!player && naming === seat && you !== null)
            return (
              <li
                key={seat}
                className="lobby-seat empty"
                data-seat={seat}
                style={style}
              >
                <form
                  className="seat-local-form"
                  onSubmit={(event) => addLocal(event, seat)}
                >
                  <label htmlFor={`local-player-${seat}`}>
                    {t("Joueur sur ce PC", "Player on this PC")}
                  </label>
                  <input
                    id={`local-player-${seat}`}
                    value={localName}
                    maxLength={24}
                    // biome-ignore lint/a11y/noAutofocus: the field is the only control of the form the player just opened.
                    autoFocus
                    autoComplete="off"
                    placeholder={t("Son pseudo", "Their nickname")}
                    onChange={(event) => setLocalName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") closeForm(seat);
                    }}
                  />
                  <ActionButton
                    type="submit"
                    className="button primary"
                    disabled={disabled || !nameToSend(localName)}
                    disabledReason={
                      disabled
                        ? t(
                            "En attente de la connexion au serveur.",
                            "Waiting for the server connection.",
                          )
                        : t(
                            "Saisissez le nom du joueur.",
                            "Enter the player’s name.",
                          )
                    }
                  >
                    {t("Ajouter", "Add")}
                  </ActionButton>
                  <button
                    type="button"
                    className="seat-remove"
                    aria-label={t("Annuler", "Cancel")}
                    onClick={() => closeForm(seat)}
                  >
                    <Icon name="close" size={15} />
                  </button>
                </form>
              </li>
            );
          if (!player)
            return (
              <li key={seat} className="lobby-seat empty" data-seat={seat}>
                <span className="seat-outline" aria-hidden="true" />
                <div className="seat-who">
                  <strong>{t("Place libre", "Open seat")}</strong>
                  {you !== null && (
                    <div className="seat-choices">
                      {leader && (
                        <ActionButton
                          type="button"
                          className="seat-choice"
                          disabled={disabled}
                          aria-label={t(
                            `Ajouter un bot à la place ${seat + 1}`,
                            `Add a bot to seat ${seat + 1}`,
                          )}
                          onClick={() => {
                            stayOn(seat);
                            onAddBot(seat);
                          }}
                        >
                          <Icon name="bot" size={15} />
                          Bot
                        </ActionButton>
                      )}
                      <ActionButton
                        type="button"
                        className="seat-choice"
                        disabled={disabled}
                        aria-label={t(
                          `Ajouter un joueur sur ce PC à la place ${seat + 1}`,
                          `Add a player on this PC to seat ${seat + 1}`,
                        )}
                        onClick={() => {
                          setLocalName("");
                          setNaming(seat);
                        }}
                      >
                        <Icon name="screen" size={15} />
                        {t("Sur ce PC", "On this PC")}
                      </ActionButton>
                    </div>
                  )}
                </div>
              </li>
            );
          const local = player.controller !== null;
          const controllerName = players.find(
            (entry) => entry.seat === player.controller,
          )?.name;
          const guest =
            leader && player.control === "human" && !local && seat !== you;
          const removable =
            guest ||
            (leader && player.control === "bot") ||
            (local && (leader || player.controller === you));
          const difficulty =
            player.botDifficulty ?? lobby?.config.botDifficulty ?? "medium";
          const nextDifficulty = nextBotDifficulty(difficulty);
          const currentLevel = botDifficultyName(difficulty);
          const nextLevel = botDifficultyName(nextDifficulty);
          return (
            <li
              key={seat}
              className={`lobby-seat filled ${player.control}`}
              data-local={local || undefined}
              data-seat={seat}
              data-removable={removable || undefined}
              style={style}
            >
              <PlayerAvatar seat={seat} pawn={pawns[seat]} />
              <div className="seat-who">
                <div className="seat-name-row">
                  <strong title={player.name}>{player.name}</strong>
                  {seat === lobby?.hostSeat && (
                    <span className="host-label">
                      <Icon name="crown" size={13} />
                      {t("Chef", "Leader")}
                    </span>
                  )}
                </div>
                {player.control === "bot" ? (
                  <ActionButton
                    type="button"
                    className="seat-status seat-pill seat-bot-difficulty"
                    aria-label={t(
                      `${player.name} : Bot · ${currentLevel}. Passer à ${nextLevel}`,
                      `${player.name}: Bot · ${currentLevel}. Switch to ${nextLevel}`,
                    )}
                    disabled={disabled || pending || !leader}
                    disabledReason={
                      !leader
                        ? t(
                            "Seul le chef de salle peut changer le niveau de ce bot.",
                            "Only the room leader can change this bot's level.",
                          )
                        : pending
                          ? t(
                              "En attente de confirmation.",
                              "Waiting for confirmation.",
                            )
                          : t(
                              "Reconnectez-vous pour changer le niveau de ce bot.",
                              "Reconnect to change this bot's level.",
                            )
                    }
                    onClick={() => onBotDifficulty(seat, nextDifficulty)}
                  >
                    {`Bot · ${currentLevel}`}
                    <Icon name="arrow" size={13} />
                  </ActionButton>
                ) : (
                  <div className="seat-row">
                    <span className="seat-status">
                      {local
                        ? player.controller === you
                          ? t("Ce PC", "This PC")
                          : t(
                              `Sur le PC de ${controllerName}`,
                              `On ${controllerName}’s PC`,
                            )
                        : !player.online
                          ? t("Connexion…", "Connecting…")
                          : seat === you
                            ? t("Vous", "You")
                            : t("En ligne", "Online")}
                    </span>
                    {mine.includes(seat) && (
                      <ActionButton
                        type="button"
                        className="seat-pill"
                        data-kind="pawn"
                        aria-haspopup="dialog"
                        disabled={disabled}
                        disabledReason={t(
                          "En attente de la connexion au serveur.",
                          "Waiting for the server connection.",
                        )}
                        aria-label={
                          seat === you
                            ? t(
                                `Changer de pion : ${pawnName(pawns[seat])}`,
                                `Change pawn: ${pawnName(pawns[seat])}`,
                              )
                            : t(
                                `Changer le pion de ${player.name} : ${pawnName(pawns[seat])}`,
                                `Change ${player.name}’s pawn: ${pawnName(pawns[seat])}`,
                              )
                        }
                        onClick={() => setChoosing(seat)}
                      >
                        {t("Changer de pion", "Change pawn")}
                      </ActionButton>
                    )}
                    {leader && !local && seat !== you && (
                      <ActionButton
                        type="button"
                        className="seat-promote"
                        disabled={disabled}
                        aria-label={t(
                          `Nommer ${player.name} chef de salle`,
                          `Make ${player.name} the room leader`,
                        )}
                        onClick={() => onTransferHost(seat)}
                      >
                        <Icon name="crown" size={13} />
                        {t("Nommer chef", "Make leader")}
                      </ActionButton>
                    )}
                  </div>
                )}
              </div>
              {removable && (
                <ActionButton
                  type="button"
                  className="seat-remove"
                  aria-haspopup={guest ? "dialog" : undefined}
                  disabled={disabled}
                  aria-label={
                    player.control === "bot"
                      ? t(
                          `Retirer le bot ${player.name}`,
                          `Remove bot ${player.name}`,
                        )
                      : t(`Retirer ${player.name}`, `Remove ${player.name}`)
                  }
                  onClick={() => {
                    if (guest) return setRemoving({ seat, name: player.name });
                    stayOn(seat);
                    if (player.control === "bot") onRemoveBot(seat);
                    else onRemoveLocal(seat);
                  }}
                >
                  <Icon name="close" size={15} />
                </ActionButton>
              )}
            </li>
          );
        })}
      </ul>
      {picking && (
        <PawnPicker
          seat={picking.seat}
          name={picking.seat === you ? undefined : picking.name}
          pawn={pawns[picking.seat]}
          taken={
            new Map(
              players
                .filter(
                  (entry) =>
                    entry.control === "human" && entry.seat !== picking.seat,
                )
                .map((entry) => [pawns[entry.seat], entry.name]),
            )
          }
          disabled={disabled}
          onChoose={(pawn) => onPawn(picking.seat, pawn)}
          onClose={() => setChoosing(null)}
        />
      )}
      {removing && (
        <Question
          title={t(
            `Retirer ${removing.name} de la salle ?`,
            `Remove ${removing.name} from the room?`,
          )}
          color={PLAYER_COLORS[removing.seat]}
          onCancel={() => setRemoving(undefined)}
        >
          <div className="seat-question-text">
            <PlayerAvatar seat={removing.seat} pawn={pawns[removing.seat]} />
            <p>
              {t(
                "Sa place se libère et la salle se verrouille : vous accepterez ou refuserez chaque nouvel arrivant.",
                "The seat opens up and the room gets locked: you then accept or decline each newcomer.",
              )}
            </p>
          </div>
          {leaving.length > 0 && (
            <p className="seat-question-note">
              <Icon name="screen" size={18} />
              {t(
                `Cela retire aussi ${new Intl.ListFormat(locale).format(leaving)}, sur le même écran.`,
                `This also removes ${new Intl.ListFormat(locale).format(leaving)}, on the same screen.`,
              )}
            </p>
          )}
          <div className="seat-question-actions">
            <ActionButton
              type="button"
              className="button primary"
              disabled={disabled}
              onClick={() => {
                stayOn(removing.seat);
                onRemovePlayer(removing.seat);
                setRemoving(undefined);
              }}
            >
              {t(`Retirer ${removing.name}`, `Remove ${removing.name}`)}
            </ActionButton>
            {/* A stray Enter must never send somebody away. */}
            <button
              type="button"
              className="button secondary"
              data-safe
              onClick={() => setRemoving(undefined)}
            >
              {t(`Garder ${removing.name}`, `Keep ${removing.name}`)}
            </button>
          </div>
        </Question>
      )}
    </>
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
  onAdmit: (member: string) => void;
  onDeny: (member: string) => void;
  onReplaceBot: (member: string, seat: Seat) => void;
  onDeclineClaim: (member: string) => void;
}) {
  const { t } = useLocale();
  if (!lobby?.waiting.length) return null;
  const nameOf = (seat: Seat) =>
    lobby.seats.find((entry) => entry.seat === seat)?.name ?? "";
  return (
    <section className="waiting-room" aria-labelledby="waiting-room-heading">
      <h2 id="waiting-room-heading">{t("Salle d’attente", "Waiting room")}</h2>
      <ul>
        {lobby.waiting.map((member) => (
          <li key={member.id} data-approved={member.approved}>
            <span className="waiting-name">
              <strong>{member.name}</strong>
              <small>
                {!member.approved
                  ? t("Demande à entrer", "Asks to join")
                  : member.wants !== null
                    ? t(
                        `Veut remplacer ${nameOf(member.wants)}`,
                        `Wants to replace ${nameOf(member.wants)}`,
                      )
                    : lobby.status === "lobby"
                      ? t("Attend une place libre", "Waiting for an open seat")
                      : t("Regarde la partie", "Watching the game")}
                {!member.online && t(" · absent", " · away")}
              </small>
            </span>
            {leader && (
              <span className="waiting-actions">
                {!member.approved ? (
                  <>
                    <ActionButton
                      type="button"
                      className="button primary"
                      disabled={disabled}
                      aria-label={t(
                        `Accepter ${member.name}`,
                        `Accept ${member.name}`,
                      )}
                      onClick={() => onAdmit(member.id)}
                    >
                      {t("Accepter", "Accept")}
                    </ActionButton>
                    <ActionButton
                      type="button"
                      className="button secondary"
                      disabled={disabled}
                      aria-label={t(
                        `Refuser ${member.name}`,
                        `Decline ${member.name}`,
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
                    ).map(({ seat, name, control }) => (
                      <ActionButton
                        type="button"
                        key={seat}
                        className={`button ${member.wants === null ? "secondary" : "primary"}`}
                        disabled={disabled}
                        aria-label={t(
                          `Donner la place de ${name} à ${member.name}`,
                          `Give ${name}’s seat to ${member.name}`,
                        )}
                        onClick={() => onReplaceBot(member.id, seat)}
                      >
                        {member.wants === null && (
                          <Icon
                            name={control === "bot" ? "bot" : "people"}
                            size={15}
                          />
                        )}
                        {member.wants === null
                          ? t(`Place de ${name}`, `${name}’s seat`)
                          : t("Accepter", "Accept")}
                      </ActionButton>
                    ))}
                    {member.wants !== null && (
                      <ActionButton
                        type="button"
                        className="button secondary"
                        disabled={disabled}
                        aria-label={t(
                          `Refuser que ${member.name} remplace ${nameOf(member.wants)}`,
                          `Do not let ${member.name} replace ${nameOf(member.wants)}`,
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
                      aria-label={t(
                        `Retirer ${member.name} de la salle d’attente`,
                        `Remove ${member.name} from the waiting room`,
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
  pending,
  disabled,
  onChange,
}: {
  locked: boolean;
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
  return (
    <label
      className="checkbox-label room-lock"
      data-disabled-reason={t(
        "En attente de la connexion au serveur.",
        "Waiting for the server connection.",
      )}
    >
      <input
        type="checkbox"
        checked={draft ?? locked}
        disabled={disabled}
        onChange={(event) => {
          setDraft(event.target.checked);
          onChange(event.target.checked);
        }}
      />
      <span>
        <strong>
          <Icon name="lock" size={14} />
          {t("Verrouiller la salle", "Lock the room")}
        </strong>
        <small>
          {t(
            "Vous acceptez ou refusez chaque nouvel arrivant.",
            "You accept or decline each newcomer.",
          )}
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
            `${leaderName ?? "Le chef de salle"} doit accepter votre entrée.`,
            `${leaderName ?? "The room leader"} needs to let you in.`,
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
  onConfirm,
}: {
  finished: boolean;
  disabled: boolean;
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
