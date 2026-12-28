import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { PawnId } from "../../shared/board/index.js";
import type { Seat } from "../../shared/engine/index.js";
import type { LobbyState } from "../../shared/protocol/index.js";
import { en, ofName, useLocale } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { isAbsent } from "./BotTakeover.js";
import { PLAYER_COLORS } from "./board-display.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import "./AbsentPlayers.css";

const LEADER_NEWS_MS = 6_000;

/**
 * This device let a decision run out, so the room wonders if anybody is there.
 * Any click or key answers it, wherever it lands.
 */
export function useSignOfLife(doubted: boolean, here: () => void) {
  const send = useRef(here);
  send.current = here;
  useEffect(() => {
    if (!doubted) return;
    let last = Number.NEGATIVE_INFINITY;
    const touched = (event: Event) => {
      if (event.timeStamp - last < 1_000) return;
      last = event.timeStamp;
      send.current();
    };
    window.addEventListener("pointerdown", touched, true);
    window.addEventListener("keydown", touched, true);
    return () => {
      window.removeEventListener("pointerdown", touched, true);
      window.removeEventListener("keydown", touched, true);
    };
  }, [doubted]);
}

/**
 * A connected player let a decision run out: the room asks from the first one,
 * well before it believes them gone. It asks where their choices go, on one
 * line; while one of their own stands there, a tag asks, beside the title of the
 * choice or, over the roll button, from the bar.
 */
export function StillHere({
  seat,
  absent,
  tag = false,
  onHere,
}: {
  seat: Seat;
  absent: boolean;
  tag?: boolean;
  onHere: () => void;
}) {
  const { t } = useLocale();
  const question = absent
    ? t("On vous croit absent.", "Everyone thinks you are away.")
    : t("Êtes-vous toujours là ?", "Are you still there?");
  if (tag)
    return (
      <div role="alert">
        <button
          type="button"
          className="toy-tag still-here-tag"
          title={t("Je suis là", "I’m here")}
          onClick={onHere}
        >
          {question}
        </button>
      </div>
    );
  return (
    <div className="still-here" role="alert">
      <PlayerAvatar seat={seat} mood={absent ? "away" : "calm"} />
      <p>
        <strong>{question}</strong>
        <span>
          {absent
            ? t(
                "Votre place peut être donnée à quelqu’un d’autre.",
                "Your seat can be given to someone else.",
              )
            : t(
                "Sans réponse, votre place pourra être donnée.",
                "If you don’t answer, your seat can be given away.",
              )}
        </span>
      </p>
      <button type="button" className="button primary" onClick={onHere}>
        {t("Je suis là", "I’m here")}
      </button>
    </div>
  );
}

/** Tells everyone who leads the room when the role changes during a match. */
export function LeaderNews({
  lobby,
  own,
  pawns,
}: {
  lobby: LobbyState | null;
  own: Seat | null;
  pawns: Readonly<Record<Seat, PawnId>>;
}) {
  const { t } = useLocale();
  const leader = lobby?.hostSeat;
  const [known, setKnown] = useState(leader);
  const [shown, setShown] = useState(false);
  if (leader !== known) {
    setKnown(leader);
    setShown(known !== undefined && leader !== undefined);
  }
  useEffect(() => {
    if (!shown || leader === undefined) return;
    const timer = setTimeout(() => setShown(false), LEADER_NEWS_MS);
    return () => clearTimeout(timer);
  }, [shown, leader]);
  return (
    <div role="status">
      {shown && leader !== undefined && (
        <div className="match-news" data-news="leader">
          <PlayerAvatar seat={leader} pawn={pawns[leader]} />
          <p>
            {leader === own
              ? t("Vous menez maintenant la salle.", "You now lead the room.")
              : t(
                  `${lobby?.seats.find((entry) => entry.seat === leader)?.name} mène maintenant la salle.`,
                  en`${lobby?.seats.find((entry) => entry.seat === leader)?.name} now leads the room.`,
                )}
          </p>
          <Icon name="crown" size={28} />
        </div>
      )}
    </div>
  );
}

