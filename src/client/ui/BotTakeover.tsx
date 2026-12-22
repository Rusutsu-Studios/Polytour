import {
  type CSSProperties,
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { PawnId } from "../../shared/board/index.js";
import type {
  PlayerState,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, PLAYER_COLORS } from "./board-display.js";
import { botDifficultyName } from "./bot-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./BotTakeover.css";

type Pawns = Readonly<Record<Seat, PawnId>>;

/**
 * The bots whose place someone can take. A seat the room only plays for an
 * absent person stays theirs: the match still counts that player as human.
 */
export function replaceableBots(state: PublicState): PlayerState[] {
  return state.status === "active"
    ? state.players.filter(
        (player) => player.control === "bot" && !player.bankrupt,
      )
    : [];
}

function useBotFacts() {
  const { t } = useLocale();
  return (bot: PlayerState, state: PublicState) => {
    const count = bot.properties.length;
    return {
      cash: money(bot.cash),
      properties: t(
        `${count} propriété${count > 1 ? "s" : ""}`,
        `${count} ${count === 1 ? "property" : "properties"}`,
      ),
      level: botDifficultyName(
        bot.botDifficulty ?? state.config.botDifficulty ?? "medium",
      ),
    };
  };
}

/**
 * What a newcomer sees while a match runs: the bots they can take over, then
 * their request until the leader answers. They can also simply watch.
 */
export function TakeBotSeat({
  lobby,
  member,
  state,
  pawns,
  disabled,
  obscured,
  onClaim,
}: {
  lobby: LobbyState;
  member: string;
  state: PublicState;
  pawns: Pawns;
  disabled: boolean;
  /** Another panel is open: the choice waits behind it. */
  obscured: boolean;
  /** Null withdraws the request. */
  onClaim: (seat: Seat | null) => void;
}) {
  const { t } = useLocale();
  const facts = useBotFacts();
  const titleId = useId();
  const [open, setOpen] = useState(true);
  const [news, setNews] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const entry = lobby.waiting.find((candidate) => candidate.id === member);
  const wants = entry?.wants ?? null;
  const bots = replaceableBots(state);
  const leaderName =
    lobby.seats.find((seat) => seat.seat === lobby.hostSeat)?.name ??
    t("Le chef de salle", "The room leader");
  const nameOf = (seat: Seat) =>
    lobby.seats.find((candidate) => candidate.seat === seat)?.name ?? "";
  // The request ends without this player when the leader declines it, when
  // someone else gets the place, or when the bot leaves the game.
  const asked = useRef<{ seat: Seat; name: string } | null>(null);
  const withdrawn = useRef(false);
  useEffect(() => {
    const before = asked.current;
    if (wants !== null) {
      asked.current = { seat: wants, name: nameOf(wants) };
      setNews(null);
      return;
    }
    asked.current = null;
    if (!before) return;
    if (withdrawn.current) {
      withdrawn.current = false;
      return;
    }
    const taken =
      lobby.seats.find((seat) => seat.seat === before.seat)?.control ===
      "human";
    const out = state.players.find(
      (player) => player.seat === before.seat,
    )?.bankrupt;
    setNews(
      taken
        ? t(
            `La place de ${before.name} vient d’être prise.`,
            `${before.name}’s seat has just been taken.`,
          )
        : out
          ? t(
              `${before.name} vient de faire faillite.`,
              `${before.name} has just gone bankrupt.`,
            )
          : t(
              `${leaderName} préfère garder ${before.name} pour le moment.`,
              `${leaderName} is keeping ${before.name} for now.`,
            ),
    );
    setOpen(true);
  });
  if (!entry) return null;
  if (wants !== null)
    return (
      <div className="take-seat-bar" role="status">
        <PlayerAvatar seat={wants} pawn={pawns[wants]} />
        <p>
          <strong>
            {t(
              `Vous demandez la place de ${nameOf(wants)}.`,
              `You asked for ${nameOf(wants)}’s seat.`,
            )}
          </strong>
          <span>
            {t(
              `${leaderName} doit accepter.`,
              `${leaderName} needs to accept.`,
            )}
          </span>
        </p>
        <ActionButton
          type="button"
          className="button secondary"
          disabled={disabled}
          disabledReason={t(
            "En attente de la connexion au serveur.",
            "Waiting for the server connection.",
          )}
          onClick={() => {
            withdrawn.current = true;
            onClaim(null);
          }}
        >
          {t("Annuler", "Cancel")}
        </ActionButton>
      </div>
    );
  if (!bots.length || !open)
    return (
      <div className="take-seat-bar" role="status">
        <p>
          <strong>
            {t("Vous regardez la partie.", "You are watching the game.")}
          </strong>
          <span>
            {bots.length
              ? t(
                  "Vous pouvez encore remplacer un bot.",
                  "You can still replace a bot.",
                )
              : (news ??
                t(
                  "Il n’y a plus de bot à remplacer : vous jouerez la prochaine.",
                  "There is no bot left to replace: you will play the next one.",
                ))}
          </span>
        </p>
        {bots.length > 0 && (
          <button
            type="button"
            className="button primary"
            onClick={() => {
              setNews(null);
              setOpen(true);
              requestAnimationFrame(() => title.current?.focus());
            }}
          >
            {t("Remplacer un bot", "Replace a bot")}
          </button>
        )}
      </div>
    );
  if (obscured) return null;
  // The panel is centred on the screen, not on the action bar it belongs to.
  return createPortal(
    <section
      className="take-seat"
      aria-labelledby={titleId}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        setOpen(false);
      }}
    >
      <header>
        <h2 id={titleId} ref={title} tabIndex={-1}>
          {t("Prenez la place d’un bot", "Take a bot’s seat")}
        </h2>
        <button
          type="button"
          className="text-button"
          onClick={() => setOpen(false)}
        >
          {t("Regarder seulement", "Just watch")}
        </button>
      </header>
      <p className="take-seat-news" role="status">
        {news ??
          t(
            "Vous reprenez son argent, ses propriétés et son tour.",
            "You take over its cash, its properties and its turn.",
          )}
      </p>
      <ul>
        {bots.map((bot) => {
          const { cash, properties, level } = facts(bot, state);
          const rival = lobby.waiting.find(
            (candidate) =>
              candidate.id !== member && candidate.wants === bot.seat,
          );
          return (
            <li key={bot.seat}>
              <ActionButton
                type="button"
                className="take-seat-choice"
                style={
                  { "--player-color": PLAYER_COLORS[bot.seat] } as CSSProperties
                }
                disabled={disabled}
                disabledReason={t(
                  "En attente de la connexion au serveur.",
                  "Waiting for the server connection.",
                )}
                aria-label={t(
                  `Demander la place de ${bot.name} · ${cash} · ${properties}`,
                  `Ask for ${bot.name}’s seat · ${cash} · ${properties}`,
                )}
                onClick={() => {
                  setNews(null);
                  onClaim(bot.seat);
                }}
              >
                <PlayerAvatar seat={bot.seat} pawn={pawns[bot.seat]} />
                <span className="take-seat-facts">
                  <strong>{bot.name}</strong>
                  <b>{cash}</b>
                  <small>
                    {rival
                      ? t(`Demandé par ${rival.name}`, `${rival.name} asked`)
                      : `${properties} · ${level}`}
                  </small>
                </span>
              </ActionButton>
            </li>
          );
        })}
      </ul>
    </section>,
    document.body,
  );
}

