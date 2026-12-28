import type { FormEvent } from "react";
import { useEffect, useRef, useState } from "react";
import { ECONOMY, type PawnId } from "../../shared/board/index.js";
import type { BotDifficulty, Seat } from "../../shared/engine/index.js";
import { type LobbyState, nameToSend } from "../../shared/protocol/index.js";
import { en, ofName, useLocale } from "../i18n.js";
import { deviceWords } from "../phone-screen.js";
import { Question } from "./AbsentPlayers.js";
import ActionButton from "./ActionButton.js";
import { PLAYER_COLORS, pawnName, playerStyle } from "./board-display.js";
import { botDifficultyName, nextBotDifficulty } from "./bot-display.js";
import Icon from "./Icon.js";
import PawnPicker from "./PawnPicker.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { deviceSeats } from "./RoomPeople.js";
import { useSeatPawns } from "./seat-pawns.js";
import { thisDevice } from "./this-device.js";
import "./LobbySeats.css";

/**
 * One character card per place, taken or open, and nobody ever moves to
 * another card. The leader seats a bot in any open place or sends it away; any
 * player can seat a friend who shares their screen, and chooses the figurine
 * of everyone who plays on it. The leader also chooses the bots' figurines, and
 * can take somebody out.
 */
export default function LobbySeats({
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
  const pawns = useSeatPawns();
  const here = thisDevice();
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
    if (!name || disabled || pending) return;
    stayOn(seat);
    onAddLocal(seat, name);
    setNaming(null);
    setLocalName("");
  }
  // Someone else's change may take the chosen place away while it is open.
  const picking = players.find(
    (entry) =>
      entry.seat === choosing &&
      (mine.includes(entry.seat) || (leader && entry.control === "bot")),
  );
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
      <ul
        className="lobby-seats"
        ref={table}
        data-crowded={places.length > ECONOMY.standardPlayers}
      >
        {places.map(({ seat }) => {
          const player = players.find((item) => item.seat === seat);
          const style = playerStyle(seat);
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
                    {t(`Joueur sur ${here.name}`, en`Player on ${here.name}`)}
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
                  <div>
                    <ActionButton
                      type="submit"
                      className="button primary"
                      disabled={disabled || !nameToSend(localName)}
                      waiting={pending}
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
                      className="text-button"
                      onClick={() => closeForm(seat)}
                    >
                      {t("Annuler", "Cancel")}
                    </button>
                  </div>
                </form>
              </li>
            );
          if (!player)
            return (
              <li
                key={seat}
                className="lobby-seat empty"
                data-seat={seat}
                style={style}
              >
                <div className="seat-open">
                  <span className="seat-plus" aria-hidden="true">
                    <Icon name="plus" size={30} />
                  </span>
                  <strong>{t("Place libre", "Open seat")}</strong>
                  {you === null ? (
                    <span>
                      {t("En attente d’un joueur", "Waiting for a player")}
                    </span>
                  ) : (
                    <div className="seat-choices">
                      {leader && (
                        <ActionButton
                          type="button"
                          className="seat-choice text-button"
                          disabled={disabled}
                          waiting={pending}
                          aria-label={t(
                            `Ajouter un bot à la place ${seat + 1}`,
                            en`Add a bot to seat ${seat + 1}`,
                          )}
                          onClick={() => {
                            stayOn(seat);
                            onAddBot(seat);
                          }}
                        >
                          <Icon name="bot" size={20} />
                          Bot
                        </ActionButton>
                      )}
                      <ActionButton
                        type="button"
                        className="seat-choice text-button"
                        disabled={disabled}
                        waiting={pending}
                        aria-label={t(
                          `Ajouter un joueur sur ${here.name} à la place ${seat + 1}`,
                          en`Add a player on ${here.name} to seat ${seat + 1}`,
                        )}
                        onClick={() => {
                          setLocalName("");
                          setNaming(seat);
                        }}
                      >
                        <Icon name={here.icon} size={20} />
                        {t(`Sur ${here.name}`, en`On ${here.name}`)}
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
          const pawnLabel = t(
            `Changer le pion ${ofName(player.name)} : ${pawnName(pawns[seat])}`,
            en`Change ${player.name}’s pawn: ${pawnName(pawns[seat])}`,
          );
          return (
            <li
              key={seat}
              className={`lobby-seat filled ${player.control}`}
              data-local={local || undefined}
              data-seat={seat}
              style={style}
            >
              <PlayerAvatar
                seat={seat}
                mood={
                  player.control === "human" &&
                  !player.online &&
                  !mine.includes(seat)
                    ? "away"
                    : "calm"
                }
              />
              <strong className="seat-name" title={player.name}>
                <span>{player.name}</span>
              </strong>
              <div className="seat-line">
                {player.control === "bot" ? (
                  <ActionButton
                    type="button"
                    className="seat-status seat-bot-difficulty text-button"
                    aria-label={t(
                      `${player.name} : Bot · ${currentLevel}. Passer à ${nextLevel}`,
                      en`${player.name}: Bot · ${currentLevel}. Switch to ${nextLevel}`,
                    )}
                    disabled={disabled || !leader}
                    waiting={pending}
                    disabledReason={
                      !leader
                        ? t(
                            "Seul le chef de salle peut changer le niveau de ce bot.",
                            "Only the room leader can change this bot's level.",
                          )
                        : t(
                            "Reconnectez-vous pour changer le niveau de ce bot.",
                            "Reconnect to change this bot's level.",
                          )
                    }
                    onClick={() => onBotDifficulty(seat, nextDifficulty)}
                  >
                    {`Bot · ${currentLevel}`}
                  </ActionButton>
                ) : (
                  <span
                    className="seat-status"
                    data-online={player.online}
                    data-here={mine.includes(seat) || undefined}
                  >
                    {local
                      ? player.controller === you
                        ? deviceWords(t("Ce PC", "This PC"))
                        : t(
                            `Avec ${controllerName}`,
                            en`With ${controllerName}`,
                          )
                      : !player.online
                        ? t("Connexion…", "Connecting…")
                        : seat === you
                          ? t("Vous", "You")
                          : t("En ligne", "Online")}
                  </span>
                )}
                {mine.includes(seat) && (
                  <ActionButton
                    type="button"
                    className="seat-pawn text-button"
                    title={t("Changer de pion", "Change pawn")}
                    aria-haspopup="dialog"
                    disabled={disabled}
                    waiting={pending}
                    disabledReason={t(
                      "En attente de la connexion au serveur.",
                      "Waiting for the server connection.",
                    )}
                    aria-label={
                      seat === you
                        ? t(
                            `Changer de pion : ${pawnName(pawns[seat])}`,
                            en`Change pawn: ${pawnName(pawns[seat])}`,
                          )
                        : pawnLabel
                    }
                    onClick={() => setChoosing(seat)}
                  >
                    <Icon name="pawn" size={18} />
                    {t("Pion", "Pawn")}
                  </ActionButton>
                )}
              </div>
              {seat === lobby?.hostSeat && (
                <span className="host-label">
                  <Icon name="crown" size={20} />
                  {t("Chef", "Leader")}
                </span>
              )}
              {removable && (
                <ActionButton
                  type="button"
                  className="seat-remove icon-button"
                  aria-haspopup={guest ? "dialog" : undefined}
                  disabled={disabled}
                  waiting={pending}
                  aria-label={
                    player.control === "bot"
                      ? t(
                          `Retirer le bot ${player.name}`,
                          en`Remove bot ${player.name}`,
                        )
                      : t(`Retirer ${player.name}`, en`Remove ${player.name}`)
                  }
                  onClick={() => {
                    if (guest) return setRemoving({ seat, name: player.name });
                    stayOn(seat);
                    if (player.control === "bot") onRemoveBot(seat);
                    else onRemoveLocal(seat);
                  }}
                >
                  <Icon name="close" size={18} />
                </ActionButton>
              )}
              {leader && player.control === "bot" && (
                <ActionButton
                  type="button"
                  className="seat-bot-pawn icon-button"
                  title={t("Changer de pion", "Change pawn")}
                  aria-haspopup="dialog"
                  disabled={disabled}
                  waiting={pending}
                  aria-label={pawnLabel}
                  onClick={() => setChoosing(seat)}
                >
                  <Icon name="pawn" size={22} />
                </ActionButton>
              )}
              {guest && (
                <ActionButton
                  type="button"
                  className="seat-promote icon-button"
                  title={t("Nommer chef", "Make leader")}
                  disabled={disabled}
                  waiting={pending}
                  aria-label={t(
                    `Nommer ${player.name} chef de salle`,
                    en`Make ${player.name} the room leader`,
                  )}
                  onClick={() => onTransferHost(seat)}
                >
                  <Icon name="crown" size={19} />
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
          pending={pending}
          onChoose={(pawn) => onPawn(picking.seat, pawn)}
          onClose={() => setChoosing(null)}
        />
      )}
      {removing && (
        <Question
          title={t(
            `Retirer ${removing.name} de la salle ?`,
            en`Remove ${removing.name} from the room?`,
          )}
          color={PLAYER_COLORS[removing.seat]}
          onCancel={() => setRemoving(undefined)}
        >
          <div className="seat-question-text">
            <PlayerAvatar seat={removing.seat} />
            <p>
              {t(
                "Sa place se libère et la salle se verrouille : vous accepterez ou refuserez chaque nouvel arrivant.",
                "The seat opens up and the room gets locked: you then accept or decline each newcomer.",
              )}
            </p>
          </div>
          {leaving.length > 0 && (
            <p className="seat-question-note">
              <Icon name="people" size={24} />
              {t(
                `Cela retire aussi ${new Intl.ListFormat(locale).format(leaving)}, sur le même écran.`,
                en`This also removes ${new Intl.ListFormat(locale).format(leaving)}, on the same screen.`,
              )}
            </p>
          )}
          <div className="seat-question-actions">
            <ActionButton
              type="button"
              className="button primary"
              disabled={disabled}
              waiting={pending}
              onClick={() => {
                stayOn(removing.seat);
                onRemovePlayer(removing.seat);
                setRemoving(undefined);
              }}
            >
              {t(`Retirer ${removing.name}`, en`Remove ${removing.name}`)}
            </ActionButton>
            {/* A stray Enter must never send somebody away. */}
            <button
              type="button"
              className="button secondary"
              data-safe
              onClick={() => setRemoving(undefined)}
            >
              {t(`Garder ${removing.name}`, en`Keep ${removing.name}`)}
            </button>
          </div>
        </Question>
      )}
    </>
  );
}