/** A question the whole screen waits for. */
export function Question({
  title,
  color,
  onCancel,
  children,
}: {
  title: string;
  color?: string;
  /** Without it, one of the answers has to be chosen. */
  onCancel?: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const before = document.activeElement;
    element?.showModal();
    (
      element?.querySelector<HTMLElement>("[data-safe]") ??
      element?.querySelector<HTMLElement>(".button")
    )?.focus();
    return () => {
      element?.close();
      if (before instanceof HTMLElement && before.isConnected) before.focus();
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="seat-question"
      aria-labelledby={titleId}
      style={{ "--player-color": color } as CSSProperties}
      onCancel={(event) => {
        event.preventDefault();
        onCancel?.();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") event.stopPropagation();
      }}
    >
      <div>
        <h2 id={titleId}>{title}</h2>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

/** The absent player whose place the leader gives away, and to whom. */
export type SeatGift = {
  readonly seat: Seat;
  readonly name: string;
  /** Null while the leader still picks someone from the waiting list. */
  readonly to:
    | { readonly name: string; readonly member: string }
    | { readonly name: string; readonly member: null }
    | null;
};

/**
 * The leader confirms before an absent person's place goes to somebody else.
 * If that person comes back meanwhile, there is nothing left to give.
 */
export function GiveSeat({
  gift,
  lobby,
  pawns,
  disabled,
  pending,
  onPick,
  onGive,
  onCancel,
}: {
  gift: SeatGift;
  lobby: LobbyState;
  pawns: Readonly<Record<Seat, PawnId>>;
  disabled: boolean;
  /** A room command awaits its answer. */
  pending: boolean;
  onPick: (gift: SeatGift) => void;
  onGive: (gift: SeatGift) => void;
  onCancel: () => void;
}) {
  const { t, locale } = useLocale();
  const { seat, name, to } = gift;
  const entry = lobby.seats.find((candidate) => candidate.seat === seat);
  const given = entry?.name !== name;
  const gone = !given && isAbsent(lobby, seat);
  const waiting = lobby.waiting.filter((member) => member.approved);
  // Someone who withdrew while the question was open cannot receive anything.
  const ready =
    to !== null &&
    (to.member === null || waiting.some((member) => member.id === to.member));
  // People who share the absent player's screen have no device left either.
  const others = lobby.seats
    .filter(
      (candidate) =>
        candidate.controller === seat && candidate.control === "human",
    )
    .map((candidate) => candidate.name);
  const list = new Intl.ListFormat(locale).format(others);
  const key = !gone ? "kept" : ready ? "confirm" : "pick";
  return (
    <Question
      key={key}
      color={PLAYER_COLORS[seat]}
      title={
        key === "confirm"
          ? t(
              `Donner la place ${ofName(name)} à ${to?.name} ?`,
              en`Give ${name}’s seat to ${to?.name}?`,
            )
          : key === "pick"
            ? t(`Qui remplace ${name} ?`, en`Who replaces ${name}?`)
            : given
              ? t(
                  `La place ${ofName(name)} est déjà prise.`,
                  en`${name}’s seat is already taken.`,
                )
              : t(`${name} est de retour.`, en`${name} is back.`)
      }
      onCancel={onCancel}
    >
      <div className="seat-question-text">
        <PlayerAvatar
          seat={seat}
          pawn={pawns[seat]}
          mood={gone ? "away" : "calm"}
        />
        <p>
          {key === "confirm"
            ? t(
                `${name} ne répond plus. ${to?.name} reprend son argent, ses propriétés et son tour, et ${name} ne pourra plus jouer cette place.`,
                en`${name} no longer answers. ${to?.name} takes over the cash, properties and turn, and ${name} can no longer play this seat.`,
              )
            : key === "pick"
              ? waiting.length
                ? t(
                    "Choisissez une personne qui attend une place.",
                    "Choose someone who is waiting for a seat.",
                  )
                : t(
                    "Plus personne n’attend une place.",
                    "Nobody is waiting for a seat any more.",
                  )
              : given
                ? t("La salle est à jour.", "The room is up to date.")
                : t(
                    `${name} garde sa place et ses propriétés.`,
                    en`${name} keeps the seat and everything in it.`,
                  )}
        </p>
      </div>
      {key === "confirm" && others.length > 0 && (
        <p className="seat-question-note">
          <Icon name="bot" size={24} />
          {others.length > 1
            ? t(
                `${list} jouaient sur le même écran : des bots joueront à leur place.`,
                en`${list} played on the same screen: bots will play for them.`,
              )
            : t(
                `${list} jouait sur le même écran : un bot jouera à sa place.`,
                en`${list} played on the same screen: a bot will play for them.`,
              )}
        </p>
      )}
      <div className="seat-question-actions">
        {key === "confirm" && (
          <ActionButton
            type="button"
            className="button primary"
            disabled={disabled}
            waiting={pending}
            disabledReason={t(
              "En attente de la connexion au serveur.",
              "Waiting for the server connection.",
            )}
            onClick={() => onGive(gift)}
          >
            {t("Donner la place", "Give the seat")}
          </ActionButton>
        )}
        {key === "pick" &&
          waiting.map((member) => (
            <button
              key={member.id}
              type="button"
              className="button primary"
              onClick={() =>
                onPick({
                  ...gift,
                  to: { name: member.name, member: member.id },
                })
              }
            >
              {member.name}
            </button>
          ))}
        {/* A stray Enter must never give somebody's place away. */}
        <button
          type="button"
          className="button secondary"
          data-safe
          onClick={onCancel}
        >
          {gone ? t(`Garder ${name}`, en`Keep ${name}`) : t("Fermer", "Close")}
        </button>
      </div>
    </Question>
  );
}

/** The former player's screen: who has their place, and the way back in. */
export function SeatGiven({
  newcomer,
  busy,
  error,
  onRejoin,
  onHome,
}: {
  newcomer: string;
  busy: boolean;
  error: string | null;
  onRejoin: () => void;
  onHome: () => void;
}) {
  const { t } = useLocale();
  return (
    <Question
      title={t(
        `${newcomer} joue maintenant à votre place.`,
        en`${newcomer} now plays in your seat.`,
      )}
    >
      <p>
        {t(
          "Vous ne répondiez plus, alors le chef de salle a donné votre place. Revenez dans la salle pour regarder la partie et demander une autre place, ou pour jouer la prochaine.",
          "You no longer answered, so the room leader gave your seat away. Return to the room to watch the game and ask for another seat, or to play the next one.",
        )}
      </p>
      {error && (
        <p className="seat-question-error" role="alert">
          {error}
        </p>
      )}
      <div className="seat-question-actions">
        <ActionButton
          type="button"
          className="button primary"
          disabled={busy}
          onClick={onRejoin}
        >
          {t("Revenir dans la salle", "Return to the room")}
        </ActionButton>
        <ActionButton
          type="button"
          className="button secondary"
          disabled={busy}
          onClick={onHome}
        >
          {t("Retour à l’accueil", "Back to the home screen")}
        </ActionButton>
      </div>
    </Question>
  );
}
