import type { ReactNode } from "react";
import type { RoomConfig } from "../../shared/protocol/index.js";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Icon from "./Icon.js";
import PlayerCrew from "./PlayerCrew.js";
import { QuickSettings } from "./RoomSettings.js";
import "./Home.css";

/** The first page: one console to start or join a game, and the board. */
export default function Home({
  name,
  onName,
  code,
  onCode,
  config,
  onConfig,
  onPlay,
  onJoin,
  loading,
  playError,
  joinError,
  streamer,
  resume,
  picker,
  children,
}: {
  name: string;
  onName: (name: string) => void;
  code: string;
  onCode: (code: string) => void;
  config: RoomConfig;
  onConfig: (config: RoomConfig) => void;
  onPlay: () => void;
  onJoin: () => void;
  loading: boolean;
  playError: string | null;
  joinError: string | null;
  streamer: boolean;
  /** The last room to come back to, in place of the pieces. */
  resume: ReactNode;
  /** The middles to choose from, under the board. */
  picker: ReactNode;
  /** The board preview. */
  children: ReactNode;
}) {
  return (
    <section className="welcome-grid">
      <div className="welcome-copy">
        {resume ?? <PlayerCrew />}
        <div className="welcome-head">
          <h1>{t("Nouvelle partie", "New game")}</h1>
          <p className="welcome-intro">
            {t(
              "Achetez. Construisez. Améliorez. Encaissez.",
              "Buy. Build. Upgrade. Collect.",
            )}
          </p>
          <span className="toy-tag welcome-seats">
            {t("2 à 8 joueurs · amis ou bots", "2-8 players · friends or bots")}
          </span>
        </div>
        <div className="welcome-form">
          <label htmlFor="player-name">
            {t("Votre nom de joueur", "Player name")}
          </label>
          <input
            id="player-name"
            value={name}
            maxLength={24}
            autoComplete="nickname"
            enterKeyHint="go"
            placeholder={t("Votre pseudo", "Your nickname")}
            aria-describedby={playError ? "welcome-error" : undefined}
            aria-invalid={(playError !== null && !name.trim()) || undefined}
            onChange={(event) => onName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onPlay();
            }}
          />
          <ActionButton
            type="button"
            className="button primary welcome-play"
            disabled={loading}
            onClick={onPlay}
          >
            {loading ? (
              <span className="spinner" />
            ) : (
              <Icon name="dice" size={38} />
            )}
            {loading
              ? t("Préparation du salon…", "Preparing the lobby…")
              : t("Jouer", "Play")}
          </ActionButton>
          {playError && (
            <p id="welcome-error" className="error-message" role="alert">
              {playError}
            </p>
          )}
        </div>
        <section
          className="welcome-quick-settings"
          aria-label={t("Réglages rapides", "Quick settings")}
        >
          <QuickSettings config={config} onChange={onConfig} />
        </section>
        <div className="join-form">
          <label htmlFor="room-code">
            {t("Vous avez un code\u00a0?", "Have a room code?")}
          </label>
          <input
            id="room-code"
            className="code-input"
            type={streamer ? "password" : "text"}
            value={code}
            maxLength={6}
            placeholder={streamer ? "••••••" : "ABCD23"}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            enterKeyHint="go"
            aria-describedby={joinError ? "join-error" : undefined}
            aria-invalid={joinError !== null || undefined}
            onChange={(event) => onCode(event.target.value.toUpperCase())}
            onKeyDown={(event) => {
              if (event.key === "Enter") onJoin();
            }}
          />
          <ActionButton
            type="button"
            className="button ink"
            disabled={loading}
            onClick={onJoin}
          >
            {t("Rejoindre", "Join")}
          </ActionButton>
          {joinError && (
            <p id="join-error" className="error-message" role="alert">
              {joinError}
            </p>
          )}
        </div>
      </div>
      <div className="welcome-world">
        <div className="welcome-board-preview">{children}</div>
        {picker}
      </div>
    </section>
  );
}
