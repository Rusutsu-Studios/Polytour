import { motion } from "motion/react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import type { PublicState, Seat } from "../../shared/engine/index.js";
import { useDirector } from "../director/director.js";
import { useLocale } from "../i18n.js";
import type { RoomDebugState } from "../net/room-debug.js";
import type { PingState } from "../net/use-cloudflare-ping.js";
import { restoreFocus } from "./focus.js";
import Icon from "./Icon.js";
import PlayerAvatar from "./PlayerAvatar.js";
import type { RoomSettingsProps } from "./RoomSettings.js";
import SettingsPanel, { type SettingsTab } from "./SettingsPanel.js";
import "./PauseMenu.css";

type Page = "menu" | "settings" | "confirm-leave";

export type { SettingsTab } from "./SettingsPanel.js";

export type PauseMenuProps = {
  game: PublicState | null;
  initialSettingsTab?: SettingsTab;
  mySeats: readonly Seat[];
  blocked: boolean;
  solo: boolean;
  onRequestPause: () => void;
  onVote: (seat: Seat, accept: boolean) => void;
  onResume: () => void;
  error: string | null;
  onClose: () => void;
  onLeave: () => void;
  /** Recentres the 3D board; the control is disabled without it. */
  onViewReset: () => void;
  /** False while the flat fallback board is on screen. */
  zoomAvailable: boolean;
  streamer: boolean;
  onStreamerChange: (enabled: boolean) => void;
  debugAvailable: boolean;
  connection: string;
  ping: PingState;
  roomDebug: RoomDebugState | null;
  /** Null while this screen waits for a place in the room. */
  ownSeat: Seat | null;
  onDebugActiveChange: (active: boolean) => void;
  /** The bank's running totals, from the authoritative match state. */
  bank: { received: number; paidOut: number; balance: number } | null;
  /** The room rules, when this screen belongs to a room. Null on the home screen. */
  rules?: RoomSettingsProps | null;
  /** False when this screen was opened only to be read, leaving a solo game running. */
  willPause?: boolean;
  /** The control to focus again on close, when the opener knows it. */
  returnFocus?: { current: HTMLElement | null };
};

/**
 * The menu of a match and its settings, in one native dialog: Continue first,
 * settings one step away, and leaving only after a second answer.
 */
