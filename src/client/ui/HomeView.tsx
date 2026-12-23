import type { RoomConfig } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import { type EntryError, EntryMessage } from "./EntryMessage.js";
import Icon from "./Icon.js";
import InvitationEntry from "./InvitationEntry.js";
import { QuickSettings } from "./RoomSettings.js";
import "./HomeView.css";

/** Open a room, or join one. The live board stands beside it. */
export default function HomeView({
  name,
  onName,
  joinCode,
  onJoinCode,
  streamer,
  config,
  onConfig,
  loading,
  error,
  invitation,
  onPlay,
  onJoin,
}: {
  name: string;
  onName: (name: string) => void;
  joinCode: string;
  onJoinCode: (code: string) => void;
  streamer: boolean;
  config: RoomConfig;
  onConfig: (config: RoomConfig) => void;
  loading: boolean;
  error: EntryError;
  /** An invitation link leaves only the name to choose. */
  invitation: { invalid: boolean } | null;
  onPlay: () => void;
  onJoin: () => void;
}) {
  const at = (place: NonNullable<EntryError>["about"]) =>
    error?.about === place ? error : null;
  return (
    <section className={`welcome-grid${invitation ? " invitation-entry" : ""}`}>
      {invitation ? (
        <InvitationEntry
          name={name}
          onName={onName}
          onJoin={onJoin}
          loading={loading}
          error={error}
          invalid={invitation.invalid}
        />
      ) : (
        <div className="welcome-copy">
          <div className="welcome-heading">
            <h1>{t("Nouvelle partie", "New game")}</h1>
            <p>
              {t(
                "Achetez des villes, construisez, encaissez les loyers.",
                "Buy cities, build them up, collect the rent.",
              )}
            </p>
          </div>
          <div className="welcome-form">
            <div className="field">
              <label htmlFor="player-name">
                {t("Votre nom de joueur", "Player name")}
              </label>
              <input
                id="player-name"
                className="input"
                value={name}
                maxLength={24}
                autoComplete="nickname"
                placeholder={t("Votre pseudo", "Your nickname")}
                aria-invalid={at("name") ? true : undefined}
                aria-describedby={at("name") ? "name-error" : undefined}
                onChange={(event) => onName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") onPlay();
                }}
              />
              <EntryMessage error={at("name")} id="name-error" />
            </div>
            <div className="welcome-quick-settings">
              <QuickSettings config={config} onChange={onConfig} />
            </div>
            <ActionButton
              type="button"
              className="button primary welcome-play"
              disabled={loading}
              onClick={onPlay}
            >
              {loading ? (
                <span className="spinner" />
              ) : (
                <Icon name="dice" size={22} />
              )}
              {loading
                ? t("Préparation du salon…", "Preparing the lobby…")
                : t("Jouer", "Play")}
            </ActionButton>
            <EntryMessage error={at("play")} id="play-error" />
          </div>
          <div className="join-form field">
            <label htmlFor="room-code">
              {t("Vous avez un code ?", "Have a room code?")}
            </label>
            <div>
              <input
                id="room-code"
                className="input code-input"
                type={streamer ? "password" : "text"}
                value={joinCode}
                maxLength={6}
                placeholder={streamer ? "••••••" : "ABCD23"}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-invalid={at("code") ? true : undefined}
                aria-describedby={at("code") ? "code-error" : undefined}
                onChange={(event) =>
                  onJoinCode(event.target.value.toUpperCase())
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter") onJoin();
                }}
              />
              <ActionButton
                type="button"
                className="button secondary ink"
                disabled={loading}
                onClick={onJoin}
              >
                {t("Rejoindre", "Join")}
              </ActionButton>
            </div>
            <EntryMessage error={at("code")} id="code-error" />
            <EntryMessage error={at("join")} id="join-error" />
          </div>
        </div>
      )}
    </section>
  );
}
