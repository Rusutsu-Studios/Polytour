import { translate as t } from "../i18n.js";
import type { PingState } from "../net/use-cloudflare-ping.js";
import ActionButton from "./ActionButton.js";
import Brand from "./Brand.js";
import Changelog from "./Changelog.js";
import Icon from "./Icon.js";
import NetworkStatus from "./NetworkStatus.js";
import SoundToggle from "./SoundToggle.js";
import StreamerToggle from "./StreamerToggle.js";
import "./SiteChrome.css";

/** The name on the panel, the personal tools over the water. */
export function SiteHeader({
  streamer,
  settingsOpen,
  leaving,
  leaveDisabled,
  onSettings,
  onHelp,
  onLeave,
}: {
  /** Shown before a room exists; inside one it lives in the settings. */
  streamer: { enabled: boolean; onChange: (enabled: boolean) => void } | null;
  settingsOpen: boolean;
  leaving: boolean;
  leaveDisabled: boolean;
  onSettings: () => void;
  onHelp: () => void;
  /** Absent on the plain home page, where there is nothing to leave. */
  onLeave: (() => void) | null;
}) {
  const settings = t("Réglages", "Settings");
  return (
    <header className="topbar">
      <Brand />
      <div className="topbar-right">
        {streamer && (
          <StreamerToggle
            enabled={streamer.enabled}
            onChange={streamer.onChange}
          />
        )}
        <SoundToggle />
        <button
          type="button"
          className="text-button personal-settings-trigger"
          aria-label={settings}
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          onClick={onSettings}
        >
          <Icon name="settings" size={20} />
          <span>{settings}</span>
        </button>
        <button
          type="button"
          className="text-button help-button"
          aria-label={t("Comment jouer", "How to play")}
          onClick={onHelp}
        >
          <Icon name="book" size={20} />
          <span>{t("Comment jouer", "How to play")}</span>
        </button>
        {onLeave && (
          <ActionButton
            type="button"
            className="text-button leave-button"
            disabled={leaveDisabled}
            onClick={onLeave}
          >
            <Icon name="exit" size={20} />
            {leaving
              ? t("Départ en cours…", "Leaving…")
              : t("Quitter", "Leave")}
          </ActionButton>
        )}
      </div>
    </header>
  );
}

export function SiteFooter({
  debug,
  ping,
  onDebug,
}: {
  debug: boolean;
  ping: PingState;
  onDebug: () => void;
}) {
  return (
    <footer className="lobby-footer">
      <span className="lobby-credit">
        <span>{t("Créé par Poli & GJJS", "Made by Poli & GJJS")}</span>
        {debug && (
          <NetworkStatus
            className="lobby-network"
            ping={ping}
            onClick={onDebug}
          />
        )}
      </span>
      <a
        href="https://github.com/Rusutsu-Studios/Polytour/"
        target="_blank"
        rel="noopener"
      >
        {t("Voir sur GitHub", "View on GitHub")}
      </a>
      <Changelog />
    </footer>
  );
}