export default function PauseMenu({
  game,
  initialSettingsTab,
  mySeats,
  blocked,
  solo,
  onRequestPause,
  onVote,
  onResume,
  error,
  onClose,
  onLeave,
  onViewReset,
  zoomAvailable,
  streamer,
  onStreamerChange,
  debugAvailable,
  connection,
  ping,
  roomDebug,
  ownSeat,
  onDebugActiveChange,
  bank,
  rules = null,
  willPause = true,
  returnFocus,
}: PauseMenuProps) {
  const { t } = useLocale();
  const { reducedMotion } = useDirector();
  const [page, setPage] = useState<Page>(
    !game || initialSettingsTab ? "settings" : "menu",
  );
  const [now, setNow] = useState(Date.now());
  const paused = game?.pause?.kind === "paused";
  const vote = game?.pause?.kind === "vote" ? game.pause : null;
  const eligible = (game?.players ?? []).filter(
    (player) =>
      player.control === "human" &&
      !player.bankrupt &&
      mySeats.includes(player.seat),
  );
  const awaitingAnswer = Boolean(
    vote?.requiredSeats.some(
      (seat) => mySeats.includes(seat) && !vote.acceptedSeats.includes(seat),
    ),
  );
  const canResume = paused && eligible.length > 0;
  const pauseNote = paused
    ? t(
        "La partie est en pause. Les tours et les chronomètres sont arrêtés.",
        "The game is paused. Turns and clocks are stopped.",
      )
    : willPause && solo && eligible.length > 0 && game?.status === "active"
      ? t("Mise en pause de la partie…", "Pausing the game…")
      : null;
  const cooldown = Math.max(
    0,
    Math.ceil(((game?.pauseCooldownUntil ?? 0) - now) / 1000),
  );
  const countdown = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const voteSummary = vote && (
    <>
      {t("Pause demandée par ", "Pause requested by ")}
      <strong>
        {game?.players.find((player) => player.seat === vote.requestedBy)?.name}
      </strong>
      {` · ${vote.acceptedSeats.length}/${vote.requiredSeats.length} · ${countdown(Math.max(0, Math.ceil((vote.deadline - now) / 1000)))}`}
    </>
  );
  useLayoutEffect(() => {
    if (!vote && cooldown === 0) return;
    // A vote can start long after this menu opened: never show it an old time.
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [vote, cooldown]);
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  const settingsRef = useRef<HTMLButtonElement>(null);
  const leaveRef = useRef<HTMLButtonElement>(null);
  const stayRef = useRef<HTMLButtonElement>(null);
  const voteRef = useRef<HTMLElement>(null);
  const returnTo = useRef<"continue" | "settings" | "leave" | "vote">(
    "continue",
  );
  const returnFocusRef = useRef(returnFocus);
  returnFocusRef.current = returnFocus;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      const named = returnFocusRef.current?.current;
      restoreFocus(
        named?.isConnected
          ? named
          : previousFocus instanceof HTMLElement
            ? previousFocus
            : null,
      );
    };
  }, []);

  useEffect(() => {
    if (page === "settings") headingRef.current?.focus();
    else if (page === "confirm-leave") stayRef.current?.focus();
    else {
      const target =
        returnTo.current === "settings"
          ? settingsRef.current
          : returnTo.current === "leave"
            ? leaveRef.current
            : returnTo.current === "vote"
              ? voteRef.current
              : null;
      (target ?? continueRef.current)?.focus();
    }
  }, [page]);

  useEffect(() => {
    // A pause acknowledgement can disable Continue or remove a vote button.
    // Restore Resume without overriding focus returned from settings or Leave.
    const focusLost =
      document.activeElement === document.body ||
      document.activeElement === dialogRef.current;
    if (
      paused &&
      !blocked &&
      page === "menu" &&
      (returnTo.current === "continue" || focusLost)
    ) {
      continueRef.current?.focus();
    }
  }, [paused, blocked, page]);

  const backToMenu = () => {
    returnTo.current = page === "settings" ? "settings" : "leave";
    setPage("menu");
  };
  const showVote = () => {
    flushRules();
    returnTo.current = "vote";
    setPage("menu");
  };
  // Leaders send their rule changes once, whichever way the panel closes.
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  const flushed = useRef(false);
  const dirty = Boolean(rules?.save?.dirty);
  useEffect(() => {
    if (dirty) flushed.current = false;
  }, [dirty]);
  const flushRules = useCallback(() => {
    const current = rulesRef.current;
    if (flushed.current || !current || current.disabled) return;
    if (!current.save?.dirty) return;
    flushed.current = true;
    current.save.onSave();
  }, []);
  useEffect(() => flushRules, [flushRules]);
  const closePanel = () => {
    flushRules();
    onClose();
  };
  const dismiss = () => {
    flushRules();
    if (!game || page === "menu") onClose();
    else backToMenu();
  };
  const title =
    page === "settings"
      ? t("Réglages", "Settings")
      : page === "confirm-leave"
        ? t("Quitter la partie ?", "Leave the game?")
        : t("Menu pause", "Pause menu");

  return createPortal(
    <dialog
      ref={dialogRef}
      className="pause-dialog"
      data-page={page}
      aria-labelledby={`${id}-title`}
      aria-describedby={pauseNote ? `${id}-note` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
    >
      <motion.div
        initial={reducedMotion ? false : { opacity: 0.85, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
      >
        <header className="pause-dialog-header">
          {game && page !== "menu" && (
            <button
              type="button"
              className="icon-button pause-back"
              aria-label={t("Retour au menu pause", "Back to pause menu")}
              onClick={backToMenu}
            >
              <Icon name="arrow" size={21} />
            </button>
          )}
          <h2 ref={headingRef} id={`${id}-title`} tabIndex={-1}>
            {title}
          </h2>
          <button
            type="button"
            className="icon-button"
            aria-label={
              game
                ? t("Revenir au plateau", "Back to the board")
                : t("Fermer les réglages", "Close settings")
            }
            onClick={closePanel}
          >
            <Icon name="close" size={23} />
          </button>
        </header>
        <div className="pause-dialog-body">
          {pauseNote && (
            <p className="pause-note" id={`${id}-note`}>
              {pauseNote}
            </p>
          )}
          {error && (
            <p className="pause-error" role="alert">
              {error}
            </p>
          )}
          {vote && page === "settings" && (
            <div className="settings-vote">
              <p role="status">{voteSummary}</p>
              <button
                type="button"
                className="button secondary small"
                onClick={showVote}
              >
                {t("Voir le vote", "See the vote")}
              </button>
            </div>
          )}
          {game && vote && page !== "settings" && (
            <section
              ref={voteRef}
              // Focus lands on the vote, never on an answer: holding Enter on
              // the way here must not accept a pause.
              tabIndex={-1}
              className="pause-vote"
              aria-label={t("Vote de pause", "Pause vote")}
            >
              <p role="status">{voteSummary}</p>
              <p>
                {t(
                  "Tous les joueurs humains doivent accepter. La partie continue pendant le vote.",
                  "Every human player must agree. Play continues during the vote.",
                )}
              </p>
              <ul>
                {vote.requiredSeats.map((seat) => {
                  const player = game.players.find(
                    (entry) => entry.seat === seat,
                  );
                  const accepted = vote.acceptedSeats.includes(seat);
                  return (
                    <li key={seat} data-accepted={accepted}>
                      <PlayerAvatar seat={seat} />
                      <span>{player?.name}</span>
                      <strong>
                        {accepted && <Icon name="check" size={18} />}
                        {accepted
                          ? t("D’accord", "Agreed")
                          : t("En attente", "Waiting")}
                      </strong>
                      {mySeats.includes(seat) && !accepted && (
                        <div className="pause-vote-actions">
                          <button
                            type="button"
                            className="button primary small"
                            disabled={blocked}
                            aria-label={t(
                              `Accepter la pause pour ${player?.name}`,
                              `Accept pause for ${player?.name}`,
                            )}
                            onClick={() => onVote(seat, true)}
                          >
                            {t("Accepter", "Accept")}
                          </button>
                          <button
                            type="button"
                            className="button secondary small"
                            disabled={blocked}
                            aria-label={t(
                              `Refuser la pause pour ${player?.name}`,
                              `Decline pause for ${player?.name}`,
                            )}
                            onClick={() => onVote(seat, false)}
                          >
                            {t("Refuser", "Decline")}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {game && page === "menu" && (
            <div className="pause-menu-actions">
              <button
                ref={continueRef}
                type="button"
                // A pending answer is the one thing to do; Continue steps back.
                className={`button ${awaitingAnswer ? "secondary" : "primary"} pause-primary`}
                onClick={canResume ? onResume : onClose}
                disabled={canResume && blocked}
              >
                {canResume
                  ? t("Reprendre la partie", "Resume game")
                  : t("Continuer", "Continue")}
                <Icon name="arrow" size={20} />
              </button>
              {!solo &&
                !game.pause &&
                game.status === "active" &&
                eligible.length > 0 && (
                  <div className="pause-request">
                    <button
                      type="button"
                      className="menu-row"
                      disabled={blocked || cooldown > 0}
                      onClick={onRequestPause}
                    >
                      <Icon name="pause" size={22} />
                      <span>{t("Demander une pause", "Request pause")}</span>
                    </button>
                    <p>
                      {cooldown > 0
                        ? t(
                            `Nouvelle demande dans ${countdown(cooldown)}.`,
                            `Next request in ${countdown(cooldown)}.`,
                          )
                        : t(
                            "Une demande toutes les 5 minutes pour la salle.",
                            "One request every 5 minutes for the room.",
                          )}
                    </p>
                  </div>
                )}
              <button
                ref={settingsRef}
                type="button"
                className="menu-row"
                aria-label={t("Réglages", "Settings")}
                title={t("Réglages", "Settings")}
                onClick={() => setPage("settings")}
              >
                <Icon name="settings" size={22} />
                <span>{t("Réglages", "Settings")}</span>
              </button>
              <button
                ref={leaveRef}
                type="button"
                className="menu-row pause-leave"
                onClick={() => setPage("confirm-leave")}
              >
                <Icon name="exit" size={22} />
                <span>{t("Quitter", "Leave")}</span>
              </button>
            </div>
          )}
          {game && page === "confirm-leave" && (
            <div className="pause-leave-confirmation">
              <p>
                {t(
                  "Vous reviendrez à l’accueil. La partie continuera pour les autres joueurs.",
                  "You will return to the lobby. The game will continue for the other players.",
                )}
              </p>
              <div>
                <button
                  ref={stayRef}
                  type="button"
                  className="button secondary"
                  onClick={backToMenu}
                >
                  {t("Rester dans la partie", "Stay in the game")}
                </button>
                <button
                  type="button"
                  className="button danger"
                  onClick={onLeave}
                >
                  {t("Quitter la partie", "Leave the game")}
                </button>
              </div>
            </div>
          )}
          {page === "settings" && (
            <SettingsPanel
              initialTab={initialSettingsTab}
              rules={rules}
              onViewReset={onViewReset}
              zoomAvailable={zoomAvailable}
              streamer={streamer}
              onStreamerChange={onStreamerChange}
              debugAvailable={debugAvailable}
              hasGame={Boolean(game)}
              connection={connection}
              ping={ping}
              roomDebug={roomDebug}
              ownSeat={ownSeat}
              onDebugActiveChange={onDebugActiveChange}
              bank={bank}
            />
          )}
        </div>
      </motion.div>
    </dialog>,
    document.body,
  );
}
