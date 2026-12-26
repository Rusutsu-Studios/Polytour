import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PawnId } from "../../shared/board/index.js";
import type {
  PlayerState,
  PublicState,
  Seat,
} from "../../shared/engine/index.js";
import { type LobbyState, nameToSend } from "../../shared/protocol/index.js";
import { ofName, useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { money, playerStyle } from "./board-display.js";
import { botDifficultyName } from "./bot-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import { thisDevice } from "./this-device.js";
import "./BotTakeover.css";

type Pawns = Readonly<Record<Seat, PawnId>>;
/** People who wait for a place while these players are gone. */
export type SeatOffer = {
  readonly waiting: readonly string[];
  readonly absent: readonly PlayerState[];
};

/** The room says this person is gone; everyone else keeps their place. */
export function isAbsent(lobby: LobbyState | null, seat: Seat): boolean {
  return lobby?.seats.find((entry) => entry.seat === seat)?.absent === true;
}

/**
 * The players whose place someone can take: people the room calls absent
 * first, then the bots.
 */
export function replaceablePlayers(
  state: PublicState,
  lobby: LobbyState | null,
): PlayerState[] {
  if (state.status !== "active") return [];
  const playing = state.players.filter((player) => !player.bankrupt);
  return [
    ...playing.filter(
      (player) => player.control === "human" && isAbsent(lobby, player.seat),
    ),
    ...playing.filter((player) => player.control === "bot"),
  ];
}

function usePlayerFacts() {
  const { t } = useLocale();
  return (player: PlayerState, state: PublicState) => {
    const count = player.properties.length;
    return {
      cash: money(player.cash),
      properties: t(
        `${count} propriété${count > 1 ? "s" : ""}`,
        `${count} ${count === 1 ? "property" : "properties"}`,
      ),
      status:
        player.control === "bot"
          ? botDifficultyName(
              player.botDifficulty ?? state.config.botDifficulty ?? "medium",
            )
          : t("Absent", "Away"),
    };
  };
}

/**
 * What a newcomer sees while a match runs: the absent players and the bots
 * they can replace, then their request until the leader answers. They can also
 * simply watch.
 */
export function TakeBotSeat({
  lobby,
  member,
  state,
  pawns,
  disabled,
  pending,
  obscured,
  onClaim,
}: {
  lobby: LobbyState;
  member: string;
  state: PublicState;
  pawns: Pawns;
  disabled: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  /** Another panel is open: the choice waits behind it. */
  obscured: boolean;
  /** Null withdraws the request. */
  onClaim: (seat: Seat | null) => void;
}) {
  const { t } = useLocale();
  const facts = usePlayerFacts();
  const titleId = useId();
  const [open, setOpen] = useState(true);
  const [news, setNews] = useState<string | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const entry = lobby.waiting.find((candidate) => candidate.id === member);
  const wants = entry?.wants ?? null;
  const players = replaceablePlayers(state, lobby);
  const someAbsent = players.some((player) => player.control === "human");
  const leaderName =
    lobby.seats.find((seat) => seat.seat === lobby.hostSeat)?.name ??
    t("Le chef de salle", "The room leader");
  const nameOf = (seat: Seat) =>
    lobby.seats.find((candidate) => candidate.seat === seat)?.name ?? "";
  // The request ends without this player when the leader declines it, when
  // someone else gets the place, when its absent player comes back, or when
  // that player leaves the game.
  const asked = useRef<{ seat: Seat; name: string; human: boolean } | null>(
    null,
  );
  const withdrawn = useRef(false);
  useEffect(() => {
    const before = asked.current;
    if (wants !== null) {
      asked.current = {
        seat: wants,
        name: nameOf(wants),
        human: isAbsent(lobby, wants),
      };
      setNews(null);
      return;
    }
    asked.current = null;
    if (!before) return;
    if (withdrawn.current) {
      withdrawn.current = false;
      return;
    }
    const now = lobby.seats.find((seat) => seat.seat === before.seat);
    const taken =
      now?.control === "human" && (!before.human || now.name !== before.name);
    const out = state.players.find(
      (player) => player.seat === before.seat,
    )?.bankrupt;
    setNews(
      taken
        ? t(
            `La place ${ofName(before.name)} vient d’être prise.`,
            `${before.name}’s seat has just been taken.`,
          )
        : out
          ? t(
              `${before.name} vient de faire faillite.`,
              `${before.name} has just gone bankrupt.`,
            )
          : before.human && !now?.absent
            ? t(
                `${before.name} est de retour et garde sa place.`,
                `${before.name} is back and keeps their seat.`,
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
        <PlayerAvatar
          seat={wants}
          pawn={pawns[wants]}
          mood={isAbsent(lobby, wants) ? "away" : "calm"}
        />
        <p>
          <strong>
            {t(
              `Vous demandez la place ${ofName(nameOf(wants))}.`,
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
          waiting={pending}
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
  if (!players.length || !open)
    return (
      <div className="take-seat-bar" role="status">
        <p>
          <strong>
            {t("Vous regardez la partie.", "You are watching the game.")}
          </strong>
          <span>
            {someAbsent
              ? t(
                  "Vous pouvez prendre la place d’un joueur absent.",
                  "You can take the seat of a player who is away.",
                )
              : players.length
                ? t(
                    "Vous pouvez encore remplacer un bot.",
                    "You can still replace a bot.",
                  )
                : (news ??
                  t(
                    "Aucune place à prendre pour le moment. Si un joueur s’absente, vous pourrez demander la sienne.",
                    "No seat to take right now. If a player goes away, you can ask for theirs.",
                  ))}
          </span>
        </p>
        {players.length > 0 && (
          <button
            type="button"
            className="button primary"
            onClick={() => {
              setNews(null);
              setOpen(true);
              requestAnimationFrame(() => title.current?.focus());
            }}
          >
            {someAbsent
              ? t("Voir les places", "See the seats")
              : t("Remplacer un bot", "Replace a bot")}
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
          {someAbsent
            ? t("Prenez une place", "Take a seat")
            : t("Prenez la place d’un bot", "Take a bot’s seat")}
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
          (someAbsent
            ? t(
                "Un joueur absent ne répond plus. Comme pour un bot, vous reprenez son argent, ses propriétés et son tour, sauf si la personne revient avant.",
                "A player who is away no longer answers. As with a bot, you take over their cash, properties and turn, unless they come back first.",
              )
            : t(
                "Vous reprenez son argent, ses propriétés et son tour.",
                "You take over its cash, its properties and its turn.",
              ))}
      </p>
      <ul>
        {players.map((player) => {
          const { cash, properties, status } = facts(player, state);
          const rival = lobby.waiting.find(
            (candidate) =>
              candidate.id !== member && candidate.wants === player.seat,
          );
          return (
            <li key={player.seat}>
              <ActionButton
                type="button"
                className="take-seat-choice"
                style={playerStyle(player.seat)}
                disabled={disabled}
                waiting={pending}
                disabledReason={t(
                  "En attente de la connexion au serveur.",
                  "Waiting for the server connection.",
                )}
                aria-label={t(
                  `Demander la place ${ofName(player.name)} · ${cash} · ${properties} · ${status}`,
                  `Ask for ${player.name}’s seat · ${cash} · ${properties} · ${status}`,
                )}
                onClick={() => {
                  setNews(null);
                  onClaim(player.seat);
                }}
              >
                <PlayerAvatar
                  seat={player.seat}
                  pawn={pawns[player.seat]}
                  mood={player.control === "human" ? "away" : "calm"}
                />
                <span className="take-seat-facts">
                  <strong>{player.name}</strong>
                  <b>{cash}</b>
                  {rival ? (
                    <small className="take-seat-rival">
                      {t(`Demandé par ${rival.name}`, `${rival.name} asked`)}
                    </small>
                  ) : (
                    <>
                      <small>{properties}</small>
                      <small className="take-seat-status">
                        {player.control === "bot" ? `Bot · ${status}` : status}
                      </small>
                    </>
                  )}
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

/**
 * What the leader has to decide, over the board: people asking for a place,
 * and people who wait while an absent player's place could be theirs.
 */
export function SeatRequests({
  lobby,
  pawns,
  offer,
  disabled,
  pending,
  onAccept,
  onDecline,
  onOffer,
  onLater,
}: {
  lobby: LobbyState;
  pawns: Pawns;
  /** Someone waits for a place and these players are gone. */
  offer: SeatOffer | null;
  disabled: boolean;
  pending: boolean;
  onAccept: (member: string, seat: Seat) => void;
  onDecline: (member: string) => void;
  onOffer: (offer: SeatOffer, trigger: HTMLButtonElement) => void;
  onLater: (offer: SeatOffer) => void;
}) {
  const { t, locale } = useLocale();
  const list = (names: readonly string[]) =>
    new Intl.ListFormat(locale).format(names);
  return (
    <ul
      className="seat-requests"
      aria-label={t("Demandes de place", "Seat requests")}
      aria-live="polite"
    >
      {lobby.waiting.map(({ id, name, wants }) => {
        if (wants === null) return null;
        const player =
          lobby.seats.find((seat) => seat.seat === wants)?.name ?? "";
        return (
          <li key={id}>
            <PlayerAvatar
              seat={wants}
              pawn={pawns[wants]}
              mood={isAbsent(lobby, wants) ? "away" : "calm"}
            />
            <p>
              {t(
                `${name} veut remplacer ${player}.`,
                `${name} wants to replace ${player}.`,
              )}
              {isAbsent(lobby, wants) && (
                <small>
                  {t(
                    `${player} ne répond plus.`,
                    `${player} no longer answers.`,
                  )}
                </small>
              )}
            </p>
            <ActionButton
              type="button"
              className="button primary"
              disabled={disabled}
              waiting={pending}
              aria-label={t(
                `Accepter que ${name} remplace ${player}`,
                `Let ${name} replace ${player}`,
              )}
              onClick={() => onAccept(id, wants)}
            >
              {t("Accepter", "Accept")}
            </ActionButton>
            <ActionButton
              type="button"
              className="button secondary"
              disabled={disabled}
              waiting={pending}
              aria-label={t(
                `Refuser que ${name} remplace ${player}`,
                `Do not let ${name} replace ${player}`,
              )}
              onClick={() => onDecline(id)}
            >
              {t("Refuser", "Decline")}
            </ActionButton>
          </li>
        );
      })}
      {offer && (
        <li data-offer>
          <PlayerAvatar
            seat={offer.absent[0].seat}
            pawn={pawns[offer.absent[0].seat]}
            mood="away"
          />
          <p>
            {offer.waiting.length > 1
              ? t(
                  `${list(offer.waiting)} attendent une place.`,
                  `${list(offer.waiting)} are waiting for a seat.`,
                )
              : t(
                  `${offer.waiting[0]} attend une place.`,
                  `${offer.waiting[0]} is waiting for a seat.`,
                )}
            <small>
              {offer.absent.length > 1
                ? t(
                    `${list(offer.absent.map(({ name }) => name))} ne répondent plus.`,
                    `${list(offer.absent.map(({ name }) => name))} no longer answer.`,
                  )
                : t(
                    `${offer.absent[0].name} ne répond plus.`,
                    `${offer.absent[0].name} no longer answers.`,
                  )}
            </small>
          </p>
          <ActionButton
            type="button"
            className="button primary"
            disabled={disabled}
            waiting={pending}
            onClick={(event) => onOffer(offer, event.currentTarget)}
          >
            {t("Donner la place", "Give the seat")}
          </ActionButton>
          <button
            type="button"
            className="button secondary"
            onClick={() => onLater(offer)}
          >
            {t("Plus tard", "Later")}
          </button>
        </li>
      )}
    </ul>
  );
}

/**
 * The leader's list of absent players and bots: an invitation for a friend who
 * is far away, or a name for one beside them.
 */
export function ReplacePlayers({
  state,
  lobby,
  pawns,
  disabled,
  pending,
  onLocal,
}: {
  state: PublicState;
  lobby: LobbyState | null;
  pawns: Pawns;
  disabled: boolean;
  pending: boolean;
  onLocal: (seat: Seat, name: string) => void;
}) {
  const { t } = useLocale();
  const here = thisDevice();
  const facts = usePlayerFacts();
  const id = useId();
  const [naming, setNaming] = useState<Seat | null>(null);
  const [name, setName] = useState("");
  const players = replaceablePlayers(state, lobby);
  if (!players.length) return null;
  const someAbsent = players.some((player) => player.control === "human");
  function submit(event: FormEvent, seat: Seat) {
    event.preventDefault();
    if (disabled || pending || !nameToSend(name)) return;
    onLocal(seat, nameToSend(name));
    setNaming(null);
  }
  return (
    <section className="replace-bots" aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>
        {someAbsent
          ? t(
              "Remplacer un absent ou un bot",
              "Replace an absent player or a bot",
            )
          : t("Remplacer un bot par un ami", "Replace a bot with a friend")}
      </h3>
      <p>
        {someAbsent
          ? t(
              "À distance : envoyez l’invitation. Votre ami choisit une place, puis vous acceptez. À côté de vous : ajoutez-le ici.",
              "Far away: send the invite. Your friend picks a seat, then you accept. Next to you: add them here.",
            )
          : t(
              "À distance : envoyez l’invitation. Votre ami choisit un bot, puis vous acceptez. À côté de vous : ajoutez-le ici.",
              "Far away: send the invite. Your friend picks a bot, then you accept. Next to you: add them here.",
            )}
      </p>
      <ul>
        {players.map((player) => {
          const { cash, properties, status } = facts(player, state);
          return (
            <li
              key={player.seat}
              data-absent={player.control === "human" || undefined}
            >
              <PlayerAvatar
                seat={player.seat}
                pawn={pawns[player.seat]}
                mood={player.control === "human" ? "away" : "calm"}
              />
              {naming === player.seat ? (
                <form onSubmit={(event) => submit(event, player.seat)}>
                  <label htmlFor={`${id}-name`}>
                    {t(
                      `Qui remplace ${player.name} ?`,
                      `Who replaces ${player.name}?`,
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
                    disabled={disabled || !nameToSend(name)}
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
                    {t("Remplacer", "Replace")}
                  </ActionButton>
                </form>
              ) : (
                <>
                  <span className="take-seat-facts">
                    <strong>{player.name}</strong>
                    <small>
                      {player.control === "human" && <b>{status}</b>}
                      {cash}
                      <span
                        className="take-seat-lots"
                        role="img"
                        aria-label={properties}
                      >
                        <Icon name="build" size={17} />
                        {player.properties.length}
                      </span>
                    </small>
                  </span>
                  <ActionButton
                    type="button"
                    className="button secondary"
                    disabled={disabled}
                    waiting={pending}
                    disabledReason={t(
                      "En attente de la connexion au serveur.",
                      "Waiting for the server connection.",
                    )}
                    aria-label={t(
                      `Remplacer ${player.name} par un joueur sur ${here.fr}`,
                      `Replace ${player.name} with a player on ${here.en}`,
                    )}
                    onClick={() => {
                      setName("");
                      setNaming(player.seat);
                    }}
                  >
                    <Icon name={here.icon} size={20} />
                    {t(`Sur ${here.fr}`, `On ${here.en}`)}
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
