import type { ReactNode } from "react";
import { translate as t } from "../i18n.js";
import ActionButton from "./ActionButton.js";
import Brand from "./Brand.js";
import Icon from "./Icon.js";
import SoundToggle from "./SoundToggle.js";
import StreamerToggle from "./StreamerToggle.js";
import "./AppHeader.css";

/** Header of every page outside a match. */
export default function AppHeader({
  tv,
  streamer,
  onStreamerChange,
  settingsOpen,
  onSettings,
  onHelp,
  onLeave,
  leaving,
  leaveDisabled,
}: {
  /** The way to the television mode, always the first piece. */
  tv: ReactNode;
  streamer: boolean;
  /** Absent once inside a room, where the choice moves to the settings. */
  onStreamerChange?: (enabled: boolean) => void;
  settingsOpen: boolean;
  onSettings: () => void;
  onHelp: () => void;
  /** Present when there is a room or an invitation to walk away from. */
  onLeave?: () => void;
  leaving: boolean;
  leaveDisabled: boolean;
}) {
  return (
    <header className="topbar">
      <Brand />
      <div className="topbar-right">
        {tv}
        {onStreamerChange && (
          <StreamerToggle enabled={streamer} onChange={onStreamerChange} />
        )}
        <SoundToggle />
        <button
          type="button"
          className="text-button personal-settings-trigger"
          aria-label={t("Réglages", "Settings")}
          title={t("Réglages", "Settings")}
          aria-haspopup="dialog"
          aria-expanded={settingsOpen}
          onClick={onSettings}
        >
          <Icon name="settings" size={21} />
          <span>{t("Réglages", "Settings")}</span>
        </button>
        <button type="button" className="text-button" onClick={onHelp}>
          <Icon name="book" size={21} />
          <span>{t("Manuel", "Manual")}</span>
        </button>
        {onLeave && (
          <ActionButton
            type="button"
            className="text-button"
            disabled={leaveDisabled}
            onClick={onLeave}
          >
            <Icon name="exit" size={21} />
            <span>
              {leaving
                ? t("Départ en cours…", "Leaving…")
                : t("Quitter", "Leave")}
            </span>
          </ActionButton>
        )}
      </div>
    </header>
  );
}
