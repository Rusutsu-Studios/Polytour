import { type ReactNode, useEffect, useRef } from "react";
import { isPhone } from "../display.js";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";
import PlayerCrew from "./PlayerCrew.js";
import "./Home.css";

export default function InvitationEntry({
  name,
  onName,
  onJoin,
  loading,
  error,
  invalid,
  resume,
  besideTv,
  onRetry,
}: {
  name: string;
  onName: (name: string) => void;
  onJoin: () => void;
  loading: boolean;
  error: string | null;
  invalid: boolean;
  /** The seat this player already has in the room, in place of the pieces. */
  resume: ReactNode;
  /** The code came from a television, which shows the board. */
  besideTv: boolean;
  /** This device was on its way to its player's own seat: joining would make a
   * second player of them. */
  onRetry: (() => void) | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // The keyboard of a phone would hide the page before it is read.
    if (!loading && !isPhone()) input.current?.focus();
  }, [loading]);
  const beside = besideTv && isPhone();

  return (
    <div className="welcome-copy">
      {resume ?? <PlayerCrew />}
      <div className="welcome-head">
        <h1>{t("Rejoindre la salle", "Join room")}</h1>
        {!invalid && !onRetry && (
          <p className="welcome-intro">
            {t(
              "Choisissez votre pseudo pour rejoindre vos amis.",
              "Choose a nickname to join your friends.",
            )}
          </p>
        )}
      </div>
      {!invalid && beside && <BesideTv />}
      {invalid ? (
        <p className="error-message" role="alert">
          {t(
            "Lien d’invitation invalide. Demandez un nouveau lien à l’hôte.",
            "Invalid invitation link. Ask the host for a new link.",
          )}
        </p>
      ) : onRetry ? (
        <div className="welcome-form invitation-form">
          <p className="error-message" role="alert">
            {error}
          </p>
          <ActionButton
            type="button"
            className="button primary welcome-play"
            disabled={loading}
            onClick={onRetry}
          >
            {loading && <span className="spinner" />}
            {t("Réessayer", "Try again")}
          </ActionButton>
        </div>
      ) : (
        <form
          className="welcome-form invitation-form"
          aria-busy={loading}
          onSubmit={(event) => {
            event.preventDefault();
            onJoin();
          }}
        >
          <label htmlFor="player-name">
            {t("Votre nom de joueur", "Player name")}
          </label>
          <input
            ref={input}
            id="player-name"
            value={name}
            maxLength={24}
            autoComplete="nickname"
            enterKeyHint="go"
            placeholder={t("Votre pseudo", "Your nickname")}
            disabled={loading}
            aria-describedby={error ? "invitation-error" : undefined}
            onChange={(event) => onName(event.target.value)}
          />
          <ActionButton
            type="submit"
            className="button primary welcome-play"
            disabled={loading}
          >
            {loading ? (
              <span className="spinner" />
            ) : (
              <Icon name="people" size={38} />
            )}
            {loading
              ? t("Connexion à la salle…", "Joining room…")
              : t("Rejoindre", "Join")}
          </ActionButton>
          {error && (
            <p id="invitation-error" className="error-message" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}

/** Someone who scanned the television: what their phone is about to become. */
function BesideTv() {
  return (
    <div className="beside-tv">
      <svg viewBox="0 0 132 84" aria-hidden="true" focusable="false">
        <path className="lip" d="M34 73h44v6H34z" />
        <rect x="4" y="5" width="104" height="66" rx="9" />
        <rect className="sky" x="12" y="13" width="88" height="50" rx="4" />
        <path className="lawn" d="m56 21 32 17-32 17-32-17z" />
        <path className="lot" d="m56 31 13 7-13 7-13-7z" />
        <rect x="88" y="29" width="38" height="52" rx="8" />
        <path className="sheet" d="M94 36h26v36H94z" />
        <path className="key" d="M98 58h18v9H98z" />
        <circle className="face" cx="107" cy="47" r="6" />
      </svg>
      <p>
        <strong>
          {t(
            "Votre téléphone devient votre manette",
            "Your phone becomes your controller",
          )}
        </strong>
        {t(
          "Vous jouez ici, le plateau reste sur la télé.",
          "You play here, the board stays on the TV.",
        )}
      </p>
    </div>
  );
}