/** The leader's answer to people asking for a bot's place, over the board. */
export function SeatRequests({
  lobby,
  pawns,
  disabled,
  onAccept,
  onDecline,
}: {
  lobby: LobbyState;
  pawns: Pawns;
  disabled: boolean;
  onAccept: (member: string, seat: Seat) => void;
  onDecline: (member: string) => void;
}) {
  const { t } = useLocale();
  return (
    <ul
      className="seat-requests"
      aria-label={t("Demandes de place", "Seat requests")}
      aria-live="polite"
    >
      {lobby.waiting.map(({ id, name, wants }) => {
        if (wants === null) return null;
        const bot = lobby.seats.find((seat) => seat.seat === wants)?.name ?? "";
        return (
          <li
            key={id}
            style={{ "--player-color": PLAYER_COLORS[wants] } as CSSProperties}
          >
            <PlayerAvatar seat={wants} pawn={pawns[wants]} />
            <p>
              {t(
                `${name} veut remplacer ${bot}.`,
                `${name} wants to replace ${bot}.`,
              )}
            </p>
            <ActionButton
              type="button"
              className="button primary"
              disabled={disabled}
              aria-label={t(
                `Accepter que ${name} remplace ${bot}`,
                `Let ${name} replace ${bot}`,
              )}
              onClick={() => onAccept(id, wants)}
            >
              {t("Accepter", "Accept")}
            </ActionButton>
            <ActionButton
              type="button"
              className="button secondary"
              disabled={disabled}
              aria-label={t(
                `Refuser que ${name} remplace ${bot}`,
                `Do not let ${name} replace ${bot}`,
              )}
              onClick={() => onDecline(id)}
            >
              {t("Refuser", "Decline")}
            </ActionButton>
          </li>
        );
      })}
    </ul>
  );
}

/** The leader's list of bots: an invitation, or a friend beside them. */
export function ReplaceBots({
  state,
  pawns,
  disabled,
  onLocal,
}: {
  state: PublicState;
  pawns: Pawns;
  disabled: boolean;
  onLocal: (seat: Seat, name: string) => void;
}) {
  const { t } = useLocale();
  const facts = useBotFacts();
  const id = useId();
  const [naming, setNaming] = useState<Seat | null>(null);
  const [name, setName] = useState("");
  const bots = replaceableBots(state);
  if (!bots.length) return null;
  function submit(event: FormEvent, seat: Seat) {
    event.preventDefault();
    if (disabled || !name.trim()) return;
    onLocal(seat, name.trim());
    setNaming(null);
  }
  return (
    <section className="replace-bots" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>
        {t("Remplacer un bot par un ami", "Replace a bot with a friend")}
      </h3>
      <p>
        {t(
          "À distance : envoyez l’invitation. Votre ami choisit un bot, puis vous acceptez. À côté de vous : ajoutez-le ici.",
          "Far away: send the invite. Your friend picks a bot, then you accept. Next to you: add them here.",
        )}
      </p>
      <ul>
        {bots.map((bot) => {
          const { cash, properties } = facts(bot, state);
          return (
            <li key={bot.seat}>
              <PlayerAvatar seat={bot.seat} pawn={pawns[bot.seat]} />
              {naming === bot.seat ? (
                <form onSubmit={(event) => submit(event, bot.seat)}>
                  <label htmlFor={`${id}-name`}>
                    {t(
                      `Qui remplace ${bot.name} ?`,
                      `Who replaces ${bot.name}?`,
                    )}
                  </label>
                  <input
                    id={`${id}-name`}
                    value={name}
                    maxLength={24}
                    // biome-ignore lint/a11y/noAutofocus: the field is the only control of the form the player just opened.
                    autoFocus
                    autoComplete="off"
                    placeholder={t("Son pseudo", "Their nickname")}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Escape") return;
                      event.stopPropagation();
                      setNaming(null);
                    }}
                  />
                  <ActionButton
                    type="submit"
                    className="button primary"
                    disabled={disabled || !name.trim()}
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
                    {t("Remplacer", "Replace")}
                  </ActionButton>
                </form>
              ) : (
                <>
                  <span className="take-seat-facts">
                    <strong>{bot.name}</strong>
                    <small>{`${cash} · ${properties}`}</small>
                  </span>
                  <ActionButton
                    type="button"
                    className="button secondary"
                    disabled={disabled}
                    disabledReason={t(
                      "En attente de la connexion au serveur.",
                      "Waiting for the server connection.",
                    )}
                    aria-label={t(
                      `Remplacer ${bot.name} par un joueur sur ce PC`,
                      `Replace ${bot.name} with a player on this PC`,
                    )}
                    onClick={() => {
                      setName("");
                      setNaming(bot.seat);
                    }}
                  >
                    <Icon name="screen" size={15} />
                    {t("Sur ce PC", "On this PC")}
                  </ActionButton>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
